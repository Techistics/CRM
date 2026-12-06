import { z } from 'zod'
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js'

export const FORM_FIELD_TYPES = [
  'text',
  'textarea',
  'number',
  'email',
  'phone',
  'dropdown',
  'date',
] as const

export const FORM_FIELD_MAPPINGS = [
  'fullName',
  'contactNumber',
  'email',
  'city',
  'country',
  'lastQualification',
  'grades',
  'tuitionBudget',
  'englishTest',
  'intakeYear',
  'intakeMonth',
  'destinationCountry',
  'programOfInterest',
  'custom',
] as const

export const FORM_PHONE_COUNTRY_CODES = [
  { dialCode: '+92', label: 'Pakistan (+92)', countryCode: 'PK' },
  { dialCode: '+44', label: 'United Kingdom (+44)', countryCode: 'GB' },
  { dialCode: '+1', label: 'United States / Canada (+1)', countryCode: 'US' },
  { dialCode: '+971', label: 'United Arab Emirates (+971)', countryCode: 'AE' },
  { dialCode: '+966', label: 'Saudi Arabia (+966)', countryCode: 'SA' },
  { dialCode: '+91', label: 'India (+91)', countryCode: 'IN' },
  { dialCode: '+61', label: 'Australia (+61)', countryCode: 'AU' },
  { dialCode: '+64', label: 'New Zealand (+64)', countryCode: 'NZ' },
  { dialCode: '+880', label: 'Bangladesh (+880)', countryCode: 'BD' },
  { dialCode: '+974', label: 'Qatar (+974)', countryCode: 'QA' },
  { dialCode: '+973', label: 'Bahrain (+973)', countryCode: 'BH' },
  { dialCode: '+968', label: 'Oman (+968)', countryCode: 'OM' },
  { dialCode: '+965', label: 'Kuwait (+965)', countryCode: 'KW' },
  { dialCode: '+65', label: 'Singapore (+65)', countryCode: 'SG' },
  { dialCode: '+60', label: 'Malaysia (+60)', countryCode: 'MY' },
  { dialCode: '+86', label: 'China (+86)', countryCode: 'CN' },
  { dialCode: '+81', label: 'Japan (+81)', countryCode: 'JP' },
  { dialCode: '+49', label: 'Germany (+49)', countryCode: 'DE' },
  { dialCode: '+33', label: 'France (+33)', countryCode: 'FR' },
  { dialCode: '+27', label: 'South Africa (+27)', countryCode: 'ZA' },
  { dialCode: '+90', label: 'Turkey (+90)', countryCode: 'TR' },
] as const satisfies readonly {
  dialCode: string
  label: string
  countryCode: CountryCode
}[]

export type FormFieldType = (typeof FORM_FIELD_TYPES)[number]
export type FormFieldMapping = (typeof FORM_FIELD_MAPPINGS)[number]

export type FormFieldDefinition = {
  key: string
  label: string
  type: FormFieldType
  required: boolean
  options?: string[]
  mapsTo: FormFieldMapping
}

export function normalizeFormPhone(value: string, dialCode = '+92'): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null

  const country = FORM_PHONE_COUNTRY_CODES.find((item) => item.dialCode === dialCode)
  if (!country) return null

  const internationalValue = trimmed.startsWith('00')
    ? `+${trimmed.slice(2)}`
    : trimmed
  const isInternational = internationalValue.startsWith('+')
  const parsed = parsePhoneNumberFromString(
    internationalValue,
    isInternational ? undefined : country.countryCode,
  )

  return parsed?.isValid() ? parsed.number : null
}

export const DEFAULT_SOURCE_OPTIONS = [
  'Walk-in',
  'Event',
  'Social media',
  'Referral',
] as const

const lockedFields: FormFieldDefinition[] = [
  { key: 'full-name', label: 'Full name', type: 'text', required: true, mapsTo: 'fullName' },
  { key: 'contact-number', label: 'Contact number', type: 'phone', required: true, mapsTo: 'contactNumber' },
  { key: 'email', label: 'Email', type: 'email', required: false, mapsTo: 'email' },
  { key: 'office', label: 'Office', type: 'dropdown', required: true, mapsTo: 'custom' },
  {
    key: 'source',
    label: 'Source',
    type: 'dropdown',
    required: true,
    options: [...DEFAULT_SOURCE_OPTIONS],
    mapsTo: 'custom',
  },
]

const keySchema = z
  .string()
  .min(1)
  .max(48)
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/, 'Use a lowercase slug for the field key')
  .refine((key) => key !== 'website', 'This field key is reserved for spam protection')

const optionSchema = z.string().trim().min(1).max(80)

export const formFieldDefinitionSchema = z
  .object({
    key: keySchema,
    label: z.string().trim().min(1).max(80),
    type: z.enum(FORM_FIELD_TYPES),
    required: z.boolean(),
    options: z.array(optionSchema).min(1).max(30).optional(),
    mapsTo: z.enum(FORM_FIELD_MAPPINGS),
  })
  .strict()
  .superRefine((field, ctx) => {
    if (field.type === 'dropdown' && field.key !== 'office' && !field.options) {
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Dropdown fields require between 1 and 30 options',
      })
    }
    if (field.type !== 'dropdown' && field.options !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Only dropdown fields can have options',
      })
    }
    if (
      (field.mapsTo === 'intakeYear' || field.mapsTo === 'intakeMonth') &&
      field.type !== 'number'
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['type'],
        message: 'Intake year and month mappings require a number field',
      })
    }
    if (
      field.type === 'number' &&
      !['intakeYear', 'intakeMonth', 'tuitionBudget', 'custom'].includes(field.mapsTo)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['mapsTo'],
        message: 'Number fields must map to a numeric lead field or custom answers',
      })
    }
    if (field.options && new Set(field.options.map((option) => option.toLowerCase())).size !== field.options.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Dropdown options must be unique',
      })
    }
  })

const lockedByKey = new Map(lockedFields.map((field) => [field.key, field]))

export const formFieldsSchema = z
  .array(formFieldDefinitionSchema)
  .min(lockedFields.length)
  .max(30)
  .superRefine((fields, ctx) => {
    const seenKeys = new Set<string>()
    for (const [index, field] of fields.entries()) {
      if (seenKeys.has(field.key)) {
        ctx.addIssue({
          code: 'custom',
          path: [index, 'key'],
          message: 'Field keys must be unique within a form',
        })
      }
      seenKeys.add(field.key)

      const locked = lockedByKey.get(field.key)
      if (!locked) continue
      const immutablePropertiesMatch =
        field.label === locked.label &&
        field.type === locked.type &&
        field.required === locked.required &&
        field.mapsTo === locked.mapsTo
      if (!immutablePropertiesMatch) {
        ctx.addIssue({
          code: 'custom',
          path: [index],
          message: 'Locked fields cannot be removed or changed',
        })
      }
      if (field.key === 'office' && field.options !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [index, 'options'],
          message: 'Office choices are loaded from active tenant offices',
        })
      }
    }

    for (const locked of lockedFields) {
      if (!seenKeys.has(locked.key)) {
        ctx.addIssue({
          code: 'custom',
          message: `The locked ${locked.label.toLowerCase()} field is required`,
        })
      }
    }
  })

const legacyAdditionalFields: FormFieldDefinition[] = [
  { key: 'last-qualification', label: 'Last qualification', type: 'text', required: true, mapsTo: 'lastQualification' },
  { key: 'intake-year', label: 'Intake year', type: 'number', required: true, mapsTo: 'intakeYear' },
  { key: 'program-of-interest', label: 'Program of interest', type: 'text', required: true, mapsTo: 'programOfInterest' },
  { key: 'destination-country', label: 'Destination country', type: 'text', required: true, mapsTo: 'destinationCountry' },
  {
    key: 'english-test',
    label: 'English test',
    type: 'dropdown',
    required: true,
    options: ['IELTS', 'PTE', 'Other', 'Not yet taken'],
    mapsTo: 'englishTest',
  },
]

const legacyFormFields = [...lockedFields, ...legacyAdditionalFields]

export function getLegacyFormFields(): FormFieldDefinition[] {
  return legacyFormFields.map((field) => ({
    ...field,
    ...(field.options ? { options: [...field.options] } : {}),
  }))
}

export function getFormFields(storedFields: unknown): FormFieldDefinition[] {
  if (storedFields == null) return getLegacyFormFields()
  return formFieldsSchema.parse(storedFields)
}

function isBlank(value: unknown): boolean {
  return typeof value === 'string' && value.trim() === ''
}

function getTextMaxLength(field: FormFieldDefinition): number {
  switch (field.mapsTo) {
    case 'fullName':
      return 150
    case 'contactNumber':
      return 30
    case 'email':
      return 254
    case 'lastQualification':
      return 200
    case 'programOfInterest':
      return 150
    case 'destinationCountry':
      return 100
    case 'englishTest':
      return 100
    case 'city':
    case 'country':
      return 120
    default:
      return 500
  }
}

function makeFieldValueSchema(
  field: FormFieldDefinition,
  phoneDialCode: string,
): z.ZodType {
  if (field.key === 'office') return z.string().uuid()

  let valueSchema: z.ZodType
  switch (field.type) {
    case 'text': {
      const textSchema = z.string().trim().max(getTextMaxLength(field))
      valueSchema = field.required
        ? textSchema.min(field.key === 'full-name' ? 2 : 1)
        : textSchema
      break
    }
    case 'textarea': {
      const textAreaSchema = z.string().trim().max(2000)
      valueSchema = field.required ? textAreaSchema.min(1) : textAreaSchema
      break
    }
    case 'number':
      valueSchema = z.number().finite().min(-1_000_000_000_000).max(1_000_000_000_000)
      if (field.mapsTo === 'intakeYear') valueSchema = z.number().int().min(2000).max(2100)
      if (field.mapsTo === 'intakeMonth') valueSchema = z.number().int().min(1).max(12)
      break
    case 'email':
      valueSchema = z.string().trim().email().max(254)
      break
    case 'phone':
      valueSchema = z.string().trim().transform((value, ctx) => {
        const normalized = normalizeFormPhone(value, phoneDialCode)
        if (!normalized) {
          ctx.addIssue({ code: 'custom', message: 'Enter a valid phone number' })
          return z.NEVER
        }
        return normalized
      })
      break
    case 'dropdown':
      valueSchema = z.string().refine(
        (value) => field.options?.includes(value) ?? false,
        'Choose an available option',
      )
      break
    case 'date':
      valueSchema = z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .refine((value) => {
          const [year, month, day] = value.split('-').map(Number)
          const date = new Date(Date.UTC(year, month - 1, day))
          return (
            date.getUTCFullYear() === year &&
            date.getUTCMonth() === month - 1 &&
            date.getUTCDate() === day
          )
        })
      break
  }

  if (field.required) return valueSchema

  return z.preprocess(
    (value) => (isBlank(value) ? undefined : value),
    valueSchema.optional(),
  )
}

export function createFormSubmissionSchema(
  fields: readonly FormFieldDefinition[],
  phoneDialCodes: Readonly<Record<string, string>> = {},
) {
  const shape: Record<string, z.ZodType> = {
    website: z.string().trim().max(500).optional().default(''),
  }
  for (const field of fields) {
    shape[field.key] = makeFieldValueSchema(
      field,
      phoneDialCodes[field.key] ?? '+92',
    )
  }
  return z.object(shape).strict()
}
