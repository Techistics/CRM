import { describe, expect, it } from 'vitest'

import {
  createFormSubmissionSchema,
  DEFAULT_SOURCE_OPTIONS,
  formFieldsSchema,
  getFormFields,
  getLegacyFormFields,
} from './field-definition'

describe('form field definitions', () => {
  it('uses the legacy fields plus required source options when fields are null', () => {
    const fields = getFormFields(null)
    const byKey = new Map(fields.map((field) => [field.key, field]))

    expect(byKey.get('full-name')).toMatchObject({ type: 'text', required: true, mapsTo: 'fullName' })
    expect(byKey.get('contact-number')).toMatchObject({ type: 'phone', required: true, mapsTo: 'contactNumber' })
    expect(byKey.get('email')).toMatchObject({ type: 'email', required: false, mapsTo: 'email' })
    expect(byKey.get('office')).toMatchObject({ type: 'dropdown', required: true })
    expect(byKey.get('source')?.options).toEqual(DEFAULT_SOURCE_OPTIONS)
    expect(byKey.has('last-qualification')).toBe(true)
    expect(byKey.has('intake-year')).toBe(true)
    expect(byKey.has('program-of-interest')).toBe(true)
    expect(byKey.has('destination-country')).toBe(true)
    expect(byKey.has('english-test')).toBe(true)
  })

  it('requires unique slugs and immutable locked fields', () => {
    const fields = getLegacyFormFields()
    expect(formFieldsSchema.safeParse([...fields, fields[0]]).success).toBe(false)
    expect(formFieldsSchema.safeParse(
      fields.map((field) => field.key === 'full-name' ? { ...field, type: 'email' } : field),
    ).success).toBe(false)
  })

  it('builds a strict schema using each form source option', () => {
    const schema = createFormSubmissionSchema(getLegacyFormFields())
    const valid = {
      'full-name': 'Example Person',
      'contact-number': '03001234567',
      email: '',
      office: '00000000-0000-4000-8000-000000000001',
      source: 'Walk-in',
      'last-qualification': 'A-levels',
      'intake-year': 2027,
      'program-of-interest': 'Computing',
      'destination-country': 'UK',
      'english-test': 'IELTS',
    }

    expect(schema.safeParse(valid).success).toBe(true)
    expect(schema.safeParse({ ...valid, source: 'Unknown' }).success).toBe(false)
    expect(schema.safeParse({ ...valid, unexpected: 'value' }).success).toBe(false)
  })
})
