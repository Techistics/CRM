import { z } from 'zod'

const optionalEmailSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().email().max(254).optional(),
)

export const publicFormSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150),
    contactNumber: z.string().trim().min(3).max(30),
    email: optionalEmailSchema,
    lastQualification: z.string().trim().min(1).max(200),
    intakeYear: z.number().int().min(2000).max(2100),
    programOfInterest: z.string().trim().min(1).max(150),
    destinationCountry: z.string().trim().min(1).max(100),
    englishTest: z.string().trim().min(1).max(100),
    officeId: z.string().uuid(),
    website: z.string().trim().max(500).optional().default(''),
  })
  .strict()

export type PublicFormSubmission = z.infer<typeof publicFormSchema>
