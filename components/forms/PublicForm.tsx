'use client'

import { useState, type CSSProperties } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Check, Loader2 } from 'lucide-react'

import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { publicFormSchema } from '@/lib/forms/public-form-schema'

const englishTests = ['IELTS', 'PTE', 'Other', 'Not yet taken'] as const
const formSchema = publicFormSchema.extend({
  email: z.string().trim().email('Enter a valid email address').max(254).or(z.literal('')).optional(),
  website: z.string().max(500).optional(),
  contactNumber: z
    .string()
    .trim()
    .min(7, 'Enter a valid phone number')
    .max(20, 'Enter a valid phone number')
    .regex(/^[+\d\s().-]+$/, 'Enter a valid phone number')
    .refine((value) => value.replace(/\D/g, '').length >= 7, 'Enter a valid phone number'),
  intakeYear: z.number().int().min(new Date().getFullYear()).max(new Date().getFullYear() + 3),
  englishTest: z.enum(englishTests),
})

type FormValues = z.infer<typeof formSchema>

type Office = { id: string; name: string }

const publicFormTheme = {
  colorScheme: 'light',
  '--background': '0 0% 100%',
  '--foreground': '222 47% 11%',
  '--card': '0 0% 100%',
  '--card-foreground': '222 47% 11%',
  '--popover': '0 0% 100%',
  '--popover-foreground': '222 47% 11%',
  '--primary': '214 45% 23%',
  '--primary-foreground': '0 0% 100%',
  '--muted-foreground': '215 16% 40%',
  '--destructive': '0 72% 45%',
  '--destructive-foreground': '0 0% 100%',
  '--border': '214 32% 85%',
  '--input': '214 32% 85%',
  '--ring': '199 89% 48%',
  '--radius': '0.375rem',
} as CSSProperties

const publicInputClassName =
  'h-10 rounded-md border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus-visible:border-[#0DA2E7] focus-visible:ring-[#0DA2E7]'
const publicSelectTriggerClassName =
  'h-10 rounded-md border-slate-300 bg-white text-slate-900 focus:border-[#0DA2E7] focus:ring-[#0DA2E7]/30 dark:border-slate-300 dark:bg-white dark:text-slate-900'
const publicSelectContentClassName =
  'border-slate-200 bg-white text-slate-900 dark:border-slate-200 dark:bg-white dark:text-slate-900'
const publicSelectItemClassName =
  'text-slate-700 dark:text-slate-700 dark:hover:bg-slate-100 dark:focus:bg-slate-100 dark:focus:text-slate-900 dark:data-[state=checked]:bg-blue-50 dark:data-[state=checked]:text-blue-700'

function getIntakeYears() {
  const currentYear = new Date().getFullYear()
  return Array.from({ length: 4 }, (_, index) => currentYear + index)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function PublicForm({
  tenantName,
  offices,
  slug,
}: {
  tenantName: string
  offices: Office[]
  slug: string
}) {
  const [complete, setComplete] = useState(false)
  const [responseError, setResponseError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      fullName: '',
      contactNumber: '',
      email: '',
      lastQualification: '',
      intakeYear: new Date().getFullYear(),
      programOfInterest: '',
      destinationCountry: '',
      englishTest: undefined,
      officeId: '',
      website: '',
    },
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
          form.setError('officeId', {
            type: 'server',
            message: 'Please choose an available office and try again.',
          })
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
      <main style={publicFormTheme} className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
        <section className="w-full max-w-lg rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700" aria-hidden="true">
            <Check className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Thank you, your application has been received</h1>
          <p className="mt-3 text-sm text-slate-600">The {tenantName} team will be in touch.</p>
        </section>
      </main>
    )
  }

  return (
    <main style={publicFormTheme} className="min-h-screen bg-slate-50 px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-xl">
        <header className="mb-6 rounded-2xl bg-[#223955] px-5 py-6 text-white shadow-sm sm:px-7">
          <p className="text-sm font-semibold uppercase tracking-wide text-blue-200">{tenantName}</p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Application form</h1>
          <p className="mt-2 text-sm text-slate-200">Share a few details and our team will help you get started.</p>
        </header>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-7"
            noValidate
          >
            <FormField
              control={form.control}
              name="fullName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium text-slate-900">Full name*</FormLabel>
                  <FormControl>
                    <Input className={publicInputClassName} autoComplete="name" placeholder="Your full name" {...field} />
                  </FormControl>
                  <FormMessage className="text-red-700" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="contactNumber"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium text-slate-900">Contact number*</FormLabel>
                  <FormControl>
                    <Input className={publicInputClassName} type="tel" autoComplete="tel" inputMode="tel" placeholder="Your phone number" {...field} />
                  </FormControl>
                  <FormMessage className="text-red-700" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium text-slate-900">Email <span className="font-normal text-slate-500">(optional)</span></FormLabel>
                  <FormControl>
                    <Input className={publicInputClassName} type="email" autoComplete="email" placeholder="you@example.com" {...field} value={field.value ?? ''} />
                  </FormControl>
                  <FormMessage className="text-red-700" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="lastQualification"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium text-slate-900">Last qualification*</FormLabel>
                  <FormControl>
                    <Input className={publicInputClassName} placeholder="e.g. Intermediate, A-levels, Bachelor&apos;s" {...field} />
                  </FormControl>
                  <FormMessage className="text-red-700" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="intakeYear"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium text-slate-900">Intake year*</FormLabel>
                  <Select value={String(field.value ?? '')} onValueChange={(value) => field.onChange(Number(value))}>
                    <FormControl>
                      <SelectTrigger className={publicSelectTriggerClassName}><SelectValue placeholder="Choose an intake year" /></SelectTrigger>
                    </FormControl>
                    <SelectContent className={publicSelectContentClassName}>
                      {getIntakeYears().map((year) => (
                        <SelectItem className={publicSelectItemClassName} key={year} value={String(year)}>{year}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage className="text-red-700" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="programOfInterest"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium text-slate-900">Program of interest*</FormLabel>
                  <FormControl>
                    <Input className={publicInputClassName} placeholder="What would you like to study?" {...field} />
                  </FormControl>
                  <FormMessage className="text-red-700" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="destinationCountry"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium text-slate-900">Destination country*</FormLabel>
                  <FormControl>
                    <Input className={publicInputClassName} placeholder="Where would you like to study?" {...field} />
                  </FormControl>
                  <FormMessage className="text-red-700" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="englishTest"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium text-slate-900">English test*</FormLabel>
                  <Select value={field.value ?? ''} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger className={publicSelectTriggerClassName}><SelectValue placeholder="Choose an option" /></SelectTrigger>
                    </FormControl>
                    <SelectContent className={publicSelectContentClassName}>
                      {englishTests.map((test) => <SelectItem className={publicSelectItemClassName} key={test} value={test}>{test}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <FormMessage className="text-red-700" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="officeId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium text-slate-900">Office*</FormLabel>
                  <Select value={field.value ?? ''} onValueChange={field.onChange} disabled={!offices.length}>
                    <FormControl>
                      <SelectTrigger className={publicSelectTriggerClassName}><SelectValue placeholder={offices.length ? 'Choose an office' : 'No offices available'} /></SelectTrigger>
                    </FormControl>
                    <SelectContent className={publicSelectContentClassName}>
                      {offices.map((office) => <SelectItem className={publicSelectItemClassName} key={office.id} value={office.id}>{office.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <FormMessage className="text-red-700" />
                </FormItem>
              )}
            />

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
              <Alert variant="destructive" className="border-red-300 bg-red-50 text-red-800" role="alert">
                <AlertDescription>{responseError}</AlertDescription>
              </Alert>
            )}

            {!offices.length && (
              <p className="text-sm text-amber-700" role="status">There are no offices accepting applications right now.</p>
            )}

            <Button type="submit" className="mt-2 h-10 w-full bg-[#223955] text-white hover:bg-[#1a2b40]" disabled={submitting || !offices.length}>
              {submitting ? <><Loader2 className="h-4 w-4 animate-spin" /> Submitting…</> : 'Submit application'}
            </Button>
          </form>
        </Form>
      </div>
    </main>
  )
}
