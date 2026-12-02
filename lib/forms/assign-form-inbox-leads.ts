import { and, eq, inArray, isNotNull, isNull } from 'drizzle-orm'

import { db } from '@/db'
import { leads, notifications, tenantMembers } from '@/db/schema'

export type AssignFormInboxLeadsResult =
  | { status: 'invalid_assignee' }
  | { status: 'assigned'; assigned: number; skipped: number }

export async function assignFormInboxLeads({
  tenantId,
  actorUserId,
  leadIds,
  assigneeId,
}: {
  tenantId: string
  actorUserId: string
  leadIds: string[]
  assigneeId: string
}): Promise<AssignFormInboxLeadsResult> {
  const uniqueLeadIds = [...new Set(leadIds)]

  return db.transaction(async (tx) => {
    const [assignee] = await tx
      .select({ userId: tenantMembers.userId })
      .from(tenantMembers)
      .where(and(
        eq(tenantMembers.tenantId, tenantId),
        eq(tenantMembers.userId, assigneeId),
        isNull(tenantMembers.deletedAt),
      ))
      .limit(1)

    if (!assignee) return { status: 'invalid_assignee' }
    if (uniqueLeadIds.length === 0) return { status: 'assigned', assigned: 0, skipped: 0 }

    const assignedLeads = await tx
      .update(leads)
      .set({
        assignedTo: assignee.userId,
        updatedAt: new Date(),
        reassignedFrom: null,
      })
      .where(and(
        eq(leads.tenantId, tenantId),
        inArray(leads.id, uniqueLeadIds),
        isNotNull(leads.formId),
        isNull(leads.assignedTo),
        isNull(leads.deletedAt),
      ))
      .returning({ id: leads.id, fullName: leads.fullName })

    if (assignedLeads.length > 0) {
      await tx.insert(notifications).values(assignedLeads.map((lead) => ({
        tenantId,
        userId: assignee.userId,
        title: 'New lead assigned',
        body: `${lead.fullName} has been assigned to you`,
        type: 'lead_assigned' as const,
        leadId: lead.id,
      })))

      const admins = await tx
        .select({ userId: tenantMembers.userId })
        .from(tenantMembers)
        .where(and(
          eq(tenantMembers.tenantId, tenantId),
          eq(tenantMembers.role, 'ADMIN'),
          isNull(tenantMembers.deletedAt),
        ))

      const adminRecipients = admins
        .map(({ userId }) => userId)
        .filter((userId) => userId !== actorUserId && userId !== assignee.userId)
      if (adminRecipients.length > 0) {
        await tx.insert(notifications).values(assignedLeads.flatMap((lead) =>
          adminRecipients.map((userId) => ({
            tenantId,
            userId,
            title: 'Lead assigned',
            body: `${lead.fullName} has been assigned to a workspace member`,
            type: 'lead_assigned' as const,
            leadId: lead.id,
          })),
        ))
      }
    }

    return {
      status: 'assigned',
      assigned: assignedLeads.length,
      skipped: uniqueLeadIds.length - assignedLeads.length,
    }
  })
}
