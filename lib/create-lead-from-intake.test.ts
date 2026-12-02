import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { eq, inArray } from 'drizzle-orm'

if (!process.env.DATABASE_URL?.includes('ep-icy-block-amxzga79')) {
  throw new Error('Tests must run against the Test branch only')
}

let m: {
  db: typeof import('@/db')['db']
  s: typeof import('@/db/schema')
  create: typeof import('./leads/create-lead-from-intake')['createLeadFromIntake']
}
let tenantA: string
let tenantB: string

const opts = (tenantId: string) => ({ tenantId, stage: 'new_lead', source: 'test' })

async function countLeads(tenantId: string) {
  const rows = await m.db.select({ id: m.s.leads.id }).from(m.s.leads)
    .where(eq(m.s.leads.tenantId, tenantId))
  return rows.length
}

beforeAll(async () => {
  const [{ db }, s, { createLeadFromIntake }] = await Promise.all([
    import('@/db'),
    import('@/db/schema'),
    import('./leads/create-lead-from-intake'),
  ])
  m = { db, s, create: createLeadFromIntake }
  const stamp = Date.now()
  const [a, b] = await db.insert(s.tenants).values([
    { slug: `test-a-${stamp}`, name: 'Test A' },
    { slug: `test-b-${stamp}`, name: 'Test B' },
  ]).returning()
  tenantA = a.id
  tenantB = b.id
})

afterAll(async () => {
  // leads, sub-statuses and stage assignments cascade-delete with the tenant
  await m.db.delete(m.s.tenants).where(inArray(m.s.tenants.id, [tenantA, tenantB]))
})

describe('createLeadFromIntake', () => {
  it('creates a lead and treats all Pakistani phone formats as the same number', async () => {
    const first = await m.create({ fullName: 'Ali Khan', contactNumber: '03001110001' }, opts(tenantA))
    expect(first.status).toBe('created')
    for (const variant of ['+923001110001', '923001110001', '00923001110001', '0300-111 0001']) {
      const again = await m.create({ fullName: 'Ali Khan', contactNumber: variant }, opts(tenantA))
      expect(again.status, variant).toBe('duplicate')
    }
    expect(await countLeads(tenantA)).toBe(1)
  })

  it('detects duplicates by email only', async () => {
    await m.create({ fullName: 'Sara Ahmed', email: 'sara@example.com' }, opts(tenantA))
    const r = await m.create({ fullName: 'Sara A', email: ' SARA@Example.com ' }, opts(tenantA))
    expect(r.status).toBe('duplicate')
    if (r.status === 'duplicate') expect(r.matchedOn).toBe('email')
  })

  it('reports phone and both as the match type', async () => {
    await m.create({ fullName: 'Omar', contactNumber: '03002220002', email: 'omar@example.com' }, opts(tenantA))
    const byPhone = await m.create({ fullName: 'Omar', contactNumber: '03002220002', email: 'other@example.com' }, opts(tenantA))
    const byBoth = await m.create({ fullName: 'Omar', contactNumber: '03002220002', email: 'omar@example.com' }, opts(tenantA))
    expect(byPhone.status === 'duplicate' && byPhone.matchedOn).toBe('phone')
    expect(byBoth.status === 'duplicate' && byBoth.matchedOn).toBe('both')
  })

  it('allows the same phone in a different tenant', async () => {
    const r = await m.create({ fullName: 'Ali Khan', contactNumber: '03001110001' }, opts(tenantB))
    expect(r.status).toBe('created')
  })

  it('ignores soft-deleted leads', async () => {
    const created = await m.create({ fullName: 'Deleted One', contactNumber: '03003330003' }, opts(tenantA))
    expect(created.status).toBe('created')
    if (created.status !== 'created') return
    await m.db.update(m.s.leads).set({ deletedAt: new Date() }).where(eq(m.s.leads.id, created.lead.id))
    const again = await m.create({ fullName: 'Deleted One', contactNumber: '03003330003' }, opts(tenantA))
    expect(again.status).toBe('created')
  })

  it('never matches existing rows that have a blank phone', async () => {
    await m.db.insert(m.s.leads).values({ tenantId: tenantA, fullName: 'Old Blank', contactNumber: '' })
    const r = await m.create({ fullName: 'New Person', email: 'newperson@example.com' }, opts(tenantA))
    expect(r.status).toBe('created')
    if (r.status === 'created') expect(r.lead.contactNumber).toBeNull()
  })

  it('rejects invalid input', async () => {
    const noContact = await m.create({ fullName: 'No Contact' }, opts(tenantA))
    const junkPhone = await m.create({ fullName: 'Junk Phone', contactNumber: 'phone' }, opts(tenantA))
    const shortName = await m.create({ fullName: 'A', email: 'a@example.com' }, opts(tenantA))
    expect(noContact.status).toBe('invalid')
    expect(junkPhone.status).toBe('invalid')
    expect(shortName.status).toBe('invalid')
  })

  it('creates exactly one lead when two identical submissions arrive at once', async () => {
    const input = { fullName: 'Race Test', contactNumber: '03004440004' }
    const [r1, r2] = await Promise.all([m.create(input, opts(tenantA)), m.create(input, opts(tenantA))])
    expect([r1.status, r2.status].sort()).toEqual(['created', 'duplicate'])
  })
  it('saves officeId on the created lead', async () => {
    const [office] = await m.db.insert(m.s.offices)
      .values({ tenantId: tenantA, name: 'Test Office' })
      .returning()
    const r = await m.create(
      { fullName: 'Office Lead', contactNumber: '03005550005' },
      { ...opts(tenantA), officeId: office.id },
    )
    expect(r.status).toBe('created')
    if (r.status === 'created') expect(r.lead.officeId).toBe(office.id)
  })

  it('saves trusted rawData supplied through options', async () => {
    const rawData = { form: { formId: 'trusted-form-id', answers: [] } }
    const result = await m.create(
      { fullName: 'Form Raw Data', contactNumber: '03006660006' },
      { ...opts(tenantA), rawData },
    )
    expect(result.status).toBe('created')
    if (result.status === 'created') expect(result.lead.rawData).toEqual(rawData)
  })
})