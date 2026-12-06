import { normalizePhone, phoneMatchCondition } from '@/lib/leads/phone'
import { NextRequest } from 'next/server'
import { and, asc, count, desc, eq, ilike, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm'

import { DEFAULT_LEAD_COUNTRY } from '@/constants/lead-defaults'
import { db } from '@/db'
import { leads, leadTagAssignments, leadTags, leadStageAssignments, leadRevenues, pipelineSubStatuses, csvImports, offices } from '@/db/schema'
import { leadsVisibleWhere } from '@/lib/leads-scope'
import { leadStatusWhere, type LeadStatusFilter } from '@/lib/lead-status'
import { toMemberScope } from '@/lib/member-scope'
import { requirePermissionApi } from '@/lib/tenant-api'
import { leadCreateBodySchema } from '@/lib/validators/lead'
import { successResponse, errorResponse, withApiErrorHandling } from '@/lib/api-response'
import { getTenantPipeline } from '@/lib/pipeline/config'
import { DEFAULT_SUB_STATUSES } from '@/constants/sub-status-defaults'
import { rateLimit } from '@/lib/rate-limit'
import { stripDealFieldsFromList, canEditPayments } from '@/lib/leads/deal-access'
import { z } from 'zod'

const csvFilter = (itemSchema: z.ZodType<string>) =>
  z.string().max(4096).transform((value, ctx): string[] => {
    const values = value.split(',').map((item) => item.trim()).filter(Boolean)
    if (values.length > 50) {
      ctx.addIssue({ code: 'custom', message: 'A filter can contain at most 50 values' })
    }

    const parsedValues = values.flatMap((item, index) => {
      const parsed = itemSchema.safeParse(item)
      if (!parsed.success) {
        ctx.addIssue({ code: 'custom', message: 'Invalid filter value', path: [index] })
        return []
      }
      return [parsed.data]
    })
    return Array.from(new Set(parsedValues))
  }).optional()

const uuidOrUnassigned = z.union([z.string().uuid(), z.literal('unassigned')])
const subStatusSelection = z.string()
  .max(140)
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:::.{1,100})?$/i)

const parseIntakeFilter = (value: string | null, min: number, max: number) => {
  if (!value) return []

  const parsed = value.split(',').flatMap((item) => {
    const trimmed = item.trim()
    if (!/^[+-]?\d+$/.test(trimmed)) return []

    const number = Number.parseInt(trimmed, 10)
    return number >= min && number <= max ? [number] : []
  })

  return Array.from(new Set(parsed)).slice(0, 24)
}

const leadsFilterQuerySchema = z.object({
  stage: csvFilter(z.string().min(1).max(64)),
  subStatusType: csvFilter(z.enum(['in_progress', 'closed_lost'])),
  subStatusId: csvFilter(subStatusSelection),
  closedAction: z.string().max(100).optional(),
  assignedTo: csvFilter(uuidOrUnassigned),
  source: csvFilter(z.string().min(1).max(100)),
  tags: csvFilter(z.string().uuid()),
  campaignName: csvFilter(z.string().min(1).max(200)),
  importFileName: csvFilter(z.string().min(1).max(200)),
  office: csvFilter(uuidOrUnassigned),
  country: csvFilter(z.string().min(1).max(100)),
  appSource: csvFilter(z.enum(['direct_uni', 'partner_portal'])),
  appStatus: csvFilter(z.enum(['tag', 'new_application', 'intake'])),
  hasApplications: csvFilter(z.enum(['yes', 'no'])),
}).strict()

export async function GET(req: NextRequest) {
  return withApiErrorHandling(async () => {
    const ctx = await requirePermissionApi('leads.view')
    if (!ctx.ok) return ctx.response

    // Rate limit: Max 50 requests per 10 seconds per workspace to prevent noisy neighbors
    const rl = rateLimit(`leads-get-${ctx.tenant.id}`, 50, 10000)
    if (!rl.success) {
      return errorResponse('Rate limit exceeded. Please slow down.', 'RATE_LIMIT', 429)
    }

    const url = new URL(req.url)
    const q = (url.searchParams.get('q') ?? url.searchParams.get('search') ?? '').trim()
    const filterQuery = leadsFilterQuerySchema.safeParse({
      stage: url.searchParams.get('stage') ?? undefined,
      subStatusType: url.searchParams.get('subStatusType') ?? undefined,
      subStatusId: url.searchParams.get('subStatusId') ?? undefined,
      closedAction: url.searchParams.get('closedAction') ?? undefined,
      assignedTo: url.searchParams.get('assignedTo') ?? undefined,
      source: url.searchParams.get('source') ?? undefined,
      tags: url.searchParams.get('tags') ?? undefined,
      campaignName: url.searchParams.get('campaignName') ?? undefined,
      importFileName: url.searchParams.get('importFileName') ?? undefined,
      office: url.searchParams.get('office') ?? undefined,
      country: url.searchParams.get('country') ?? undefined,
      appSource: url.searchParams.get('appSource') ?? undefined,
      appStatus: url.searchParams.get('appStatus') ?? undefined,
      hasApplications: url.searchParams.get('hasApplications') ?? undefined,
    })
    if (!filterQuery.success) {
      return errorResponse('Invalid filter query', 'VALIDATION_ERROR', 400)
    }
    const filters = filterQuery.data
    const stages = filters.stage ?? []
    const subStatusTypes = (filters.subStatusType ?? []) as LeadStatusFilter[]
    const subStatusSelections = filters.subStatusId ?? []
    const assignedToValues = filters.assignedTo ?? []
    const sourceValues = filters.source ?? []
    const tagIds = filters.tags ?? []
    const campaignNames = filters.campaignName ?? []
    const importFileNames = filters.importFileName ?? []
    const officeIds = filters.office ?? []
    const countries = filters.country ?? []
    const appSources = filters.appSource ?? []
    const appStatuses = filters.appStatus ?? []
    const applicationValues = filters.hasApplications ?? []
    const idsOnly = url.searchParams.get('idsOnly') === 'true'
    const optionType = url.searchParams.get('optionType')

    if (optionType === 'office') {
      const rows = await db
        .select({ id: offices.id, name: offices.name })
        .from(offices)
        .where(eq(offices.tenantId, ctx.tenant.id))
        .orderBy(asc(offices.sortOrder), asc(offices.name))
      return successResponse({ values: rows })
    }

    if (optionType === 'country-name') {
      const rows = await db
        .selectDistinct({ value: leads.country })
        .from(leads)
        .where(and(
          eq(leads.tenantId, ctx.tenant.id),
          isNull(leads.deletedAt),
          isNotNull(leads.country),
          sql`trim(${leads.country}) <> ''`,
        ))
        .orderBy(asc(leads.country))
      return successResponse({ values: rows.map((row) => row.value).filter((value): value is string => value !== null) })
    }

    if (optionType === 'campaign-name' || optionType === 'file-name') {
      const column = optionType === 'campaign-name' ? csvImports.campaignName : csvImports.fileName

      const rows = await db
        .selectDistinct({ value: column })
        .from(csvImports)
        .where(
          and(
            eq(csvImports.tenantId, ctx.tenant.id),
            isNotNull(column),
            sql`${column} <> ''`,
          ),
        )
        .orderBy(asc(column))

      const csvValues = rows
        .map((row) => row.value)
        .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
        .map((value) => value.trim())

      // Meta (and other non-CSV) leads store the campaign in raw_data.campaign_name
      let metaValues: string[] = []
      if (optionType === 'campaign-name') {
        const metaRows = await db
          .selectDistinct({ value: sql<string | null>`${leads.rawData}->>'campaign_name'` })
          .from(leads)
          .where(
            and(
              eq(leads.tenantId, ctx.tenant.id),
              isNull(leads.deletedAt),
              sql`trim(coalesce(${leads.rawData}->>'campaign_name', '')) <> ''`,
            ),
          )
        metaValues = metaRows
          .map((row) => row.value)
          .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
          .map((value) => value.trim())
      }

      const values = Array.from(new Set([...csvValues, ...metaValues])).sort((a, b) =>
        a.localeCompare(b),
      )

      return successResponse({ values })
    }

    // ── Application filters ───────────────────────────────────
    const appUniversityName = url.searchParams.get('appUniversityName')?.trim()
    const appCourseName = url.searchParams.get('appCourseName')?.trim()
    const appSource = appSources
    const appStatus = appStatuses
    const appIntakeMonths = parseIntakeFilter(url.searchParams.get('appIntakeMonth'), 1, 12)
    const appIntakeYears = parseIntakeFilter(url.searchParams.get('appIntakeYear'), 2000, 2100)
    const hasApplications = applicationValues

    // ── Lead intake filters ────────────────────────────────────
    const leadIntakeMonths = parseIntakeFilter(url.searchParams.get('leadIntakeMonth'), 1, 12)
    const leadIntakeYears = parseIntakeFilter(url.searchParams.get('leadIntakeYear'), 2000, 2100)

    // ── Revenue intake filters ─────────────────────────────────
    const revIntakeMonths = parseIntakeFilter(url.searchParams.get('revIntakeMonth'), 1, 12)
    const revIntakeYears = parseIntakeFilter(url.searchParams.get('revIntakeYear'), 2000, 2100)

    // Whether we need to join applications
    const needsAppJoin = !!(
      appUniversityName || appCourseName || appSource.length || appStatus.length
      || appIntakeMonths.length || appIntakeYears.length
    )

    const conditions = [leadsVisibleWhere(ctx.tenant.id, toMemberScope({ ...ctx, permissions: ctx.permissions ?? [] }))]

    if (q) {
      conditions.push(
        or(
          ilike(leads.fullName, `%${q}%`),
          ilike(leads.email, `%${q}%`),
          ilike(leads.contactNumber, `%${q}%`),
          sql`${leads.id}::text ILIKE ${`%${q}%`}`,
        )!
      )
    }

    if (tagIds.length > 0) {
      const subquery = db
        .select({ leadId: leadTagAssignments.leadId })
        .from(leadTagAssignments)
        .where(inArray(leadTagAssignments.tagId, tagIds))
        .groupBy(leadTagAssignments.leadId)
      conditions.push(inArray(leads.id, subquery))
    }

    if (assignedToValues.length > 0) {
      conditions.push(or(...assignedToValues.map((value) =>
        value === 'unassigned' ? isNull(leads.assignedTo) : eq(leads.assignedTo, value),
      ))!)
    }

    if (sourceValues.length > 0) {
      conditions.push(or(...sourceValues.map((source) => {
        const normalizedSource = source.toLowerCase().replace(/[^a-z0-9]/g, '')
        return sql`regexp_replace(lower(coalesce(${leads.source}, '')), '[^a-z0-9]', '', 'g') = ${normalizedSource}`
      }))!)
    }

    if (stages.length === 1) {
      conditions.push(eq(leads.primaryStage, stages[0]))
    } else if (stages.length > 1) {
      conditions.push(inArray(leads.primaryStage, stages))
    }

    if (subStatusTypes.length > 0) {
      conditions.push(or(...subStatusTypes.flatMap((status) =>
        stages.length > 0
          ? stages.map((stage) => leadStatusWhere(ctx.tenant.id, status, stage))
          : [leadStatusWhere(ctx.tenant.id, status)],
      ))!)
    }

    const legacyClosedAction = filters.closedAction?.trim()
    if (subStatusSelections.length > 0) {
      conditions.push(or(...subStatusSelections.map((selection) => {
        const [id, action] = selection.split('::', 2)
        return and(
          sql`EXISTS (
            SELECT 1 FROM pipeline_sub_statuses pss
            WHERE pss.id = ${leads.subStatusId}
              AND pss.id = ${id}
              AND pss.tenant_id = ${ctx.tenant.id}
          )`,
          action || legacyClosedAction
            ? eq(leads.closedAction, action ?? legacyClosedAction!)
            : undefined,
        )!
      }))!)
    }

    if (subStatusSelections.length === 0 && legacyClosedAction) {
      conditions.push(eq(leads.closedAction, legacyClosedAction))
    }

    if (officeIds.length > 0) {
      conditions.push(or(...officeIds.map((id) =>
        id === 'unassigned' ? isNull(leads.officeId) : eq(leads.officeId, id),
      ))!)
    }

    if (countries.length > 0) {
      conditions.push(or(...countries.map((country) =>
        country === 'unassigned'
          ? sql`coalesce(trim(${leads.country}), '') = ''`
          : sql`trim(${leads.country}) = ${country}`,
      ))!)
    }

    // ── Application filter conditions — uses EXISTS so lead shows once ─
    if (needsAppJoin) {
      conditions.push(
        sql`EXISTS (
          SELECT 1 FROM applications a
          WHERE a.lead_id = ${leads.id}
            AND a.tenant_id = ${ctx.tenant.id}
            ${appUniversityName ? sql`AND a.university_name ILIKE ${'%' + appUniversityName + '%'}` : sql``}
            ${appCourseName ? sql`AND a.course_name ILIKE ${'%' + appCourseName + '%'}` : sql``}
            ${appSource.length ? sql`AND ${inArray(sql`a.source`, appSource)}` : sql``}
            ${appStatus.length ? sql`AND ${inArray(sql`a.application_status`, appStatus)}` : sql``}
            ${appIntakeMonths.length ? sql`AND ${inArray(sql`a.intake_month`, appIntakeMonths)}` : sql``}
            ${appIntakeYears.length ? sql`AND ${inArray(sql`a.intake_year`, appIntakeYears)}` : sql``}
        )`
      )
    }

    // ── Application count filters ──────────────────────────────
    if (hasApplications.length === 1 && hasApplications[0] === 'yes') {
      conditions.push(
        sql`EXISTS (
          SELECT 1 FROM applications a
          WHERE a.lead_id = leads.id
            AND a.tenant_id = ${ctx.tenant.id}
        )`
      )
    } else if (hasApplications.length === 1 && hasApplications[0] === 'no') {
      conditions.push(
        sql`NOT EXISTS (
          SELECT 1 FROM applications a
          WHERE a.lead_id = leads.id
            AND a.tenant_id = ${ctx.tenant.id}
        )`
      )
    }

    // ── Lead intake filter conditions ──────────────────────────
    if (leadIntakeMonths.length > 0) {
      conditions.push(inArray(leads.intakeMonth, leadIntakeMonths))
    }
    if (leadIntakeYears.length > 0) {
      conditions.push(inArray(leads.intakeYear, leadIntakeYears))
    }

    // ── Revenue intake filter (subquery) ───────────────────────
    if (revIntakeMonths.length > 0 || revIntakeYears.length > 0) {
      const revSubConditions = [eq(leadRevenues.leadId, leads.id)]
      if (revIntakeMonths.length > 0) revSubConditions.push(inArray(leadRevenues.intakeMonth, revIntakeMonths))
      if (revIntakeYears.length > 0) revSubConditions.push(inArray(leadRevenues.intakeYear, revIntakeYears))
      conditions.push(
        sql`EXISTS (SELECT 1 FROM lead_revenues WHERE ${and(...revSubConditions)})`
      )
    }

    // ── Campaign name filter ───────────────────────────────────
    if (campaignNames.length > 0) {
      conditions.push(
        inArray(sql`COALESCE(
          (SELECT ci.campaign_name FROM csv_imports ci WHERE ci.id = ${leads.csvImportId} LIMIT 1),
          ${leads.rawData}->>'campaign_name'
        )`, campaignNames),
      )
    }

    // ── Import file name filter ────────────────────────────────
    if (importFileNames.length > 0) {
      conditions.push(inArray(csvImports.fileName, importFileNames))
    }

    const where = and(...conditions)

    const attachTagsToLeads = async <
      T extends {
        id: string
      },
    >(
      rows: T[],
    ): Promise<Array<T & { tags: Array<{ id: string; name: string; color: string }> }>> => {
      if (rows.length === 0) {
        return rows.map((row) => ({ ...row, tags: [] }))
      }

      const leadIds = rows.map((row) => row.id)
      const tagRows = await db
        .select({
          leadId: leadTagAssignments.leadId,
          id: leadTags.id,
          name: leadTags.name,
          color: leadTags.color,
        })
        .from(leadTagAssignments)
        .innerJoin(leadTags, eq(leadTags.id, leadTagAssignments.tagId))
        .where(inArray(leadTagAssignments.leadId, leadIds))

      const tagsByLeadId = new Map<string, Array<{ id: string; name: string; color: string }>>()
      for (const tagRow of tagRows) {
        const current = tagsByLeadId.get(tagRow.leadId) ?? []
        current.push({ id: tagRow.id, name: tagRow.name, color: tagRow.color })
        tagsByLeadId.set(tagRow.leadId, current)
      }

      return rows.map((row) => ({
        ...row,
        tags: tagsByLeadId.get(row.id) ?? [],
      }))
    }

    if (idsOnly) {
      const rows = await db
        .select({ id: leads.id })
        .from(leads)
        .leftJoin(
          csvImports,
          and(eq(csvImports.id, leads.csvImportId), eq(csvImports.tenantId, ctx.tenant.id)),
        )
        .where(where)
        .orderBy(desc(leads.updatedAt))
      return successResponse({ leadIds: rows.map((row) => row.id) })
    }

    const pageParam = url.searchParams.get('page')
    const pageSizeParam = url.searchParams.get('pageSize')
    const paginate = pageParam != null || pageSizeParam != null
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeParam) || 50))
    const page = Math.max(1, Number(pageParam) || 1)
    const offset = (page - 1) * pageSize

    // Common select shape — includes application badge fields
    const leadSelectShape = {
      id: leads.id,
      displayId: leads.displayId,
      tenantId: leads.tenantId,
      fullName: leads.fullName,
      contactNumber: leads.contactNumber,
      email: leads.email,
      city: leads.city,
      country: leads.country,
      lastQualification: leads.lastQualification,
      grades: leads.grades,
      source: leads.source,
      rawData: leads.rawData,
      stage: leads.primaryStage,
      lastContactedAt: leads.lastContactedAt,
      assignedTo: leads.assignedTo,
      officeName: offices.name,
      createdBy: leads.createdBy,
      dealValue: leads.dealValue,
      dealCurrency: leads.dealCurrency,
      createdAt: leads.createdAt,
      updatedAt: leads.updatedAt,
      subStatusType: pipelineSubStatuses.type,
      subStatusLabel: pipelineSubStatuses.label,
      closedAction: leads.closedAction,
      campaignName: sql<string | null>`COALESCE(
        (
          SELECT ci.campaign_name FROM csv_imports ci
          WHERE ci.id = ${leads.csvImportId}
          LIMIT 1
        ),
        ${leads.rawData}->>'campaign_name'
      )`.as('campaign_name'),
      latestLog: sql<string | null>`(
        SELECT body FROM consultant_logs
        WHERE consultant_logs.lead_id = leads.id
        ORDER BY created_at DESC LIMIT 1
      )`.as('latest_log'),
      applicationCount: sql<number>`(
        SELECT count(*)::int FROM applications
        WHERE applications.lead_id = leads.id
      )`.as('application_count'),
    }

    if (paginate) {
      // csv_imports.id is unique, so the left join keeps the count to one row per lead.
      const [totalRow] = await db
        .select({ c: count() })
        .from(leads)
        .leftJoin(
          csvImports,
          and(eq(csvImports.id, leads.csvImportId), eq(csvImports.tenantId, ctx.tenant.id)),
        )
        .where(where)

      const rows = await db.select(leadSelectShape).from(leads)
        .leftJoin(
          csvImports,
          and(eq(csvImports.id, leads.csvImportId), eq(csvImports.tenantId, ctx.tenant.id)),
        )
        .leftJoin(
          pipelineSubStatuses,
          and(
            eq(pipelineSubStatuses.id, leads.subStatusId),
            eq(pipelineSubStatuses.tenantId, ctx.tenant.id),
          ),
        )
        .leftJoin(
          offices,
          and(eq(offices.id, leads.officeId), eq(offices.tenantId, ctx.tenant.id)),
        )
        .where(where)
        .orderBy(desc(leads.updatedAt))
        .limit(pageSize)
        .offset(offset)

      const rowsWithTags = stripDealFieldsFromList(
        await attachTagsToLeads(rows),
        ctx.role,
        ctx.permissions,
      )

      return successResponse({
        leads: rowsWithTags,
        total: Number(totalRow?.c ?? 0),
        page,
        pageSize,
      })
    }

    const rows = await db
      .select(leadSelectShape)
      .from(leads)
      .leftJoin(
        csvImports,
        and(eq(csvImports.id, leads.csvImportId), eq(csvImports.tenantId, ctx.tenant.id)),
      )
      .leftJoin(
        pipelineSubStatuses,
        and(
          eq(pipelineSubStatuses.id, leads.subStatusId),
          eq(pipelineSubStatuses.tenantId, ctx.tenant.id),
        ),
      )
      .leftJoin(
        offices,
        and(eq(offices.id, leads.officeId), eq(offices.tenantId, ctx.tenant.id)),
      )
      .where(where)
      .orderBy(desc(leads.updatedAt))
    const rowsWithTags = stripDealFieldsFromList(
      await attachTagsToLeads(rows),
      ctx.role,
      ctx.permissions,
    )

    return successResponse({ leads: rowsWithTags })
  })
}

export async function POST(req: NextRequest) {
  return withApiErrorHandling(async () => {
    const ctx = await requirePermissionApi('leads.create')
    if (!ctx.ok) return ctx.response

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return errorResponse('Invalid JSON body', 'INVALID_JSON', 400)
    }

    const parsed = leadCreateBodySchema.safeParse(body)
    if (!parsed.success) {
      return errorResponse(
        'Validation failed',
        'VALIDATION_ERROR',
        400
      )
    }

    const data = parsed.data

    if (
      (data.dealValue != null || data.dealCurrency != null) &&
      !canEditPayments(ctx.role, ctx.permissions)
    ) {
      return errorResponse('You do not have permission to set payments', 'FORBIDDEN', 403)
    }

    const nextStage = data.stage as string
    const emailNorm =
      data.email === undefined || data.email === '' || data.email === null
        ? null
        : data.email.trim().toLowerCase()
    const phoneNorm = normalizePhone(data.contactNumber)

    const pipeline = await getTenantPipeline(ctx.tenant.id)
    if (pipeline.stages.length === 0) {
      return errorResponse('Pipeline not configured', 'PIPELINE_NOT_CONFIGURED', 409)
    }
    if (!pipeline.stageKeys.has(nextStage)) {
      return errorResponse('Invalid stage', 'INVALID_STAGE', 400)
    }

    // 1. Duplicate check (if not forced)
    if (!data.force) {
      const dupConditions = [
        emailNorm ? eq(leads.email, emailNorm) : undefined,
        phoneMatchCondition(phoneNorm) ?? undefined,
      ].filter((c): c is NonNullable<typeof c> => c !== undefined)

      if (dupConditions.length > 0) {
        const existing = await db
          .select({ id: leads.id })
          .from(leads)
          .where(
            and(
              eq(leads.tenantId, ctx.tenant.id),
              isNull(leads.deletedAt),
              or(...dupConditions),
            )
          )
          .limit(1)

        if (existing.length > 0) {
          return errorResponse(
            'A lead with this contact number or email already exists',
            'DUPLICATE_LEAD',
            409
          )
        }
      }
    }

    let [firstSubStatus] = await db
      .select({ id: pipelineSubStatuses.id, closedActions: pipelineSubStatuses.closedActions })
      .from(pipelineSubStatuses)
      .where(
        and(
          eq(pipelineSubStatuses.tenantId, ctx.tenant.id),
          eq(pipelineSubStatuses.stageKey, nextStage),
          eq(pipelineSubStatuses.type, 'in_progress'),
        ),
      )
      .orderBy(pipelineSubStatuses.sortOrder)
      .limit(1)

    if (!firstSubStatus) {
      const rows: (typeof pipelineSubStatuses.$inferInsert)[] = []
      for (const [sKey, subStatuses] of Object.entries(DEFAULT_SUB_STATUSES)) {
        subStatuses.forEach((ss, index) => {
          rows.push({
            tenantId: ctx.tenant.id,
            stageKey: sKey,
            label: ss.label,
            type: ss.type,
            closedActions: ss.closedActions,
            sortOrder: index,
          })
        })
      }
      if (rows.length > 0) {
        await db.insert(pipelineSubStatuses).values(rows).onConflictDoNothing()
        const [seededFirst] = await db
          .select({ id: pipelineSubStatuses.id, closedActions: pipelineSubStatuses.closedActions })
          .from(pipelineSubStatuses)
          .where(
            and(
              eq(pipelineSubStatuses.tenantId, ctx.tenant.id),
              eq(pipelineSubStatuses.stageKey, nextStage),
              eq(pipelineSubStatuses.type, 'in_progress'),
            ),
          )
          .orderBy(pipelineSubStatuses.sortOrder)
          .limit(1)
        firstSubStatus = seededFirst
      }
    }

    const defaultSubStatusId = firstSubStatus?.id ?? null
    const defaultClosedAction = (firstSubStatus?.closedActions as string[])?.[0] ?? null

    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
    const nums = '0123456789'
    let shortId = ''
    for (let i = 0; i < 2; i++) shortId += chars.charAt(Math.floor(Math.random() * chars.length))
    for (let i = 0; i < 4; i++) shortId += nums.charAt(Math.floor(Math.random() * nums.length))

    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(leads)
        .values({
          displayId: shortId,
          tenantId: ctx.tenant.id,
          fullName: data.fullName,
          contactNumber: phoneNorm,
          email: emailNorm,
          city: data.city?.trim() || null,
          country: data.country?.trim() || DEFAULT_LEAD_COUNTRY,
          lastQualification: data.notes || data.lastQualification?.trim() || null,
          grades: data.grades?.trim() || null,
          source: data.source?.trim() || (ctx.role === 'PRO' ? 'Walk-in' : 'manual'),
          assignedTo: ctx.role !== 'ADMIN' ? ctx.dbUserId : (data.assignedTo ?? null),
          dealValue: canEditPayments(ctx.role, ctx.permissions)
            ? data.dealValue?.toString() ?? null
            : null,
          dealCurrency: canEditPayments(ctx.role, ctx.permissions)
            ? data.dealCurrency ?? 'USD'
            : 'USD',
          // NEW – intake & destination fields
          intakeMonth: typeof data.intakeMonth === 'number' ? data.intakeMonth : null,
          intakeYear: typeof data.intakeYear === 'number' ? data.intakeYear : null,
          destinationCountry: data.destinationCountry?.trim() || null,
          programOfInterest: data.programOfInterest?.trim() || null,
          createdBy: ctx.dbUserId,
          primaryStage: nextStage,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          stage: nextStage as any,
          subStatusId: defaultSubStatusId,
          closedAction: defaultClosedAction,
          updatedAt: new Date(),
        })
        .returning()

      await tx.insert(leadStageAssignments).values({
        tenantId: ctx.tenant.id,
        leadId: row.id,
        stageKey: nextStage,
        createdBy: ctx.dbUserId,
      })

      return row
    })

    return successResponse({ lead: created }, 201)
  })
}
