import { and, eq } from 'drizzle-orm'

import { db } from '@/db'
import { formSubmissionLog, forms, notifications, offices } from '@/db/schema'
import { createLeadFromIntake } from '@/lib/leads/create-lead-from-intake'
import { hashFormSubmissionIp, isFormSubmissionRateLimited } from '@/lib/forms/rate-limit'
import { publicFormSchema } from '@/lib/forms/public-form-schema'

type FormSubmissionTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
type SubmissionOutcome = 'created' | 'duplicate' | 'invalid' | 'honeypot' | 'rate_limited'

async function logSubmission(
  tx: FormSubmissionTransaction,
  formId: string,
  ipHash: string,
  outcome: SubmissionOutcome,
) {
  await tx.insert(formSubmissionLog).values({ formId, ipHash, outcome })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await params
    const [form] = await db
      .select({ id: forms.id, tenantId: forms.tenantId })
      .from(forms)
      .where(and(eq(forms.slug, slug), eq(forms.isActive, true)))
      .limit(1)

    if (!form) return Response.json({ error: 'Form not found' }, { status: 404 })

    const forwardedFor = req.headers.get('x-forwarded-for')
    const ip =
      forwardedFor?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip')?.trim() ||
      'unknown'
    const ipHash = hashFormSubmissionIp(ip)

    let body: unknown
    try {
      body = await req.json()
    } catch {
      body = null
    }

    const honeypotFilled =
      isRecord(body) &&
      typeof body.website === 'string' &&
      body.website.trim().length > 0

    if (honeypotFilled) {
      await db.transaction(async (tx) => {
        await logSubmission(tx, form.id, ipHash, 'honeypot')
      })
      return Response.json({ ok: true }, { status: 200 })
    }

    const parsed = publicFormSchema.safeParse(body)
    const outcome = await db.transaction(async (tx) => {
      if (await isFormSubmissionRateLimited(tx, form.id, ipHash)) {
        await logSubmission(tx, form.id, ipHash, 'rate_limited')
        return 'rate_limited' as const
      }

      if (!parsed.success) {
        await logSubmission(tx, form.id, ipHash, 'invalid')
        return 'invalid' as const
      }

      const [office] = await tx
        .select({ id: offices.id, assignedTo: offices.assignedTo })
        .from(offices)
        .where(
          and(
            eq(offices.id, parsed.data.officeId),
            eq(offices.tenantId, form.tenantId),
            eq(offices.isActive, true),
          ),
        )
        .limit(1)

      if (!office) {
        await logSubmission(tx, form.id, ipHash, 'invalid')
        return 'invalid' as const
      }

      const result = await createLeadFromIntake(
        {
          fullName: parsed.data.fullName,
          contactNumber: parsed.data.contactNumber,
          email: parsed.data.email,
          lastQualification: parsed.data.lastQualification,
          intakeYear: parsed.data.intakeYear,
          programOfInterest: parsed.data.programOfInterest,
          destinationCountry: parsed.data.destinationCountry,
          englishTest: parsed.data.englishTest,
        },
        {
          tenantId: form.tenantId,
          stage: 'new_lead',
          source: `form:${slug}`,
          officeId: office.id,
          assignedTo: office.assignedTo,
          tx,
        },
      )

      if (result.status === 'invalid') {
        await logSubmission(tx, form.id, ipHash, 'invalid')
        return 'invalid' as const
      }

      if (result.status === 'duplicate') {
        await logSubmission(tx, form.id, ipHash, 'duplicate')
        return 'duplicate' as const
      }

      if (office.assignedTo) {
        await tx.insert(notifications).values({
          tenantId: form.tenantId,
          userId: office.assignedTo,
          title: 'New lead assigned',
          body: `${result.lead.fullName} has been assigned to you`,
          type: 'lead_assigned',
          leadId: result.lead.id,
        })
      }

      await logSubmission(tx, form.id, ipHash, 'created')
      return 'created' as const
    })

    if (outcome === 'rate_limited') {
      return Response.json({ error: 'Too many submissions' }, { status: 429 })
    }
    if (outcome === 'invalid') {
      return Response.json({ error: 'Please check the submitted fields.' }, { status: 400 })
    }

    return Response.json({ ok: true }, { status: 200 })
  } catch (error) {
    console.error('[public form submit] Failed to process submission:', error)
    return Response.json({ error: 'Unable to submit the form' }, { status: 500 })
  }
}
