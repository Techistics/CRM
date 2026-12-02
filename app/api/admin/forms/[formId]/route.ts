import { and, eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import { z } from 'zod'

import { db } from '@/db'
import { forms } from '@/db/schema'
import { requireTenantAdminApi } from '@/lib/tenant-api'
import { errorResponse, successResponse, withApiErrorHandling } from '@/lib/api-response'
import { formFieldsSchema } from '@/lib/forms/field-definition'

const updateFormSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  isActive: z.boolean().optional(),
  assignmentMode: z.enum(['inbox', 'office']).optional(),
  fields: formFieldsSchema.nullable().optional(),
}).strict().refine((value) =>
  value.name !== undefined ||
  value.isActive !== undefined ||
  value.assignmentMode !== undefined ||
  value.fields !== undefined,
)

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ formId: string }> },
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

    const parsed = updateFormSchema.safeParse(body)
    if (!parsed.success) return errorResponse('Validation failed', 'VALIDATION_ERROR', 400)

    const { formId } = await params
    const [form] = await db
      .update(forms)
      .set(parsed.data)
      .where(and(eq(forms.id, formId), eq(forms.tenantId, ctx.tenant.id)))
      .returning({
        id: forms.id,
        name: forms.name,
        slug: forms.slug,
        isActive: forms.isActive,
        assignmentMode: forms.assignmentMode,
        fields: forms.fields,
      })

    if (!form) return errorResponse('Form not found', 'NOT_FOUND', 404)
    return successResponse({ form })
  })
}
