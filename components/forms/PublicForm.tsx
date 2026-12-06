'use client'

import {
  forwardRef,
  useState,
  type CSSProperties,
  type SelectHTMLAttributes,
} from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { ArrowRight, Check, ChevronDown, Loader2 } from 'lucide-react'

import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  createFormSubmissionSchema,
  FORM_PHONE_COUNTRY_CODES,
  type FormFieldDefinition,
} from '@/lib/forms/field-definition'

type FormValues = Record<string, unknown>
type Office = { id: string; name: string }

const publicFormVariables = {
  '--form-primary': '#223955',
  '--form-primary-soft': '#e8edf4',
  '--form-accent': '#b8923f',
  '--form-text': '#0f172a',
  '--form-muted': '#5c6678',
  '--form-border': '#d5dce6',
  '--form-surface': '#ffffff',
  '--form-page-background': '#f6f7fa',
} as const

const publicFormTheme = {
  colorScheme: 'light',
  ...publicFormVariables,
  backgroundColor: 'var(--form-page-background)',
  color: 'var(--form-text)',
  fontFamily: 'var(--font-form-sans), Inter, Arial, sans-serif',
} as CSSProperties

const publicInputClassName =
  'h-12 rounded-xl border border-[var(--form-border)] !bg-white text-slate-900 placeholder:text-[var(--form-muted)] focus-visible:border-[var(--form-primary)] focus-visible:ring-2 focus-visible:ring-[var(--form-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-white aria-[invalid=true]:border-rose-600 aria-[invalid=true]:focus-visible:ring-rose-600 dark:border-[var(--form-border)] dark:!bg-white dark:text-slate-900 autofill:!bg-white'
const publicTextareaClassName =
  'min-h-32 rounded-xl border border-[var(--form-border)] !bg-white text-slate-900 placeholder:text-[var(--form-muted)] focus-visible:border-[var(--form-primary)] focus-visible:ring-2 focus-visible:ring-[var(--form-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-white aria-[invalid=true]:border-rose-600 aria-[invalid=true]:focus-visible:ring-rose-600 dark:border-[var(--form-border)] dark:!bg-white dark:text-slate-900'
const publicNativeSelectClassName =
  'h-12 w-full appearance-none rounded-xl border border-[var(--form-border)] bg-white px-4 pr-11 text-sm text-slate-900 shadow-sm outline-none focus:border-[var(--form-primary)] focus:ring-2 focus:ring-[var(--form-primary)] focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-white disabled:text-slate-500 disabled:opacity-100'

type NativeSelectOption = { value: string; label: string }
type PublicNativeSelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  options: NativeSelectOption[]
  placeholder: string
}

const PublicNativeSelect = forwardRef<HTMLSelectElement, PublicNativeSelectProps>(
  function PublicNativeSelect(
    { options, placeholder, className, style, value, ...props },
    ref,
  ) {
    const selectedValue = typeof value === 'string' ? value : ''
    const isPlaceholder = selectedValue === ''
    const isInvalid = props['aria-invalid'] === true || props['aria-invalid'] === 'true'

    return (
      <div className={`relative min-w-0 ${className ?? 'w-full'}`}>
        <select
          {...props}
          ref={ref}
          value={selectedValue}
          className={[
            publicNativeSelectClassName,
            isPlaceholder ? 'text-slate-500' : 'text-slate-900',
            isInvalid ? 'border-rose-600 focus:border-rose-600 focus:ring-rose-600' : '',
          ].join(' ')}
          style={{
            ...style,
            colorScheme: 'light',
            ...(isInvalid ? { borderColor: '#be123c' } : {}),
          }}
        >
          <option value="" disabled>{placeholder}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
          aria-hidden="true"
        />
      </div>
    )
  },
)

const fieldSections = [
  {
    key: 'personal',
    eyebrow: '01 / YOUR INTRODUCTION',
    title: 'Personal details',
    description: 'How can our counselling team reach you?',
  },
  {
    key: 'academic',
    eyebrow: '02 / YOUR BACKGROUND',
    title: 'Academic background',
    description: 'A little about your education so far.',
  },
  {
    key: 'plans',
    eyebrow: '03 / WHAT COMES NEXT',
    title: 'Study plans',
    description: 'Tell us where you hope your studies will take you.',
  },
  {
    key: 'office',
    eyebrow: '04 / OFFICE & ENQUIRY',
    title: 'Office',
    description: 'Choose a team and share anything else we should know.',
  },
] as const

type FieldSectionKey = (typeof fieldSections)[number]['key']

function getFieldSection(field: FormFieldDefinition): FieldSectionKey {
  if (['fullName', 'contactNumber', 'email', 'city', 'country'].includes(field.mapsTo)) {
    return 'personal'
  }
  if (['lastQualification', 'grades', 'englishTest'].includes(field.mapsTo)) {
    return 'academic'
  }
  if (
    ['tuitionBudget', 'intakeYear', 'intakeMonth', 'destinationCountry', 'programOfInterest']
      .includes(field.mapsTo)
  ) {
    return 'plans'
  }
  return 'office'
}

function getGroupedFields(fields: FormFieldDefinition[]) {
  return fieldSections
    .map((section) => ({
      ...section,
      fields: fields.filter((field) => getFieldSection(field) === section.key),
    }))
    .filter((section) => section.fields.length > 0)
}

function getIntakeYears() {
  const currentYear = new Date().getFullYear()
  return Array.from({ length: 4 }, (_, index) => currentYear + index)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getDefaultValues(fields: FormFieldDefinition[]): FormValues {
  const currentYear = new Date().getFullYear()
  return {
    ...Object.fromEntries(fields.map((field) => [
      field.key,
      field.mapsTo === 'intakeYear' && field.type === 'number' ? currentYear : '',
    ])),
    website: '',
  }
}

function asString(value: unknown): string {
  return value == null ? '' : String(value)
}

function getFieldPlaceholder(field: FormFieldDefinition): string | undefined {
  switch (field.mapsTo) {
    case 'fullName':
      return 'Your full name'
    case 'contactNumber':
      return '3XX XXXXXXX'
    case 'email':
      return 'you@example.com'
    case 'lastQualification':
      return "e.g. Intermediate, A-levels, Bachelor's"
    case 'programOfInterest':
      return 'What would you like to study?'
    case 'destinationCountry':
      return 'Where would you like to study?'
    default:
      return undefined
  }
}

export function PublicForm({
  tenantName,
  offices,
  fields,
  slug,
  sansFontClassName,
}: {
  tenantName: string
  offices: Office[]
  fields: FormFieldDefinition[]
  slug: string
  sansFontClassName: string
}) {
  const [complete, setComplete] = useState(false)
  const [responseError, setResponseError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [phoneDialCodes, setPhoneDialCodes] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      fields
        .filter((field) => field.type === 'phone')
        .map((field) => [field.key, '+92']),
    ),
  )
  const formSchema = createFormSubmissionSchema(fields, phoneDialCodes)
  const groupedFields = getGroupedFields(fields)
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: getDefaultValues(fields),
  })

  async function onSubmit(values: FormValues) {
    setSubmitting(true)
    setResponseError('')

    try {
      const response = await fetch(`/api/forms/${encodeURIComponent(slug)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      })

      const result: unknown = await response.json().catch(() => null)
      if (response.status === 200) {
        setComplete(true)
        return
      }

      if (response.status === 429) {
        setResponseError('Too many attempts, try again later')
        return
      }

      if (response.status === 400) {
        let hasFieldErrors = false
        if (isRecord(result)) {
          const fieldErrors = isRecord(result.fieldErrors) ? result.fieldErrors : null
          if (fieldErrors) {
            for (const [field, message] of Object.entries(fieldErrors)) {
              if (typeof message === 'string' && Object.hasOwn(formSchema.shape, field)) {
                form.setError(field as keyof FormValues, { type: 'server', message })
                hasFieldErrors = true
              }
            }
          }

          if (Array.isArray(result.issues)) {
            for (const issue of result.issues) {
              if (
                isRecord(issue) &&
                Array.isArray(issue.path) &&
                typeof issue.path[0] === 'string' &&
                Object.hasOwn(formSchema.shape, issue.path[0]) &&
                typeof issue.message === 'string'
              ) {
                form.setError(issue.path[0] as keyof FormValues, {
                  type: 'server',
                  message: issue.message,
                })
                hasFieldErrors = true
              }
            }
          }
        }
        if (!hasFieldErrors) {
          setResponseError('Please check your answers and choose an available office.')
        }
        return
      }

      setResponseError('Unable to submit your application. Please try again.')
    } catch {
      setResponseError('Unable to submit your application. Please check your connection and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (complete) {
    return (
        <main style={publicFormTheme} className={`min-h-screen bg-[var(--form-page-background)] ${sansFontClassName}`}>
        <header
          className="relative overflow-hidden px-6 pb-24 pt-12 text-white sm:pb-32 sm:pt-16"
          style={{
            background:
              'radial-gradient(circle at 82% 28%, color-mix(in srgb, var(--form-accent) 19%, transparent), transparent 28%), linear-gradient(118deg, color-mix(in srgb, var(--form-primary) 82%, #000), var(--form-primary) 56%, color-mix(in srgb, var(--form-primary) 82%, white))',
          }}
        >
          <div className="relative mx-auto max-w-6xl">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-white/70">
              {tenantName}
            </p>
            <div className="mt-5 h-px w-14 bg-[var(--form-accent)]" />
          </div>
          <div className="pointer-events-none absolute -right-16 top-6 h-64 w-64 rounded-full border border-white/10 sm:right-[12%] sm:top-2 sm:h-96 sm:w-96" aria-hidden="true">
            <div className="absolute inset-8 rounded-full border border-white/10" />
          </div>
        </header>

        <section className="relative mx-auto -mt-14 max-w-5xl px-4 pb-16 sm:-mt-20 sm:px-6 sm:pb-24">
          <div className="rounded-[1.75rem] border border-[var(--form-border)] bg-[var(--form-surface)] px-6 py-12 text-center shadow-[0_24px_70px_rgba(27,44,65,0.12)] sm:px-12 sm:py-16">
            <div className="mx-auto mb-7 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--form-primary-soft)] text-[var(--form-primary)]" aria-hidden="true">
              <Check className="h-7 w-7" strokeWidth={2.25} />
            </div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--form-muted)]">
              Application received
            </p>
            <h1
              className="mt-3 text-4xl font-medium tracking-tight text-[var(--form-primary)] sm:text-5xl"
              style={{ fontFamily: 'var(--font-form-display), Georgia, serif' }}
            >
              Thank you, {tenantName}
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-[var(--form-muted)] sm:text-lg">
              A counsellor will contact you shortly. We look forward to helping you plan your next step.
            </p>
          </div>
        </section>
      </main>
    )
  }

  return (
    <main style={publicFormTheme} className={`min-h-screen bg-[var(--form-page-background)] ${sansFontClassName}`}>
      <header
        className="relative isolate overflow-hidden px-6 pb-28 pt-12 text-white sm:px-10 sm:pb-36 sm:pt-16"
        style={{
          background:
            'radial-gradient(ellipse at 82% 25%, color-mix(in srgb, var(--form-accent) 20%, transparent), transparent 30%), linear-gradient(118deg, color-mix(in srgb, var(--form-primary) 82%, #000), var(--form-primary) 56%, color-mix(in srgb, var(--form-primary) 82%, white))',
        }}
      >
        <div className="pointer-events-none absolute inset-0 -z-10 opacity-20" aria-hidden="true">
          <div className="absolute -right-20 -top-32 h-[28rem] w-[28rem] rounded-full border border-white/30 sm:right-[10%]" />
          <div className="absolute -right-4 -top-16 h-[24rem] w-[24rem] rounded-full border border-white/20 sm:right-[14%]" />
        </div>
        <div className="mx-auto max-w-6xl">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-white/70">
            {tenantName}
          </p>
          <div className="mt-5 h-px w-14 bg-[var(--form-accent)]" />
          <h1
            className="mt-7 max-w-3xl text-5xl font-medium leading-[0.98] tracking-tight text-white sm:text-6xl lg:text-7xl"
            style={{ fontFamily: 'var(--font-form-display), Georgia, serif' }}
          >
            Begin your study abroad journey
          </h1>
          <p className="mt-6 max-w-2xl text-base leading-7 text-white/80 sm:text-lg">
            Share a few details and our counselling team will help you move forward with clarity.
          </p>
        </div>
      </header>

      <section className="relative mx-auto -mt-16 max-w-6xl px-4 pb-16 sm:-mt-20 sm:px-8 sm:pb-24">
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="rounded-[1.75rem] border border-[var(--form-border)] bg-[var(--form-surface)] px-5 py-8 shadow-[0_24px_70px_rgba(27,44,65,0.12)] sm:px-10 sm:py-12 lg:px-14 lg:py-14"
            noValidate
          >
            <div className="mb-10 border-b border-[var(--form-border)] pb-8 sm:mb-12 sm:pb-10">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--form-primary)]">
                Your application
              </p>
              <h2
                className="mt-2 text-3xl font-medium tracking-tight text-[var(--form-primary)] sm:text-4xl"
                style={{ fontFamily: 'var(--font-form-display), Georgia, serif' }}
              >
                Tell us a little about yourself
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--form-muted)] sm:text-base">
                Your answers help us connect you with the right guidance for your goals.
              </p>
            </div>

            <div className="space-y-12 sm:space-y-14">
              {groupedFields.map((section) => (
                <section key={section.key} aria-labelledby={`section-${section.key}`}>
                  <div className="mb-6 flex items-end gap-4">
                    <div className="shrink-0">
                      <p className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-[var(--form-primary)]">
                        {section.eyebrow}
                      </p>
                      <h2
                        id={`section-${section.key}`}
                        className="mt-1 text-2xl font-medium tracking-tight text-[var(--form-primary)] sm:text-3xl"
                        style={{ fontFamily: 'var(--font-form-display), Georgia, serif' }}
                      >
                        {section.title}
                      </h2>
                    </div>
                    <div className="mb-2 h-px flex-1 bg-[var(--form-border)]" aria-hidden="true" />
                  </div>
                  <div className="grid grid-cols-1 gap-x-6 gap-y-6 md:grid-cols-2 lg:grid-cols-3">
                    {section.fields.map((definition) => (
                      <FormField
                        key={definition.key}
                        control={form.control}
                        name={definition.key}
                        render={({ field }) => {
                          const value = asString(field.value)
                          const isYearSelect =
                            definition.type === 'number' && definition.mapsTo === 'intakeYear'
                          const isOffice = definition.key === 'office'
                          const isPhone = definition.type === 'phone'
                          const isSelect =
                            isOffice || definition.type === 'dropdown' || isYearSelect
                          const isTextarea = definition.type === 'textarea'

                          return (
                            <FormItem
                              className={`space-y-2.5 ${isTextarea ? 'md:col-span-2 lg:col-span-3' : ''}`}
                            >
                              <FormLabel className="text-sm font-semibold text-[var(--form-text)]">
                                {definition.label}
                                {definition.required ? (
                                  <span className="ml-1 text-rose-700" aria-hidden="true">*</span>
                                ) : (
                                  <span className="ml-2 text-xs font-normal text-[var(--form-muted)]">
                                    Optional
                                  </span>
                                )}
                              </FormLabel>
                              {isPhone ? (
                                <div className="flex gap-2">
                                  <PublicNativeSelect
                                    value={phoneDialCodes[definition.key] ?? '+92'}
                                    onChange={(event) => {
                                      const dialCode = event.target.value
                                      setPhoneDialCodes((current) => ({
                                        ...current,
                                        [definition.key]: dialCode,
                                      }))
                                      form.clearErrors(definition.key)
                                    }}
                                    options={FORM_PHONE_COUNTRY_CODES.map((country) => ({
                                      value: country.dialCode,
                                      label: country.label,
                                    }))}
                                    placeholder="Code"
                                    aria-label={`${definition.label} country code`}
                                    className="w-[130px] shrink-0 md:w-[170px]"
                                  />
                                  <FormControl>
                                    <Input
                                      className={`${publicInputClassName} min-w-0`}
                                      name={field.name}
                                      ref={field.ref}
                                      onBlur={field.onBlur}
                                      onChange={field.onChange}
                                      value={value}
                                      type="tel"
                                      autoComplete="tel-national"
                                      inputMode="tel"
                                      aria-label={`${definition.label} number`}
                                      placeholder="3XX XXXXXXX"
                                      maxLength={30}
                                    />
                                  </FormControl>
                                </div>
                              ) : isSelect ? (
                                <FormControl>
                                  <PublicNativeSelect
                                  value={value}
                                  onChange={(event) =>
                                    field.onChange(
                                      isYearSelect ? Number(event.target.value) : event.target.value,
                                    )
                                  }
                                  disabled={isOffice && !offices.length}
                                  options={
                                    isOffice
                                      ? offices.map((office) => ({
                                          value: office.id,
                                          label: office.name,
                                        }))
                                      : isYearSelect
                                        ? getIntakeYears().map((year) => ({
                                            value: String(year),
                                            label: String(year),
                                          }))
                                        : (definition.options ?? []).map((option) => ({
                                            value: option,
                                            label: option,
                                          }))
                                  }
                                  placeholder={
                                    isOffice
                                      ? offices.length ? 'Choose an office' : 'No offices available'
                                      : isYearSelect
                                        ? 'Choose an intake year'
                                        : `Choose ${definition.label.toLowerCase()}`
                                  }
                                  aria-label={definition.label}
                                  />
                                </FormControl>
                              ) : (
                                <FormControl>
                                  {isTextarea ? (
                                    <Textarea
                                      className={publicTextareaClassName}
                                      name={field.name}
                                      ref={field.ref}
                                      onBlur={field.onBlur}
                                      onChange={field.onChange}
                                      value={value}
                                      maxLength={2000}
                                    />
                                  ) : (
                                    <Input
                                      className={publicInputClassName}
                                      name={field.name}
                                      ref={field.ref}
                                      onBlur={field.onBlur}
                                      onChange={(event) => {
                                        field.onChange(
                                          definition.type === 'number'
                                            ? event.target.value === ''
                                              ? ''
                                              : Number(event.target.value)
                                            : event.target.value,
                                        )
                                      }}
                                      value={value}
                                      type={
                                        definition.type === 'number' || definition.type === 'date'
                                          ? definition.type
                                          : definition.type === 'email'
                                            ? 'email'
                                            : 'text'
                                      }
                                      autoComplete={
                                        definition.mapsTo === 'fullName'
                                          ? 'name'
                                          : definition.mapsTo === 'email'
                                            ? 'email'
                                            : undefined
                                      }
                                      placeholder={getFieldPlaceholder(definition)}
                                      maxLength={definition.type === 'email' ? 254 : 500}
                                    />
                                  )}
                                </FormControl>
                              )}
                              <FormMessage className="text-sm font-medium text-rose-700" />
                            </FormItem>
                          )
                        }}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>

            <div className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
              <label htmlFor="website">Website</label>
              <input
                id="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                {...form.register('website')}
              />
            </div>

            {responseError && (
              <Alert
                variant="destructive"
                className="mt-8 border-rose-300 bg-rose-50 text-rose-900"
                role="alert"
              >
                <AlertDescription>{responseError}</AlertDescription>
              </Alert>
            )}

            {!offices.length && (
              <p className="mt-8 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
                There are no offices accepting applications right now.
              </p>
            )}

            <div className="mt-10 border-t border-[var(--form-border)] pt-7 sm:mt-12 sm:pt-8 md:flex md:flex-col md:items-end">
              <button
                type="submit"
                className="inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-xl px-8 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(34,57,85,0.18)] transition duration-200 hover:-translate-y-0.5 hover:brightness-90 hover:shadow-[0_12px_24px_rgba(34,57,85,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--form-primary)] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:hover:translate-y-0 md:w-auto md:min-w-[220px]"
                style={{ backgroundColor: 'var(--form-primary)', color: '#ffffff' }}
                disabled={submitting || !offices.length}
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                  Submitting...
                  </>
                ) : (
                  <>
                    Submit application
                    <ArrowRight className="ml-1 h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>
              <p className="mt-4 text-center text-xs leading-5 text-[var(--form-muted)] md:text-right">
                Your details are shared only with our counselling team.
              </p>
            </div>
          </form>
        </Form>
      </section>
      <footer className="px-6 pb-8 text-center text-xs text-[var(--form-muted)]">
        {tenantName} · Study abroad counselling
      </footer>
    </main>
  )
}
