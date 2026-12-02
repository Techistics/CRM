import { and, eq, isNull } from 'drizzle-orm'

import { db } from '@/db'
import { formSubmissionLog, forms, notifications, offices, tenantMembers } from '@/db/schema'
import {
  createLeadFromIntake,
  type CreateLeadFromIntakeInput,
} from '@/lib/leads/create-lead-from-intake'
import { hashFormSubmissionIp, isFormSubmissionRateLimited } from '@/lib/forms/rate-limit'
import { FORM_OFFICE_AUTOASSIGN_ENABLED } from '@/lib/forms/config'
import {
  createFormSubmissionSchema,
  getFormFields,
} from '@/lib/forms/field-definition'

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
      .select({
        id: forms.id,
        tenantId: forms.tenantId,
        assignmentMode: forms.assignmentMode,
        fields: forms.fields,
      })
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

    const fields = getFormFields(form.fields)
    const parsed = createFormSubmissionSchema(fields).safeParse(body)
    const outcome = await db.transaction(async (tx) => {
      if (await isFormSubmissionRateLimited(tx, form.id, ipHash)) {
        await logSubmission(tx, form.id, ipHash, 'rate_limited')
        return 'rate_limited' as const
      }

      if (!parsed.success) {
        await logSubmission(tx, form.id, ipHash, 'invalid')
        return 'invalid' as const
      }

      const officeAnswer = parsed.data.office
      const sourceAnswer = parsed.data.source
      if (typeof officeAnswer !== 'string' || typeof sourceAnswer !== 'string') {
        await logSubmission(tx, form.id, ipHash, 'invalid')
        return 'invalid' as const
      }
      const [office] = await tx
        .select({ id: offices.id, assignedTo: offices.assignedTo })
        .from(offices)
        .where(
          and(
            eq(offices.id, officeAnswer),
            eq(offices.tenantId, form.tenantId),
            eq(offices.isActive, true),
          ),
        )
        .limit(1)

      if (!office) {
        await logSubmission(tx, form.id, ipHash, 'invalid')
        return 'invalid' as const
      }

      const leadInput: CreateLeadFromIntakeInput = {}
      const customAnswers: { key: string; label: string; value: string | number }[] = []
      for (const field of fields) {
        if (field.key === 'office' || field.key === 'source') continue
        const answer = parsed.data[field.key]
        if (answer === undefined || answer === null || answer === '') continue

        if (field.mapsTo === 'custom') {
          if (typeof answer === 'string' || typeof answer === 'number') {
            customAnswers.push({ key: field.key, label: field.label, value: answer })
          }
          continue
        }

        switch (field.mapsTo) {
          case 'fullName':
            if (typeof answer === 'string') leadInput.fullName = answer
            break
          case 'contactNumber':
            if (typeof answer === 'string') leadInput.contactNumber = answer
            break
          case 'email':
            if (typeof answer === 'string') leadInput.email = answer
            break
          case 'city':
            if (typeof answer === 'string') leadInput.city = answer
            break
          case 'country':
            if (typeof answer === 'string') leadInput.country = answer
            break
          case 'lastQualification':
            if (typeof answer === 'string') leadInput.lastQualification = answer
            break
          case 'grades':
            if (typeof answer === 'string') leadInput.grades = answer
            break
          case 'tuitionBudget':
            if (typeof answer === 'string' || typeof answer === 'number') {
              leadInput.tuitionBudget = String(answer)
            }
            break
          case 'englishTest':
            if (typeof answer === 'string') leadInput.englishTest = answer
            break
          case 'intakeYear':
            if (typeof answer === 'number') leadInput.intakeYear = answer
            break
          case 'intakeMonth':
            if (typeof answer === 'number') leadInput.intakeMonth = answer
            break
          case 'destinationCountry':
            if (typeof answer === 'string') leadInput.destinationCountry = answer
            break
          case 'programOfInterest':
            if (typeof answer === 'string') leadInput.programOfInterest = answer
            break
        }
      }

      const result = await createLeadFromIntake(
        leadInput,
        {
          tenantId: form.tenantId,
          stage: 'new_lead',
          source: sourceAnswer,
          officeId: office.id,
          formId: form.id,
          rawData: {
            form: {
              formId: form.id,
              answers: customAnswers,
            },
          },
          assignedTo:
            FORM_OFFICE_AUTOASSIGN_ENABLED && form.assignmentMode === 'office'
              ? office.assignedTo
              : null,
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

      const autoAssignee =
        FORM_OFFICE_AUTOASSIGN_ENABLED && form.assignmentMode === 'office'
          ? office.assignedTo
          : null
      if (autoAssignee) {
        await tx.insert(notifications).values({
          tenantId: form.tenantId,
          userId: autoAssignee,
          title: 'New lead assigned',
          body: `${result.lead.fullName} has been assigned to you`,
          type: 'lead_assigned',
          leadId: result.lead.id,
        })
      } else {
        const admins = await tx
          .select({ userId: tenantMembers.userId })
          .from(tenantMembers)
          .where(and(
            eq(tenantMembers.tenantId, form.tenantId),
            eq(tenantMembers.role, 'ADMIN'),
            isNull(tenantMembers.deletedAt),
          ))
        if (admins.length > 0) {
          await tx.insert(notifications).values(admins.map(({ userId }) => ({
            tenantId: form.tenantId,
            userId,
            title: 'New QR lead received',
            body: `${result.lead.fullName} submitted a form`,
            type: 'form_lead_received' as const,
            leadId: result.lead.id,
          })))
        }
      }

      await logSubmission(tx, form.id, ipHash, 'created')
      return 'created' as const
    })

    if (outcome === 'rate_limited') {
      return Response.json({ error: 'Too many submissions' }, { status: 429 })
    }
    if (outcome === 'invalid') {
      return Response.json(
        {
          error: 'Please check the submitted fields.',
          issues: parsed.success
            ? [{ path: ['office'], message: 'Please choose an available office.' }]
            : parsed.error.issues,
        },
        { status: 400 },
      )
    }

    return Response.json({ ok: true }, { status: 200 })
  } catch (error) {
    console.error('[public form submit] Failed to process submission:', error)
    return Response.json({ error: 'Unable to submit the form' }, { status: 500 })
  }
}
