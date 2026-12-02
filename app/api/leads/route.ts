import { normalizePhone, phoneMatchCondition } from '@/lib/leads/phone'
import { NextRequest } from 'next/server'
import { and, asc, count, desc, eq, ilike, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm'

import { DEFAULT_LEAD_COUNTRY } from '@/constants/lead-defaults'
import { db } from '@/db'
import { leads, leadTagAssignments, leadTags, leadStageAssignments, leadRevenues, pipelineSubStatuses, csvImports, offices } from '@/db/schema'
import { leadsVisibleWhere } from '@/lib/leads-scope'
import { leadStatusWhere } from '@/lib/lead-status'
import { toMemberScope } from '@/lib/member-scope'
import { requirePermissionApi } from '@/lib/tenant-api'
import { leadCreateBodySchema } from '@/lib/validators/lead'
import { successResponse, errorResponse, withApiErrorHandling } from '@/lib/api-response'
import { getTenantPipeline } from '@/lib/pipeline/config'
import { DEFAULT_SUB_STATUSES } from '@/constants/sub-status-defaults'
import { rateLimit } from '@/lib/rate-limit'
import { stripDealFieldsFromList, canEditPayments } from '@/lib/leads/deal-access'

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
    const tagsParam = url.searchParams.get('tags')
    const assignedTo = url.searchParams.get('assignedTo')?.trim()
    const source = url.searchParams.get('source')?.trim()
    const stages = url.searchParams.get('stage')?.split(',').map((value) => value.trim()).filter(Boolean) ?? []
    const subStatusType = url.searchParams.get('subStatusType')?.trim()
    const subStatusId = url.searchParams.get('subStatusId')?.trim()
    const idsOnly = url.searchParams.get('idsOnly') === 'true'
    const optionType = url.searchParams.get('optionType')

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
    const appSource = url.searchParams.get('appSource')?.trim() as 'direct_uni' | 'partner_portal' | undefined | null
    const appStatus = url.searchParams.get('appStatus')?.trim() as 'tag' | 'new_application' | 'intake' | undefined | null
    const appIntakeMonthRaw = url.searchParams.get('appIntakeMonth')?.trim()
    const appIntakeYearRaw = url.searchParams.get('appIntakeYear')?.trim()
    const appIntakeMonth = appIntakeMonthRaw ? parseInt(appIntakeMonthRaw, 10) : null
    const appIntakeYear = appIntakeYearRaw ? parseInt(appIntakeYearRaw, 10) : null
    const hasApplications = url.searchParams.get('hasApplications')?.trim()

    // ── Lead intake filters ────────────────────────────────────
    const leadIntakeMonthRaw = url.searchParams.get('leadIntakeMonth')?.trim()
    const leadIntakeYearRaw = url.searchParams.get('leadIntakeYear')?.trim()
    const leadIntakeMonth = leadIntakeMonthRaw ? parseInt(leadIntakeMonthRaw, 10) : null
    const leadIntakeYear = leadIntakeYearRaw ? parseInt(leadIntakeYearRaw, 10) : null

    // ── Revenue intake filters ─────────────────────────────────
    const revIntakeMonthRaw = url.searchParams.get('revIntakeMonth')?.trim()
    const revIntakeYearRaw = url.searchParams.get('revIntakeYear')?.trim()
    const revIntakeMonth = revIntakeMonthRaw ? parseInt(revIntakeMonthRaw, 10) : null
    const revIntakeYear = revIntakeYearRaw ? parseInt(revIntakeYearRaw, 10) : null

    // ── Campaign & File Name filters ────────────────────────────────────────
    const campaignName = url.searchParams.get('campaignName')
    const importFileName = url.searchParams.get('importFileName')

    // Whether we need to join applications
    const needsAppJoin = !!(appUniversityName || appCourseName || appSource || appStatus || appIntakeMonth || appIntakeYear)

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

    if (tagsParam) {
      const tagIds = tagsParam.split(',').filter(Boolean)
      if (tagIds.length > 0) {
        // Strict AND logic: lead must have ALL selected tags
        const subquery = db
          .select({ leadId: leadTagAssignments.leadId })
          .from(leadTagAssignments)
          .where(inArray(leadTagAssignments.tagId, tagIds))
          .groupBy(leadTagAssignments.leadId)
          .having(sql`count(distinct ${leadTagAssignments.tagId}) = ${tagIds.length}`)

        conditions.push(inArray(leads.id, subquery))
      }
    }

    if (assignedTo) {
      if (assignedTo === 'unassigned') {
        conditions.push(isNull(leads.assignedTo))
      } else {
        conditions.push(eq(leads.assignedTo, assignedTo))
      }
    }

    if (source) {
      const normalizedSource = source.toLowerCase().replace(/[^a-z0-9]/g, '')
      conditions.push(
        sql`regexp_replace(lower(coalesce(${leads.source}, '')), '[^a-z0-9]', '', 'g') = ${normalizedSource}`,
      )
    }

    if (stages.length === 1) {
      conditions.push(eq(leads.primaryStage, stages[0]))
    } else if (stages.length > 1) {
      conditions.push(inArray(leads.primaryStage, stages))
    }

    if (subStatusType === 'in_progress' || subStatusType === 'closed_lost') {
      conditions.push(leadStatusWhere(ctx.tenant.id, subStatusType, stages.length === 1 ? stages[0] : null))
    }

    if (subStatusId) {
      conditions.push(eq(leads.subStatusId, subStatusId))
    }

    const closedActionFilter = url.searchParams.get('closedAction')?.trim()
    if (closedActionFilter) {
      conditions.push(eq(leads.closedAction, closedActionFilter))
    }

    // ── Application filter conditions — uses EXISTS so lead shows once ─
    if (needsAppJoin) {
      conditions.push(
        sql`EXISTS (
          SELECT 1 FROM applications a
          WHERE a.lead_id = ${leads.id}
            AND a.tenant_id = ${ctx.tenant.id}
            ${appUniversityName ? sql`AND a.university_name ILIKE ${'%' + appUniversityName + '%'}` : sql``
          }
            ${appCourseName ? sql`AND a.course_name ILIKE ${'%' + appCourseName + '%'}` : sql``
          }
            ${appSource ? sql`AND a.source = ${appSource}` : sql``
          }
            ${appStatus ? sql`AND a.application_status = ${appStatus}` : sql``
          }
            ${appIntakeMonth ? sql`AND a.intake_month = ${appIntakeMonth}` : sql``
          }
            ${appIntakeYear ? sql`AND a.intake_year = ${appIntakeYear}` : sql``
          }
        )`
      )
    }

    // ── Application count filters ──────────────────────────────
    if (hasApplications === 'yes') {
      conditions.push(
        sql`EXISTS (
          SELECT 1 FROM applications a
          WHERE a.lead_id = leads.id
            AND a.tenant_id = ${ctx.tenant.id}
        )`
      )
    } else if (hasApplications === 'no') {
      conditions.push(
        sql`NOT EXISTS (
          SELECT 1 FROM applications a
          WHERE a.lead_id = leads.id
            AND a.tenant_id = ${ctx.tenant.id}
        )`
      )
    }

    // ── Lead intake filter conditions ──────────────────────────
    if (leadIntakeMonth) {
      conditions.push(eq(leads.intakeMonth, leadIntakeMonth))
    }
    if (leadIntakeYear) {
      conditions.push(eq(leads.intakeYear, leadIntakeYear))
    }

    // ── Revenue intake filter (subquery) ───────────────────────
    if (revIntakeMonth || revIntakeYear) {
      const revSubConditions = [eq(leadRevenues.leadId, leads.id)]
      if (revIntakeMonth) revSubConditions.push(eq(leadRevenues.intakeMonth, revIntakeMonth))
      if (revIntakeYear) revSubConditions.push(eq(leadRevenues.intakeYear, revIntakeYear))
      conditions.push(
        sql`EXISTS (SELECT 1 FROM lead_revenues WHERE ${and(...revSubConditions)})`
      )
    }

    // ── Campaign name filter ───────────────────────────────────
    if (campaignName?.trim()) {
      conditions.push(
        sql`COALESCE(
          (SELECT ci.campaign_name FROM csv_imports ci WHERE ci.id = ${leads.csvImportId} LIMIT 1),
          ${leads.rawData}->>'campaign_name'
        ) = ${campaignName.trim()}`,
      )
    }

    // ── Import file name filter ────────────────────────────────
    if (importFileName?.trim()) {
      conditions.push(eq(csvImports.fileName, importFileName))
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
      subStatusType: sql<string | null>`(
        SELECT type FROM pipeline_sub_statuses
        WHERE pipeline_sub_statuses.id = ${leads.subStatusId}
        LIMIT 1
      )`.as('sub_status_type'),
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
