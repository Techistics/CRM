import { eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { z } from 'zod'

import { db } from '@/db'
import { forms } from '@/db/schema'
import { requireTenantAdminApi } from '@/lib/tenant-api'
import { errorResponse, successResponse, withApiErrorHandling } from '@/lib/api-response'
import { formFieldsSchema } from '@/lib/forms/field-definition'

const createFormSchema = z.object({
  name: z.string().trim().min(1).max(100),
  slug: z.string().trim().min(1).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  assignmentMode: z.enum(['inbox', 'office']).optional(),
  fields: formFieldsSchema.nullable().optional(),
}).strict()

const slugQuerySchema = z.object({
  slug: z.string().min(1).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
}).strict()

function isUniqueViolation(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error &&
    (error as { code?: string }).code === '23505'
}

export async function GET(request: NextRequest) {
  return withApiErrorHandling(async () => {
    const ctx = await requireTenantAdminApi()
    if (!ctx.ok) return ctx.response

    const query = slugQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams))
    if (!query.success) return errorResponse('Invalid query', 'VALIDATION_ERROR', 400)

    if (query.data.slug) {
      const [existing] = await db
        .select({ id: forms.id })
        .from(forms)
        .where(eq(forms.slug, query.data.slug))
        .limit(1)
      return successResponse({ available: !existing })
    }

    const rows = await db
      .select({
        id: forms.id,
        name: forms.name,
        slug: forms.slug,
        isActive: forms.isActive,
        assignmentMode: forms.assignmentMode,
        fields: forms.fields,
      })
      .from(forms)
      .where(eq(forms.tenantId, ctx.tenant.id))
    return successResponse({ forms: rows })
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

    const parsed = createFormSchema.safeParse(body)
    if (!parsed.success) return errorResponse('Validation failed', 'VALIDATION_ERROR', 400)

    const [existing] = await db
      .select({ id: forms.id })
      .from(forms)
      .where(eq(forms.slug, parsed.data.slug))
      .limit(1)
    if (existing) return errorResponse('This slug is already in use', 'SLUG_TAKEN', 409)

    try {
      const [form] = await db
        .insert(forms)
        .values({
          tenantId: ctx.tenant.id,
          name: parsed.data.name,
          slug: parsed.data.slug,
          assignmentMode: parsed.data.assignmentMode ?? 'office',
          fields: parsed.data.fields ?? null,
          createdBy: ctx.dbUserId,
        })
        .returning({
          id: forms.id,
          name: forms.name,
          slug: forms.slug,
          isActive: forms.isActive,
          assignmentMode: forms.assignmentMode,
          fields: forms.fields,
        })
      return successResponse({ form }, 201)
    } catch (error) {
      if (isUniqueViolation(error)) return errorResponse('This slug is already in use', 'SLUG_TAKEN', 409)
      throw error
    }
  })
}
