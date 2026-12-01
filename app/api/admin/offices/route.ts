import { and, asc, eq, isNull } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { z } from 'zod'

import { db } from '@/db'
import { offices, tenantMembers, users } from '@/db/schema'
import { requireTenantAdminApi } from '@/lib/tenant-api'
import { errorResponse, successResponse, withApiErrorHandling } from '@/lib/api-response'

const createOfficeSchema = z.object({
  name: z.string().trim().min(1).max(100),
  assignedTo: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(100000).optional(),
}).strict()

function isUniqueViolation(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error &&
    (error as { code?: string }).code === '23505'
}

async function isActiveMember(tenantId: string, userId: string) {
  const [member] = await db
    .select({ userId: tenantMembers.userId })
    .from(tenantMembers)
    .where(and(
      eq(tenantMembers.tenantId, tenantId),
      eq(tenantMembers.userId, userId),
      isNull(tenantMembers.deletedAt),
    ))
    .limit(1)
  return Boolean(member)
}

export async function GET() {
  return withApiErrorHandling(async () => {
    const ctx = await requireTenantAdminApi()
    if (!ctx.ok) return ctx.response

    const [officeRows, members] = await Promise.all([
      db
        .select({
          id: offices.id,
          name: offices.name,
          assignedTo: offices.assignedTo,
          assignedName: users.name,
          isActive: offices.isActive,
          sortOrder: offices.sortOrder,
        })
        .from(offices)
        .leftJoin(users, eq(offices.assignedTo, users.id))
        .where(eq(offices.tenantId, ctx.tenant.id))
        .orderBy(asc(offices.sortOrder), asc(offices.name)),
      db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: tenantMembers.role,
        })
        .from(tenantMembers)
        .innerJoin(users, eq(tenantMembers.userId, users.id))
        .where(and(
          eq(tenantMembers.tenantId, ctx.tenant.id),
          isNull(tenantMembers.deletedAt),
        )),
    ])
    return successResponse({ offices: officeRows, members })
  })
}

export async function POST(request: NextRequest) {
  return withApiErrorHandling(async () => {
    const ctx = await requireTenantAdminApi()
    if (!ctx.ok) return ctx.response

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return errorResponse('Invalid JSON', 'INVALID_JSON', 400)
    }

    const parsed = createOfficeSchema.safeParse(body)
    if (!parsed.success) return errorResponse('Validation failed', 'VALIDATION_ERROR', 400)
    const assignedTo = parsed.data.assignedTo ?? null
    if (assignedTo && !(await isActiveMember(ctx.tenant.id, assignedTo))) {
      return errorResponse('Assignee must be an active tenant member', 'INVALID_ASSIGNEE', 400)
    }

    const [existing] = await db
      .select({ id: offices.id })
      .from(offices)
      .where(and(eq(offices.tenantId, ctx.tenant.id), eq(offices.name, parsed.data.name)))
      .limit(1)
    if (existing) return errorResponse('An office with this name already exists', 'OFFICE_NAME_TAKEN', 409)

    try {
      const [office] = await db
        .insert(offices)
        .values({
          tenantId: ctx.tenant.id,
          name: parsed.data.name,
          assignedTo,
          isActive: parsed.data.isActive ?? true,
          sortOrder: parsed.data.sortOrder ?? 0,
        })
        .returning({
          id: offices.id,
          name: offices.name,
          assignedTo: offices.assignedTo,
          isActive: offices.isActive,
          sortOrder: offices.sortOrder,
        })
      const [assignee] = assignedTo
        ? await db.select({ name: users.name }).from(users).where(eq(users.id, assignedTo)).limit(1)
        : []
      return successResponse({ office: { ...office, assignedName: assignee?.name ?? null } }, 201)
    } catch (error) {
      if (isUniqueViolation(error)) return errorResponse('An office with this name already exists', 'OFFICE_NAME_TAKEN', 409)
      throw error
    }
  })
}
