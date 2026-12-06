import { describe, expect, it } from 'vitest'

import {
  createFormSubmissionSchema,
  getLegacyFormFields,
  normalizeFormPhone,
} from './field-definition'

describe('form phone field normalization', () => {
  it('normalizes Pakistani national and international formats to E.164', () => {
    expect(normalizeFormPhone('03001234567')).toBe('+923001234567')
    expect(normalizeFormPhone('+923001234567')).toBe('+923001234567')
  })

  it('normalizes a UK national number with its selected country code', () => {
    expect(normalizeFormPhone('02079460018', '+44')).toBe('+442079460018')
  })

  it('rejects invalid numbers and applies the selected country code in submissions', () => {
    expect(normalizeFormPhone('123')).toBeNull()

    const schema = createFormSubmissionSchema(getLegacyFormFields(), {
      'contact-number': '+44',
    })
    const submission = {
      'full-name': 'Example Person',
      'contact-number': '02079460018',
      email: '',
      office: '00000000-0000-4000-8000-000000000001',
      source: 'Walk-in',
      'last-qualification': 'A-levels',
      'intake-year': 2027,
      'program-of-interest': 'Computing',
      'destination-country': 'UK',
      'english-test': 'IELTS',
    }

    expect(schema.parse(submission)['contact-number']).toBe('+442079460018')
    expect(schema.safeParse({ ...submission, 'contact-number': '123' }).success).toBe(false)
  })
})
