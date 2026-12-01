import { z } from 'zod'

const emailSchema = z.string().email().max(320)

export function normalizeEmail(raw: string | null | undefined): string | null {
  const normalized = raw?.trim().toLowerCase() ?? ''

  if (!normalized || !emailSchema.safeParse(normalized).success) {
    return null
  }

  return normalized
}
