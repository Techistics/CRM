import { z } from 'zod'
import { createFormSubmissionSchema, getLegacyFormFields } from '@/lib/forms/field-definition'

export const publicFormSchema = createFormSubmissionSchema(getLegacyFormFields())

export type PublicFormSubmission = z.output<typeof publicFormSchema>
