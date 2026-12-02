import { NextRequest } from 'next/server'
import { z } from 'zod'

import { errorResponse, successResponse, withApiErrorHandling } from '@/lib/api-response'
import { assignFormInboxLeads } from '@/lib/forms/assign-form-inbox-leads'
import { requirePermissionApi } from '@/lib/tenant-api'

const assignSchema = z.object({
  assignedTo: z.string().uuid(),
}).strict()

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ leadId: string }> },
) {
  return withApiErrorHandling(async () => {
    const ctx = await requirePermissionApi('leads.assign')
    if (!ctx.ok) return ctx.response

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return errorResponse('Invalid JSON body', 'INVALID_JSON', 400)
    }

    const parsed = assignSchema.safeParse(body)
    if (!parsed.success) return errorResponse('Validation failed', 'VALIDATION_ERROR', 400)

    const { leadId } = await params
    const result = await assignFormInboxLeads({
      tenantId: ctx.tenant.id,
      actorUserId: ctx.dbUserId,
      leadIds: [leadId],
      assigneeId: parsed.data.assignedTo,
    })

    if (result.status === 'invalid_assignee') {
      return errorResponse('Assignee must be an active workspace member', 'INVALID_ASSIGNEE', 400)
    }
    if (result.assigned === 0) {
      return errorResponse('This form lead is no longer in the inbox', 'NOT_IN_INBOX', 409)
    }

    return successResponse({ success: true })
  })
}
