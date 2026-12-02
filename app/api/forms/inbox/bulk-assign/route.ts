import { NextRequest } from 'next/server'
import { z } from 'zod'

import { errorResponse, successResponse, withApiErrorHandling } from '@/lib/api-response'
import { assignFormInboxLeads } from '@/lib/forms/assign-form-inbox-leads'
import { requirePermissionApi } from '@/lib/tenant-api'

const bulkAssignSchema = z.object({
  leadIds: z.array(z.string().uuid()).min(1).max(100)
    .refine((leadIds) => new Set(leadIds).size === leadIds.length),
  assigneeId: z.string().uuid(),
}).strict()

export async function POST(request: NextRequest) {
  return withApiErrorHandling(async () => {
    const ctx = await requirePermissionApi('leads.assign')
    if (!ctx.ok) return ctx.response

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return errorResponse('Invalid JSON body', 'INVALID_JSON', 400)
    }

    const parsed = bulkAssignSchema.safeParse(body)
    if (!parsed.success) return errorResponse('Validation failed', 'VALIDATION_ERROR', 400)

    const result = await assignFormInboxLeads({
      tenantId: ctx.tenant.id,
      actorUserId: ctx.dbUserId,
      leadIds: parsed.data.leadIds,
      assigneeId: parsed.data.assigneeId,
    })
    if (result.status === 'invalid_assignee') {
      return errorResponse('Assignee must be an active workspace member', 'INVALID_ASSIGNEE', 400)
    }

    return successResponse({ assigned: result.assigned, skipped: result.skipped })
  })
}
