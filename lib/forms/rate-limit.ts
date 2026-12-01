import { createHmac } from 'node:crypto'
import { and, count, eq, gte, ne, sql } from 'drizzle-orm'

import { db } from '@/db'
import { formSubmissionLog } from '@/db/schema'

const WINDOW_MS = 10 * 60 * 1000
const MAX_SUBMISSIONS = 5
const FALLBACK_SECRET = 'public-form-ip-hash-fallback'

type FormSubmissionTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

if (!process.env.FORM_IP_HASH_SECRET) {
  console.warn(
    '[public forms] FORM_IP_HASH_SECRET is not set; using a fallback secret. Configure this environment variable.',
  )
}

export function hashFormSubmissionIp(ip: string): string {
  const secret = process.env.FORM_IP_HASH_SECRET || FALLBACK_SECRET
  return createHmac('sha256', secret).update(ip).digest('hex')
}

export async function isFormSubmissionRateLimited(
  tx: FormSubmissionTransaction,
  formId: string,
  ipHash: string,
): Promise<boolean> {
  const lockKey = `${formId}:${ipHash}`
  await tx.execute(sql`
    select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))
  `)

  const [recentSubmissions] = await tx
    .select({ total: count() })
    .from(formSubmissionLog)
    .where(
      and(
        eq(formSubmissionLog.formId, formId),
        eq(formSubmissionLog.ipHash, ipHash),
        ne(formSubmissionLog.outcome, 'honeypot'),
        gte(formSubmissionLog.createdAt, new Date(Date.now() - WINDOW_MS)),
      ),
    )

  return recentSubmissions.total >= MAX_SUBMISSIONS
}
