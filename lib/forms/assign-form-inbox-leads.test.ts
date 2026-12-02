import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { and, eq, inArray } from 'drizzle-orm'

if (!process.env.DATABASE_URL?.includes('ep-icy-block-amxzga79')) {
  throw new Error('Tests must run against the Test branch only')
}

let m: {
  db: typeof import('@/db')['db']
  s: typeof import('@/db/schema')
  assign: typeof import('./assign-form-inbox-leads')['assignFormInboxLeads']
}
let tenantA: string
let tenantB: string
let actorId: string
let assigneeId: string
let formId: string
let otherFormId: string
let eligibleLeadId: string
let assignedLeadId: string
let nonFormLeadId: string
let otherTenantLeadId: string

beforeAll(async () => {
  const [{ db }, s, { assignFormInboxLeads }] = await Promise.all([
    import('@/db'),
    import('@/db/schema'),
    import('./assign-form-inbox-leads'),
  ])
  m = { db, s, assign: assignFormInboxLeads }

  const stamp = Date.now()
  const [tenant, otherTenant] = await db.insert(s.tenants).values([
    { slug: `form-assign-${stamp}`, name: 'Form Assign Test' },
    { slug: `form-assign-other-${stamp}`, name: 'Other Form Assign Test' },
  ]).returning()
  tenantA = tenant.id
  tenantB = otherTenant.id

  const [actor, assignee] = await db.insert(s.users).values([
    { email: `form-assign-actor-${stamp}@example.com`, name: 'Admin Actor' },
    { email: `form-assign-target-${stamp}@example.com`, name: 'Lead Assignee' },
  ]).returning()
  actorId = actor.id
  assigneeId = assignee.id

  await db.insert(s.tenantMembers).values([
    { tenantId: tenantA, userId: actorId, role: 'ADMIN' },
    { tenantId: tenantA, userId: assigneeId, role: 'PRO' },
  ])

  const [form, otherForm] = await db.insert(s.forms).values([
    { tenantId: tenantA, slug: `form-assign-${stamp}`, name: 'Form Assign' },
    { tenantId: tenantB, slug: `form-assign-other-${stamp}`, name: 'Other Form Assign' },
  ]).returning()
  formId = form.id
  otherFormId = otherForm.id

  const insertedLeads = await db.insert(s.leads).values([
    { tenantId: tenantA, formId, fullName: 'Eligible Form Lead' },
    { tenantId: tenantA, formId, fullName: 'Already Assigned Lead', assignedTo: assigneeId },
    { tenantId: tenantA, fullName: 'Non-form Lead' },
    { tenantId: tenantB, formId: otherFormId, fullName: 'Other Tenant Lead' },
  ]).returning({ id: s.leads.id })
  eligibleLeadId = insertedLeads[0].id
  assignedLeadId = insertedLeads[1].id
  nonFormLeadId = insertedLeads[2].id
  otherTenantLeadId = insertedLeads[3].id
})

afterAll(async () => {
  await m.db.delete(m.s.tenants).where(inArray(m.s.tenants.id, [tenantA, tenantB]))
  await m.db.delete(m.s.users).where(inArray(m.s.users.id, [actorId, assigneeId]))
})

describe('assignFormInboxLeads', () => {
  it('assigns eligible form leads, skips other rows, and notifies the assignee', async () => {
    const result = await m.assign({
      tenantId: tenantA,
      actorUserId: actorId,
      leadIds: [eligibleLeadId, assignedLeadId, nonFormLeadId, otherTenantLeadId],
      assigneeId,
    })

    expect(result).toEqual({ status: 'assigned', assigned: 1, skipped: 3 })

    const [eligibleLead] = await m.db
      .select({ assignedTo: m.s.leads.assignedTo })
      .from(m.s.leads)
      .where(eq(m.s.leads.id, eligibleLeadId))
    expect(eligibleLead.assignedTo).toBe(assigneeId)

    const notifications = await m.db
      .select({ type: m.s.notifications.type })
      .from(m.s.notifications)
      .where(and(
        eq(m.s.notifications.leadId, eligibleLeadId),
        eq(m.s.notifications.userId, assigneeId),
      ))
    expect(notifications).toEqual([{ type: 'lead_assigned' }])

    const skippedLeadIds = [assignedLeadId, nonFormLeadId, otherTenantLeadId]
    const skippedNotifications = await m.db
      .select({ id: m.s.notifications.id })
      .from(m.s.notifications)
      .where(inArray(m.s.notifications.leadId, skippedLeadIds))
    expect(skippedNotifications).toHaveLength(0)
  })
})
