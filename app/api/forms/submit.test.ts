import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { eq, and, inArray } from 'drizzle-orm'

if (!process.env.DATABASE_URL?.includes('ep-icy-block-amxzga79')) {
  throw new Error('Tests must run against the Test branch only')
}

let m: {
  db: typeof import('@/db')['db']
  s: typeof import('@/db/schema')
  POST: (req: Request, ctx: { params: Promise<{ slug: string }> }) => Promise<Response>
}
let tenantA: string, tenantB: string, userId: string
let officeA: string, officeB: string
let slug: string, inactiveSlug: string

const call = (s: string, body: unknown, ip = '10.0.0.1') =>
  m.POST(
    new Request(`http://localhost/api/forms/${s}/submit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ slug: s }) },
  )

const body = (n: number, extra: object = {}) => ({
  fullName: `Form Student ${n}`,
  contactNumber: `0300777${String(n).padStart(4, '0')}`,
  email: `formstudent${n}@example.com`,
  lastQualification: 'FSc',
  intakeYear: 2027,
  programOfInterest: 'Computer Science',
  destinationCountry: 'UK',
  englishTest: 'IELTS',
  officeId: officeA,
  ...extra,
})

const leadsByEmail = (email: string) =>
  m.db.select().from(m.s.leads).where(eq(m.s.leads.email, email))

beforeAll(async () => {
  const [{ db }, s, route] = await Promise.all([
    import('@/db'),
    import('@/db/schema'),
    import('@/app/api/forms/[slug]/submit/route'),
  ])
  m = { db, s, POST: route.POST as never }
  const stamp = Date.now()
  slug = `t-form-${stamp}`
  inactiveSlug = `t-off-${stamp}`
  const [a, b] = await db.insert(s.tenants).values([
    { slug: `test-fa-${stamp}`, name: 'Form Test A' },
    { slug: `test-fb-${stamp}`, name: 'Form Test B' },
  ]).returning()
  tenantA = a.id
  tenantB = b.id
  const [u] = await db.insert(s.users).values({
    email: `formtest-${stamp}@example.com`, name: 'Form Tester',
  }).returning()
  userId = u.id
  const [oa] = await db.insert(s.offices).values({ tenantId: tenantA, name: 'Office A', assignedTo: userId }).returning()
  const [ob] = await db.insert(s.offices).values({ tenantId: tenantB, name: 'Office B' }).returning()
  officeA = oa.id
  officeB = ob.id
  await db.insert(s.forms).values([
    { tenantId: tenantA, slug, name: 'Test Form' },
    { tenantId: tenantA, slug: inactiveSlug, name: 'Inactive', isActive: false },
  ])
})

afterAll(async () => {
  await m.db.delete(m.s.tenants).where(inArray(m.s.tenants.id, [tenantA, tenantB]))
  await m.db.delete(m.s.users).where(eq(m.s.users.id, userId))
})

describe('POST /api/forms/[slug]/submit', () => {
  it('creates a lead with office, assignee, source and notification', async () => {
    const res = await call(slug, body(1))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    const [lead] = await leadsByEmail('formstudent1@example.com')
    expect(lead.officeId).toBe(officeA)
    expect(lead.assignedTo).toBe(userId)
    expect(lead.source).toBe(`form:${slug}`)
    expect(lead.tenantId).toBe(tenantA)
    const notes = await m.db.select().from(m.s.notifications)
      .where(and(eq(m.s.notifications.leadId, lead.id), eq(m.s.notifications.userId, userId)))
    expect(notes.length).toBe(1)
  })

  it('returns the same success for a duplicate and creates nothing', async () => {
    const res = await call(slug, body(1), '10.0.0.2')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect((await leadsByEmail('formstudent1@example.com')).length).toBe(1)
  })

  it('honeypot returns success and creates nothing', async () => {
    const res = await call(slug, body(2, { website: 'spam.com' }), '10.0.0.3')
    expect(res.status).toBe(200)
    expect((await leadsByEmail('formstudent2@example.com')).length).toBe(0)
  })

  it('rate limits the 6th request from one IP', async () => {
    const statuses: number[] = []
    for (let n = 11; n <= 16; n++) statuses.push((await call(slug, body(n), '9.9.9.9')).status)
    expect(statuses.slice(0, 5).every((s) => s === 200)).toBe(true)
    expect(statuses[5]).toBe(429)
  })

  it('returns 404 for an inactive form', async () => {
    expect((await call(inactiveSlug, body(3), '10.0.0.4')).status).toBe(404)
  })

  it('rejects an office from another tenant', async () => {
    const res = await call(slug, body(4, { officeId: officeB }), '10.0.0.5')
    expect(res.status).toBe(400)
    expect((await leadsByEmail('formstudent4@example.com')).length).toBe(0)
  })

  it('rejects client-supplied tenantId or assignedTo', async () => {
    const r1 = await call(slug, body(5, { tenantId: tenantB }), '10.0.0.6')
    const r2 = await call(slug, body(6, { assignedTo: userId }), '10.0.0.7')
    expect(r1.status).toBe(400)
    expect(r2.status).toBe(400)
  })
})