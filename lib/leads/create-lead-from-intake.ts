import { and, eq, isNull, or, sql, type SQL } from 'drizzle-orm'

import { DEFAULT_LEAD_COUNTRY } from '@/constants/lead-defaults'
import { DEFAULT_SUB_STATUSES } from '@/constants/sub-status-defaults'
import { db } from '@/db'
import { leads, leadStageAssignments, pipelineSubStatuses } from '@/db/schema'
import { normalizeEmail } from '@/lib/leads/email'
import { normalizePhone, phoneMatchCondition } from '@/lib/leads/phone'

type LeadTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

export interface CreateLeadFromIntakeInput {
  fullName?: string | null
  contactNumber?: string | null
  email?: string | null
  city?: string | null
  country?: string | null
  lastQualification?: string | null
  grades?: string | null
  tuitionBudget?: string | null
  englishTest?: string | null
  notes?: string | null
  destinationCountry?: string | null
  programOfInterest?: string | null
  intakeMonth?: number | null
  intakeYear?: number | null
  dealValue?: number | null
  dealCurrency?: string | null
}

export interface CreateLeadFromIntakeOptions {
  tenantId: string
  stage: string
  tx?: LeadTransaction
  createdBy?: string | null
  assignedTo?: string | null
  officeId?: string | null
  formId?: string | null
  rawData?: Record<string, unknown> | null
  source?: string | null
  defaultSubStatusId?: string | null
  defaultClosedAction?: string | null
}

export type CreateLeadFromIntakeResult =
  | { status: 'invalid'; reason: string }
  | {
      status: 'duplicate'
      existingLeadId: string
      matchedOn: 'phone' | 'email' | 'both'
    }
  | { status: 'created'; lead: typeof leads.$inferSelect }

async function ensureDefaultSubStatus(
  tx: LeadTransaction,
  tenantId: string,
  stage: string,
) {
  let [firstSubStatus] = await tx
    .select({
      id: pipelineSubStatuses.id,
      closedActions: pipelineSubStatuses.closedActions,
    })
    .from(pipelineSubStatuses)
    .where(
      and(
        eq(pipelineSubStatuses.tenantId, tenantId),
        eq(pipelineSubStatuses.stageKey, stage),
        eq(pipelineSubStatuses.type, 'in_progress'),
      ),
    )
    .orderBy(pipelineSubStatuses.sortOrder)
    .limit(1)

  if (!firstSubStatus) {
    const rows: (typeof pipelineSubStatuses.$inferInsert)[] = []
    for (const [stageKey, subStatuses] of Object.entries(DEFAULT_SUB_STATUSES)) {
      subStatuses.forEach((subStatus, index) => {
        rows.push({
          tenantId,
          stageKey,
          label: subStatus.label,
          type: subStatus.type,
          closedActions: subStatus.closedActions,
          sortOrder: index,
        })
      })
    }

    if (rows.length > 0) {
      await tx.insert(pipelineSubStatuses).values(rows).onConflictDoNothing()
      ;[firstSubStatus] = await tx
        .select({
          id: pipelineSubStatuses.id,
          closedActions: pipelineSubStatuses.closedActions,
        })
        .from(pipelineSubStatuses)
        .where(
          and(
            eq(pipelineSubStatuses.tenantId, tenantId),
            eq(pipelineSubStatuses.stageKey, stage),
            eq(pipelineSubStatuses.type, 'in_progress'),
          ),
        )
        .orderBy(pipelineSubStatuses.sortOrder)
        .limit(1)
    }
  }

  return {
    defaultSubStatusId: firstSubStatus?.id ?? null,
    defaultClosedAction: (firstSubStatus?.closedActions as string[] | null)?.[0] ?? null,
  }
}

function generateDisplayId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const nums = '0123456789'
  let id = ''
  for (let i = 0; i < 2; i++) id += chars.charAt(Math.floor(Math.random() * chars.length))
  for (let i = 0; i < 4; i++) id += nums.charAt(Math.floor(Math.random() * nums.length))
  return id
}

function isDisplayIdCollision(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false

  const errorRecord = error as Record<string, unknown>
  const causeRecord =
    errorRecord.cause && typeof errorRecord.cause === 'object'
      ? (errorRecord.cause as Record<string, unknown>)
      : {}
  const code = errorRecord.code ?? causeRecord.code
  const constraint = errorRecord.constraint ?? causeRecord.constraint

  return code === '23505' && constraint === 'unq_leads_display_id_tenant'
}

async function createInTransaction(
  tx: LeadTransaction,
  input: CreateLeadFromIntakeInput,
  opts: CreateLeadFromIntakeOptions,
): Promise<CreateLeadFromIntakeResult> {
  const fullName = input.fullName?.trim() ?? ''
  const contactNumber = normalizePhone(input.contactNumber)
  const email = normalizeEmail(input.email)

  if (!contactNumber && !email) {
    return { status: 'invalid', reason: 'A valid phone number or email is required' }
  }
  if (fullName.length < 2) {
    return { status: 'invalid', reason: 'Name must be at least 2 characters' }
  }

  const lockKeys = [
    contactNumber ? JSON.stringify([opts.tenantId, 'phone', contactNumber]) : null,
    email ? JSON.stringify([opts.tenantId, 'email', email]) : null,
  ]
    .filter((key): key is string => key !== null)
    .sort()

  for (const lockKey of lockKeys) {
    await tx.execute(sql`
      select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))
    `)
  }

  const phoneCondition = phoneMatchCondition(contactNumber)
  const emailCondition = email ? eq(leads.email, email) : null
  const duplicateConditions = [phoneCondition, emailCondition].filter(
    (condition): condition is SQL => condition !== null,
  )

  const [existing] = await tx
    .select({
      id: leads.id,
      phoneMatched: phoneCondition
        ? sql<boolean>`${phoneCondition}`
        : sql<boolean>`false`,
      emailMatched: email
        ? sql<boolean>`${leads.email} = ${email}`
        : sql<boolean>`false`,
    })
    .from(leads)
    .where(
      and(
        eq(leads.tenantId, opts.tenantId),
        isNull(leads.deletedAt),
        or(...duplicateConditions),
      ),
    )
    .limit(1)

  if (existing) {
    return {
      status: 'duplicate',
      existingLeadId: existing.id,
      matchedOn:
        existing.phoneMatched && existing.emailMatched
          ? 'both'
          : existing.phoneMatched
            ? 'phone'
            : 'email',
    }
  }

  const seededDefaults = await ensureDefaultSubStatus(tx, opts.tenantId, opts.stage)
  const subStatusId =
    opts.defaultSubStatusId === undefined
      ? seededDefaults.defaultSubStatusId
      : opts.defaultSubStatusId
  const closedAction =
    opts.defaultClosedAction === undefined
      ? seededDefaults.defaultClosedAction
      : opts.defaultClosedAction

  const maxRetries = 5
  let lastError: unknown

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const displayId = generateDisplayId()

    try {
      const lead = await tx.transaction(async (savepoint) => {
        const [row] = await savepoint
          .insert(leads)
          .values({
            displayId,
            tenantId: opts.tenantId,
            fullName,
            contactNumber,
            email,
            city: input.city?.trim() || null,
            country: input.country?.trim() || DEFAULT_LEAD_COUNTRY,
            lastQualification: input.notes || input.lastQualification?.trim() || null,
            grades: input.grades?.trim() || null,
            tuitionBudget: input.tuitionBudget?.trim() || null,
            englishTest: input.englishTest?.trim() || null,
            source: opts.source?.trim() || 'manual',
            assignedTo: opts.assignedTo ?? null,
            officeId: opts.officeId ?? null,
            formId: opts.formId ?? null,
            rawData: opts.rawData ?? null,
            dealValue: input.dealValue?.toString() ?? null,
            dealCurrency: input.dealCurrency ?? 'USD',
            intakeMonth: input.intakeMonth ?? null,
            intakeYear: input.intakeYear ?? null,
            destinationCountry: input.destinationCountry?.trim() || null,
            programOfInterest: input.programOfInterest?.trim() || null,
            createdBy: opts.createdBy ?? null,
            primaryStage: opts.stage,
            stage: opts.stage as typeof leads.$inferInsert.stage,
            subStatusId,
            closedAction,
            updatedAt: new Date(),
          })
          .returning()

        await savepoint.insert(leadStageAssignments).values({
          tenantId: opts.tenantId,
          leadId: row.id,
          stageKey: opts.stage,
          createdBy: opts.createdBy ?? null,
        })

        return row
      })

      return { status: 'created', lead }
    } catch (error) {
      if (!isDisplayIdCollision(error)) throw error
      lastError = error
    }
  }

  throw new Error(
    `Failed to generate a unique display ID after ${maxRetries} attempts`,
    { cause: lastError },
  )
}

export async function createLeadFromIntake(
  input: CreateLeadFromIntakeInput,
  opts: CreateLeadFromIntakeOptions,
): Promise<CreateLeadFromIntakeResult> {
  if (opts.tx) {
    return createInTransaction(opts.tx, input, opts)
  }

  return db.transaction((tx) => createInTransaction(tx, input, opts))
}
