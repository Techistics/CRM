import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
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
let formId: string
let customFormId: string
let officeA: string, officeB: string
let slug: string, inactiveSlug: string, customSlug: string
const originalAutoAssignFlag = process.env.FORM_OFFICE_AUTOASSIGN_ENABLED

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
  'full-name': `Form Student ${n}`,
  'contact-number': `0300777${String(n).padStart(4, '0')}`,
  email: `formstudent${n}@example.com`,
  'last-qualification': 'FSc',
  'intake-year': 2027,
  'program-of-interest': 'Computer Science',
  'destination-country': 'UK',
  'english-test': 'IELTS',
  office: officeA,
  source: 'Walk-in',
  ...extra,
})

const leadsByEmail = (email: string) =>
  m.db.select().from(m.s.leads).where(eq(m.s.leads.email, email))

beforeAll(async () => {
  process.env.FORM_OFFICE_AUTOASSIGN_ENABLED = 'false'
  const [{ db }, s, route] = await Promise.all([
    import('@/db'),
    import('@/db/schema'),
    import('@/app/api/forms/[slug]/submit/route'),
  ])
  m = { db, s, POST: route.POST as never }
  const stamp = Date.now()
  slug = `t-form-${stamp}`
  inactiveSlug = `t-off-${stamp}`
  customSlug = `t-custom-${stamp}`
  const { getLegacyFormFields } = await import('@/lib/forms/field-definition')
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
  await db.insert(s.tenantMembers).values({
    tenantId: tenantA,
    userId,
    role: 'ADMIN',
  })
  const [oa] = await db.insert(s.offices).values({ tenantId: tenantA, name: 'Office A', assignedTo: userId }).returning()
  const [ob] = await db.insert(s.offices).values({ tenantId: tenantB, name: 'Office B' }).returning()
  officeA = oa.id
  officeB = ob.id
  const formRows = await db.insert(s.forms).values([
    { tenantId: tenantA, slug, name: 'Test Form' },
    { tenantId: tenantA, slug: inactiveSlug, name: 'Inactive', isActive: false },
  ]).returning()
  formId = formRows.find((row) => row.slug === slug)!.id
  const [customForm] = await db.insert(s.forms).values({
    tenantId: tenantA,
    slug: customSlug,
    name: 'Custom Form',
    fields: [
      ...getLegacyFormFields(),
      { key: 'preferred-study', label: 'Preferred study', type: 'text', required: true, mapsTo: 'custom' },
    ],
  }).returning()
  customFormId = customForm.id
})

afterAll(async () => {
  await m.db.delete(m.s.tenants).where(inArray(m.s.tenants.id, [tenantA, tenantB]))
  await m.db.delete(m.s.users).where(eq(m.s.users.id, userId))
  if (originalAutoAssignFlag === undefined) delete process.env.FORM_OFFICE_AUTOASSIGN_ENABLED
  else process.env.FORM_OFFICE_AUTOASSIGN_ENABLED = originalAutoAssignFlag
})

describe('POST /api/forms/[slug]/submit', () => {
  it('creates an unassigned lead with office and form and notifies tenant admins', async () => {
    const res = await call(slug, body(1))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    const [lead] = await leadsByEmail('formstudent1@example.com')
    expect(lead.officeId).toBe(officeA)
    expect(lead.formId).toBe(formId)
    expect(lead.assignedTo).toBeNull()
    expect(lead.source).toBe('Walk-in')
    expect(lead.tenantId).toBe(tenantA)
    const notes = await m.db.select().from(m.s.notifications)
      .where(and(
        eq(m.s.notifications.leadId, lead.id),
        eq(m.s.notifications.userId, userId),
        eq(m.s.notifications.type, 'form_lead_received'),
      ))
    expect(notes.length).toBe(1)
  })

  it('never auto-assigns an office lead when FORM_OFFICE_AUTOASSIGN_ENABLED is false', async () => {
    const res = await call(slug, body(7), '10.0.0.8')
    expect(res.status).toBe(200)
    const [lead] = await leadsByEmail('formstudent7@example.com')
    expect(lead.formId).toBe(formId)
    expect(lead.officeId).toBe(officeA)
    expect(lead.assignedTo).toBeNull()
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
    const res = await call(slug, body(4, { office: officeB }), '10.0.0.5')
    expect(res.status).toBe(400)
    expect((await leadsByEmail('formstudent4@example.com')).length).toBe(0)
  })

  it('rejects client-supplied tenantId or assignedTo', async () => {
    const r1 = await call(slug, body(5, { tenantId: tenantB }), '10.0.0.6')
    const r2 = await call(slug, body(6, { assignedTo: userId }), '10.0.0.7')
    expect(r1.status).toBe(400)
    expect(r2.status).toBe(400)
  })

  it('uses the stored source options and stores custom answers with their labels', async () => {
    const res = await call(
      customSlug,
      body(9, { source: 'Event', 'preferred-study': 'Computer Science' }),
      '10.0.0.10',
    )
    expect(res.status).toBe(200)
    const [lead] = await leadsByEmail('formstudent9@example.com')
    expect(lead.source).toBe('Event')
    expect(lead.rawData).toMatchObject({
      form: {
        formId: customFormId,
        answers: [{
          key: 'preferred-study',
          label: 'Preferred study',
          value: 'Computer Science',
        }],
      },
    })
  })

  it('rejects source values not defined by the stored form', async () => {
    const res = await call(
      customSlug,
      body(10, { source: 'Unlisted', 'preferred-study': 'Mathematics' }),
      '10.0.0.11',
    )
    expect(res.status).toBe(400)
    expect((await leadsByEmail('formstudent10@example.com')).length).toBe(0)
  })

  it('restores office assignment when only FORM_OFFICE_AUTOASSIGN_ENABLED is enabled', async () => {
    process.env.FORM_OFFICE_AUTOASSIGN_ENABLED = 'true'
    vi.resetModules()
    const route = await import('@/app/api/forms/[slug]/submit/route')
    m.POST = route.POST as never

    const res = await call(slug, body(8), '10.0.0.9')
    expect(res.status).toBe(200)
    const [lead] = await leadsByEmail('formstudent8@example.com')
    expect(lead.formId).toBe(formId)
    expect(lead.officeId).toBe(officeA)
    expect(lead.assignedTo).toBe(userId)
  })
})