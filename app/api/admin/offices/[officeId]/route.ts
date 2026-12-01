import { and, eq, isNull } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { z } from 'zod'

import { db } from '@/db'
import { offices, tenantMembers, users } from '@/db/schema'
import { requireTenantAdminApi } from '@/lib/tenant-api'
import { errorResponse, successResponse, withApiErrorHandling } from '@/lib/api-response'

const updateOfficeSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  assignedTo: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(100000).optional(),
}).strict().refine((value) =>
  value.name !== undefined ||
  value.assignedTo !== undefined ||
  value.isActive !== undefined ||
  value.sortOrder !== undefined,
)

function isUniqueViolation(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error &&
    (error as { code?: string }).code === '23505'
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ officeId: string }> },
) {
  return withApiErrorHandling(async () => {
    const ctx = await requireTenantAdminApi()
    if (!ctx.ok) return ctx.response

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return errorResponse('Invalid JSON', 'INVALID_JSON', 400)
    }

    const parsed = updateOfficeSchema.safeParse(body)
    if (!parsed.success) return errorResponse('Validation failed', 'VALIDATION_ERROR', 400)
    const { officeId } = await params

    const [existingOffice] = await db
      .select({ id: offices.id })
      .from(offices)
      .where(and(eq(offices.id, officeId), eq(offices.tenantId, ctx.tenant.id)))
      .limit(1)
    if (!existingOffice) return errorResponse('Office not found', 'NOT_FOUND', 404)

    if (parsed.data.assignedTo) {
      const [member] = await db
        .select({ userId: tenantMembers.userId })
        .from(tenantMembers)
        .where(and(
          eq(tenantMembers.tenantId, ctx.tenant.id),
          eq(tenantMembers.userId, parsed.data.assignedTo),
          isNull(tenantMembers.deletedAt),
        ))
        .limit(1)
      if (!member) return errorResponse('Assignee must be an active tenant member', 'INVALID_ASSIGNEE', 400)
    }

    if (parsed.data.name !== undefined) {
      const [duplicate] = await db
        .select({ id: offices.id })
        .from(offices)
        .where(and(
          eq(offices.tenantId, ctx.tenant.id),
          eq(offices.name, parsed.data.name),
        ))
        .limit(1)
      if (duplicate && duplicate.id !== officeId) {
        return errorResponse('An office with this name already exists', 'OFFICE_NAME_TAKEN', 409)
      }
    }

    try {
      const [office] = await db
        .update(offices)
        .set(parsed.data)
        .where(and(eq(offices.id, officeId), eq(offices.tenantId, ctx.tenant.id)))
        .returning({
          id: offices.id,
          name: offices.name,
          assignedTo: offices.assignedTo,
          isActive: offices.isActive,
          sortOrder: offices.sortOrder,
        })
      const [assignee] = office.assignedTo
        ? await db.select({ name: users.name }).from(users).where(eq(users.id, office.assignedTo)).limit(1)
        : []
      return successResponse({ office: { ...office, assignedName: assignee?.name ?? null } })
    } catch (error) {
      if (isUniqueViolation(error)) return errorResponse('An office with this name already exists', 'OFFICE_NAME_TAKEN', 409)
      throw error
    }
  })
}
