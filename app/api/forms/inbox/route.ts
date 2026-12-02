import { and, asc, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm'

import { db } from '@/db'
import { forms, leads, offices, tenantMembers, users } from '@/db/schema'
import { can } from '@/lib/authz'
import { successResponse, withApiErrorHandling } from '@/lib/api-response'
import { requireTenantMemberApi } from '@/lib/tenant-api'

export async function GET() {
  return withApiErrorHandling(async () => {
    const ctx = await requireTenantMemberApi()
    if (!ctx.ok) return ctx.response

    const leadRows = await db
      .select({
        id: leads.id,
        displayId: leads.displayId,
        fullName: leads.fullName,
        contactNumber: leads.contactNumber,
        email: leads.email,
        city: leads.city,
        country: leads.country,
        lastQualification: leads.lastQualification,
        grades: leads.grades,
        tuitionBudget: leads.tuitionBudget,
        intakeMonth: leads.intakeMonth,
        intakeYear: leads.intakeYear,
        programOfInterest: leads.programOfInterest,
        destinationCountry: leads.destinationCountry,
        englishTest: leads.englishTest,
        source: leads.source,
        formAnswers: sql<unknown>`${leads.rawData}->'form'->'answers'`,
        campaignName: sql<string | null>`${leads.rawData}->>'campaign_name'`,
        stage: leads.primaryStage,
        subStatusType: sql<string | null>`(
          SELECT type FROM pipeline_sub_statuses
          WHERE pipeline_sub_statuses.id = ${leads.subStatusId}
          LIMIT 1
        )`,
        assignedTo: leads.assignedTo,
        assignedToName: users.name,
        createdAt: leads.createdAt,
        updatedAt: leads.updatedAt,
        formName: forms.name,
        officeId: leads.officeId,
        officeName: offices.name,
      })
      .from(leads)
      .innerJoin(forms, and(
        eq(leads.formId, forms.id),
        eq(forms.tenantId, ctx.tenant.id),
      ))
      .leftJoin(offices, and(
        eq(leads.officeId, offices.id),
        eq(offices.tenantId, ctx.tenant.id),
      ))
      .leftJoin(tenantMembers, and(
        eq(tenantMembers.tenantId, ctx.tenant.id),
        eq(tenantMembers.userId, leads.assignedTo),
        isNull(tenantMembers.deletedAt),
      ))
      .leftJoin(users, eq(users.id, tenantMembers.userId))
      .where(and(
        eq(leads.tenantId, ctx.tenant.id),
        isNotNull(leads.formId),
        isNull(leads.assignedTo),
        isNull(leads.deletedAt),
      ))
      .orderBy(desc(leads.createdAt), desc(leads.id))

    const members = can(ctx.permissions, 'leads.assign')
      ? await db
          .select({
            id: users.id,
            name: users.name,
            role: tenantMembers.role,
          })
          .from(tenantMembers)
          .innerJoin(users, eq(tenantMembers.userId, users.id))
          .where(and(
            eq(tenantMembers.tenantId, ctx.tenant.id),
            isNull(tenantMembers.deletedAt),
          ))
          .orderBy(asc(users.name))
      : []

    return successResponse({ leads: leadRows, members })
  })
}
