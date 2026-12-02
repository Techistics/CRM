'use client'

import { useEffect, useState } from 'react'
import { ChevronDown, ChevronUp, Copy, Download, Loader2, Pencil, Plus, QrCode, Trash2 } from 'lucide-react'
import Image from 'next/image'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  FORM_FIELD_MAPPINGS,
  FORM_FIELD_TYPES,
  formFieldsSchema,
  getFormFields,
  getLegacyFormFields,
  type FormFieldDefinition,
  type FormFieldMapping,
} from '@/lib/forms/field-definition'

type FormRow = {
  id: string
  name: string
  slug: string
  isActive: boolean
  assignmentMode: 'inbox' | 'office'
  fields: FormFieldDefinition[] | null
}

type OfficeRow = {
  id: string
  name: string
  assignedTo: string | null
  assignedName: string | null
  isActive: boolean
  sortOrder: number
}

type Member = {
  id: string
  name: string
  email: string
  role: 'ADMIN' | 'PRO'
}

type FormValues = {
  name: string
  slug: string
  isActive: boolean
  assignmentMode: 'inbox' | 'office'
  fields: FormFieldDefinition[]
}

type OfficeValues = {
  name: string
  assignedTo: string | null
  isActive: boolean
  sortOrder: number
}

const LOCKED_FIELD_KEYS = new Set(['full-name', 'contact-number', 'email', 'office', 'source'])

const FIELD_MAPPING_LABELS: Record<FormFieldMapping, string> = {
  fullName: 'Full name',
  contactNumber: 'Contact number',
  email: 'Email',
  city: 'City',
  country: 'Country',
  lastQualification: 'Last qualification',
  grades: 'Grades',
  tuitionBudget: 'Tuition budget',
  englishTest: 'English test',
  intakeYear: 'Intake year',
  intakeMonth: 'Intake month',
  destinationCountry: 'Destination country',
  programOfInterest: 'Program of interest',
  custom: 'Custom answer',
}

function slugify(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

async function patchJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = await response.json()
  if (!response.ok) throw new Error(json?.error ?? 'Update failed')
  return json.data as T
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = await response.json()
  if (!response.ok) throw new Error(json?.error ?? 'Create failed')
  return json.data as T
}

export default function FormsManagementClient({
  initialForms,
  initialOffices,
  members,
  officeAutoAssignEnabled,
}: {
  initialForms: FormRow[]
  initialOffices: OfficeRow[]
  members: Member[]
  officeAutoAssignEnabled: boolean
}) {
  const [formRows, setFormRows] = useState(initialForms)
  const [officeRows, setOfficeRows] = useState(initialOffices)
  const [formDialogOpen, setFormDialogOpen] = useState(false)
  const [officeDialogOpen, setOfficeDialogOpen] = useState(false)
  const [qrForm, setQrForm] = useState<FormRow | null>(null)
  const [editingForm, setEditingForm] = useState<FormRow | null>(null)
  const [editingOffice, setEditingOffice] = useState<OfficeRow | null>(null)
  const [formValues, setFormValues] = useState<FormValues>({
    name: '',
    slug: '',
    isActive: true,
    assignmentMode: 'office',
    fields: getLegacyFormFields(),
  })
  const [officeValues, setOfficeValues] = useState<OfficeValues>({
    name: '',
    assignedTo: null,
    isActive: true,
    sortOrder: 0,
  })
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false)
  const [slugAvailability, setSlugAvailability] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle')
  const [saving, setSaving] = useState(false)
  const [busyOfficeId, setBusyOfficeId] = useState<string | null>(null)

  useEffect(() => {
    if (!formDialogOpen || editingForm || !formValues.slug) {
      setSlugAvailability('idle')
      return
    }

    let active = true
    setSlugAvailability('checking')
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/admin/forms?slug=${encodeURIComponent(formValues.slug)}`)
        const json = await response.json()
        if (!response.ok) throw new Error(json?.error ?? 'Could not check slug')
        if (active) setSlugAvailability(json.data.available ? 'available' : 'taken')
      } catch (error) {
        if (active) {
          setSlugAvailability('idle')
          toast.error(error instanceof Error ? error.message : 'Could not check slug')
        }
      }
    }, 250)

    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [editingForm, formDialogOpen, formValues.slug])

  function openCreateForm() {
    setEditingForm(null)
    setSlugManuallyEdited(false)
    setFormValues({
      name: '',
      slug: '',
      isActive: true,
      assignmentMode: 'office',
      fields: getLegacyFormFields(),
    })
    setFormDialogOpen(true)
  }

  function openEditForm(form: FormRow) {
    setEditingForm(form)
    setSlugManuallyEdited(true)
    setFormValues({
      name: form.name,
      slug: form.slug,
      isActive: form.isActive,
      assignmentMode: form.assignmentMode,
      fields: getFormFields(form.fields),
    })
    setFormDialogOpen(true)
  }

  function updateFormField(index: number, patch: Partial<FormFieldDefinition>) {
    setFormValues((values) => {
      const current = values.fields[index]
      if (!current) return values
      if (
        LOCKED_FIELD_KEYS.has(current.key) &&
        (current.key !== 'source' || Object.keys(patch).some((key) => key !== 'options'))
      ) return values

      const field = { ...current, ...patch }
      if (patch.type) {
        if (patch.type === 'dropdown') field.options = current.options?.length ? current.options : ['Option 1']
        else field.options = undefined
        if (patch.type !== 'number' && (field.mapsTo === 'intakeYear' || field.mapsTo === 'intakeMonth')) {
          field.mapsTo = 'custom'
        }
        if (patch.type === 'number' && !['intakeYear', 'intakeMonth', 'tuitionBudget', 'custom'].includes(field.mapsTo)) {
          field.mapsTo = 'custom'
        }
      }
      if (patch.mapsTo === 'intakeYear' || patch.mapsTo === 'intakeMonth') {
        field.type = 'number'
        field.options = undefined
      } else if (
        patch.mapsTo &&
        field.type === 'number' &&
        !['tuitionBudget', 'custom'].includes(patch.mapsTo)
      ) {
        field.type = 'text'
      }

      return {
        ...values,
        fields: values.fields.map((existing, fieldIndex) => fieldIndex === index ? field : existing),
      }
    })
  }

  function addFormField() {
    setFormValues((values) => {
      let suffix = values.fields.length + 1
      while (values.fields.some((field) => field.key === `custom-${suffix}`)) suffix++
      return {
        ...values,
        fields: [
          ...values.fields,
          {
            key: `custom-${suffix}`,
            label: 'New field',
            type: 'text',
            required: false,
            mapsTo: 'custom',
          },
        ],
      }
    })
  }

  function removeFormField(index: number) {
    setFormValues((values) => ({
      ...values,
      fields: values.fields.filter((_, fieldIndex) => fieldIndex !== index),
    }))
  }

  function moveFormField(index: number, direction: -1 | 1) {
    setFormValues((values) => {
      const target = index + direction
      if (target < 0 || target >= values.fields.length) return values
      const fields = [...values.fields]
      ;[fields[index], fields[target]] = [fields[target], fields[index]]
      return { ...values, fields }
    })
  }

  async function saveForm() {
    const parsedFields = formFieldsSchema.safeParse(formValues.fields)
    if (!parsedFields.success) {
      toast.error(parsedFields.error.issues[0]?.message ?? 'Please check the form fields')
      return
    }

    setSaving(true)
    try {
      if (editingForm) {
        const result = await patchJson<{ form: FormRow }>(`/api/admin/forms/${editingForm.id}`, {
          name: formValues.name,
          isActive: formValues.isActive,
          assignmentMode: formValues.assignmentMode,
          fields: parsedFields.data,
        })
        setFormRows((rows) => rows.map((row) => row.id === editingForm.id ? result.form : row))
        toast.success('Form updated')
      } else {
        const result = await postJson<{ form: FormRow }>('/api/admin/forms', {
          name: formValues.name,
          slug: formValues.slug,
          assignmentMode: formValues.assignmentMode,
          fields: parsedFields.data,
        })
        setFormRows((rows) => [...rows, result.form])
        toast.success('Form created')
      }
      setFormDialogOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save form')
    } finally {
      setSaving(false)
    }
  }

  async function updateForm(form: FormRow, isActive: boolean) {
    try {
      const result = await patchJson<{ form: FormRow }>(`/api/admin/forms/${form.id}`, { isActive })
      setFormRows((rows) => rows.map((row) => row.id === form.id ? result.form : row))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update form')
    }
  }

  async function copyLink(form: FormRow) {
    const url = `${window.location.origin}/f/${encodeURIComponent(form.slug)}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Form link copied')
    } catch {
      toast.error('Could not copy the form link')
    }
  }

  function openCreateOffice() {
    setEditingOffice(null)
    setOfficeValues({
      name: '',
      assignedTo: null,
      isActive: true,
      sortOrder: officeRows.length,
    })
    setOfficeDialogOpen(true)
  }

  function openEditOffice(office: OfficeRow) {
    setEditingOffice(office)
    setOfficeValues({
      name: office.name,
      assignedTo: office.assignedTo,
      isActive: office.isActive,
      sortOrder: office.sortOrder,
    })
    setOfficeDialogOpen(true)
  }

  async function saveOffice() {
    setSaving(true)
    try {
      if (editingOffice) {
        const result = await patchJson<{ office: OfficeRow }>(`/api/admin/offices/${editingOffice.id}`, officeValues)
        setOfficeRows((rows) => rows.map((row) => row.id === editingOffice.id ? result.office : row))
        toast.success('Office updated')
      } else {
        const result = await postJson<{ office: OfficeRow }>('/api/admin/offices', officeValues)
        setOfficeRows((rows) => [...rows, result.office].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)))
        toast.success('Office created')
      }
      setOfficeDialogOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save office')
    } finally {
      setSaving(false)
    }
  }

  async function updateOffice(office: OfficeRow, patch: Partial<OfficeValues>) {
    setBusyOfficeId(office.id)
    try {
      const result = await patchJson<{ office: OfficeRow }>(`/api/admin/offices/${office.id}`, patch)
      setOfficeRows((rows) => rows
        .map((row) => row.id === office.id ? result.office : row)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update office')
    } finally {
      setBusyOfficeId(null)
    }
  }

  const slugIsValid = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(formValues.slug)

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-[#223955]">
            <QrCode className="h-6 w-6" />
            Forms
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">Manage public lead forms and their office assignments.</p>
        </div>
        <Button onClick={openCreateForm}><Plus /> Create form</Button>
      </header>

      <section className="rounded-xl border bg-card">
        <div className="border-b px-5 py-4">
          <h2 className="font-semibold">Lead forms</h2>
        </div>
        {formRows.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">No forms yet. Create your first form.</p>
        ) : (
          <div className="divide-y">
            {formRows.map((form) => (
              <div key={form.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <div className="min-w-[180px] flex-1">
                  <p className="font-medium">{form.name}</p>
                  <p className="text-sm text-muted-foreground">/{form.slug}</p>
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(event) => void updateForm(form, event.target.checked)}
                    aria-label={`${form.isActive ? 'Deactivate' : 'Activate'} ${form.name}`}
                  />
                  {form.isActive ? 'Active' : 'Inactive'}
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => void copyLink(form)}>
                    <Copy /> Copy link
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setQrForm(form)}>
                    <QrCode /> QR
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => openEditForm(form)} aria-label={`Edit ${form.name}`}>
                    <Pencil />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <h2 className="font-semibold">Offices</h2>
            <p className="text-sm text-muted-foreground">Each office can assign incoming form leads to an active member.</p>
          </div>
          <Button variant="outline" onClick={openCreateOffice}><Plus /> Create office</Button>
        </div>
        {officeRows.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">No offices yet. Create an office to receive form submissions.</p>
        ) : (
          <div className="divide-y">
            {officeRows.map((office) => (
              <div key={office.id} className="grid gap-4 px-5 py-4 lg:grid-cols-[minmax(150px,1fr)_minmax(220px,1.3fr)_auto_110px_auto] lg:items-center">
                <div>
                  <p className="font-medium">{office.name}</p>
                  {!office.assignedTo && (
                    <p className="mt-1 text-xs text-amber-700">No assignee, leads will be unassigned</p>
                  )}
                </div>
                <Select
                  value={office.assignedTo ?? 'unassigned'}
                  onValueChange={(value) => void updateOffice(office, { assignedTo: value === 'unassigned' ? null : value })}
                  disabled={busyOfficeId === office.id}
                >
                  <SelectTrigger aria-label={`Assignee for ${office.name}`}>
                    <SelectValue placeholder="Select assignee" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unassigned">No assignee</SelectItem>
                    {members.map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        {member.name} ({member.role})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={office.isActive}
                    onChange={(event) => void updateOffice(office, { isActive: event.target.checked })}
                    aria-label={`${office.isActive ? 'Deactivate' : 'Activate'} ${office.name}`}
                  />
                  {office.isActive ? 'Active' : 'Inactive'}
                </label>
                <label className="flex items-center gap-2 text-sm">
                  Sort
                  <Input
                    type="number"
                    defaultValue={office.sortOrder}
                    aria-label={`Sort order for ${office.name}`}
                    onBlur={(event) => {
                      const sortOrder = Number(event.currentTarget.value)
                      if (Number.isInteger(sortOrder) && sortOrder !== office.sortOrder) {
                        void updateOffice(office, { sortOrder })
                      }
                    }}
                    className="w-20"
                  />
                </label>
                <Button variant="outline" size="sm" onClick={() => openEditOffice(office)}>
                  <Pencil /> Edit
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      <Dialog open={formDialogOpen} onOpenChange={setFormDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editingForm ? 'Edit form' : 'Create form'}</DialogTitle>
            <DialogDescription>Set the public form name and URL slug.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <label className="block space-y-1.5 text-sm font-medium">
              Name
              <Input
                value={formValues.name}
                onChange={(event) => setFormValues((values) => ({
                  ...values,
                  name: event.target.value,
                  slug: slugManuallyEdited ? values.slug : slugify(event.target.value),
                }))}
                maxLength={100}
              />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              Slug
              <Input
                value={formValues.slug}
                disabled={Boolean(editingForm)}
                onChange={(event) => {
                  setSlugManuallyEdited(true)
                  setFormValues((values) => ({ ...values, slug: slugify(event.target.value) }))
                }}
                maxLength={80}
              />
              {!editingForm && formValues.slug && (
                <span className="block text-xs text-muted-foreground" aria-live="polite">
                  {slugAvailability === 'checking' ? 'Checking availability…' :
                    slugAvailability === 'taken' ? 'This slug is already in use.' :
                      slugAvailability === 'available' ? 'Slug is available.' :
                        slugIsValid ? 'Checking slug availability…' : 'Use lowercase letters, numbers, and hyphens.'}
                </span>
              )}
            </label>
            {editingForm && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={formValues.isActive}
                  onChange={(event) => setFormValues((values) => ({ ...values, isActive: event.target.checked }))}
                />
                Active
              </label>
            )}
            <label className="block space-y-1.5 text-sm font-medium">
              Lead assignment
              <Select
                value={formValues.assignmentMode}
                onValueChange={(value) => {
                  if (value === 'inbox' || value === 'office') {
                    setFormValues((values) => ({ ...values, assignmentMode: value }))
                  }
                }}
                disabled={!officeAutoAssignEnabled}
              >
                <SelectTrigger aria-label="Lead assignment mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="inbox">QR Leads inbox</SelectItem>
                  <SelectItem value="office">Office auto-assign</SelectItem>
                </SelectContent>
              </Select>
              {!officeAutoAssignEnabled && (
                <span className="block text-xs font-normal text-muted-foreground">
                  Office auto-assign is paused
                </span>
              )}
            </label>
            <section className="space-y-3 border-t pt-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold">Form fields</h3>
                  <p className="text-xs text-muted-foreground">Locked name, contact, email, office, and source fields are always included.</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addFormField}
                  disabled={saving || formValues.fields.length >= 30}
                >
                  <Plus /> Add field
                </Button>
              </div>
              <div className="max-h-[42vh] space-y-3 overflow-y-auto pr-1">
                {formValues.fields.map((field, index) => {
                  const locked = LOCKED_FIELD_KEYS.has(field.key)
                  const isSource = field.key === 'source'
                  return (
                    <div key={index} className="space-y-3 rounded-lg border p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium">
                            {field.label}
                            {locked && <span className="ml-2 text-xs font-normal text-muted-foreground">Locked</span>}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {field.key} · {field.type} · {FIELD_MAPPING_LABELS[field.mapsTo]}
                          </p>
                        </div>
                        {!locked && (
                          <div className="flex shrink-0 gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => moveFormField(index, -1)}
                              disabled={index === 0 || saving}
                              aria-label={`Move ${field.label} up`}
                            >
                              <ChevronUp />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => moveFormField(index, 1)}
                              disabled={index === formValues.fields.length - 1 || saving}
                              aria-label={`Move ${field.label} down`}
                            >
                              <ChevronDown />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => removeFormField(index)}
                              disabled={saving}
                              aria-label={`Remove ${field.label}`}
                            >
                              <Trash2 />
                            </Button>
                          </div>
                        )}
                      </div>
                      {locked ? (
                        isSource ? (
                          <label className="block space-y-1.5 text-sm font-medium">
                            Source options (one per line)
                            <Textarea
                              value={(field.options ?? []).join('\n')}
                              onChange={(event) => updateFormField(index, { options: event.target.value.split('\n') })}
                              maxLength={2430}
                              rows={4}
                              disabled={saving}
                            />
                          </label>
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            {field.key === 'office'
                              ? 'Office choices are loaded from active tenant offices.'
                              : `${field.label} is required and cannot be changed.`}
                          </p>
                        )
                      ) : (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="space-y-1 text-xs font-medium">
                            Field key
                            <Input
                              value={field.key}
                              onChange={(event) => updateFormField(index, { key: event.target.value })}
                              maxLength={48}
                              disabled={saving}
                            />
                          </label>
                          <label className="space-y-1 text-xs font-medium">
                            Label
                            <Input
                              value={field.label}
                              onChange={(event) => updateFormField(index, { label: event.target.value })}
                              maxLength={80}
                              disabled={saving}
                            />
                          </label>
                          <label className="space-y-1 text-xs font-medium">
                            Type
                            <Select
                              value={field.type}
                              onValueChange={(value) => {
                                const type = FORM_FIELD_TYPES.find((fieldType) => fieldType === value)
                                if (type) updateFormField(index, { type })
                              }}
                              disabled={saving}
                            >
                              <SelectTrigger aria-label={`Type for ${field.label}`}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {FORM_FIELD_TYPES.map((type) => (
                                  <SelectItem key={type} value={type}>{type}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </label>
                          <label className="space-y-1 text-xs font-medium">
                            Maps to
                            <Select
                              value={field.mapsTo}
                              onValueChange={(value) => {
                                const mapping = FORM_FIELD_MAPPINGS.find((item) => item === value)
                                if (mapping) updateFormField(index, { mapsTo: mapping })
                              }}
                              disabled={saving}
                            >
                              <SelectTrigger aria-label={`Mapping for ${field.label}`}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {FORM_FIELD_MAPPINGS.map((mapping) => (
                                  <SelectItem key={mapping} value={mapping}>
                                    {FIELD_MAPPING_LABELS[mapping]}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </label>
                          <label className="flex items-center gap-2 text-sm sm:col-span-2">
                            <input
                              type="checkbox"
                              checked={field.required}
                              onChange={(event) => updateFormField(index, { required: event.target.checked })}
                              disabled={saving}
                            />
                            Required
                          </label>
                          {field.type === 'dropdown' && (
                            <label className="space-y-1 text-xs font-medium sm:col-span-2">
                              Options (one per line)
                              <Textarea
                                value={(field.options ?? []).join('\n')}
                                onChange={(event) => updateFormField(index, { options: event.target.value.split('\n') })}
                                maxLength={2430}
                                rows={4}
                                disabled={saving}
                              />
                            </label>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button
              onClick={() => void saveForm()}
              disabled={saving || !formValues.name.trim() || (!editingForm && (!slugIsValid || slugAvailability !== 'available'))}
            >
              {saving && <Loader2 className="animate-spin" />}
              {editingForm ? 'Save changes' : 'Create form'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={officeDialogOpen} onOpenChange={setOfficeDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingOffice ? 'Edit office' : 'Create office'}</DialogTitle>
            <DialogDescription>Assign new leads from this office to an active tenant member.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <label className="block space-y-1.5 text-sm font-medium">
              Name
              <Input
                value={officeValues.name}
                onChange={(event) => setOfficeValues((values) => ({ ...values, name: event.target.value }))}
                maxLength={100}
              />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              Assigned user
              <Select
                value={officeValues.assignedTo ?? 'unassigned'}
                onValueChange={(value) => setOfficeValues((values) => ({
                  ...values,
                  assignedTo: value === 'unassigned' ? null : value,
                }))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">No assignee</SelectItem>
                  {members.map((member) => (
                    <SelectItem key={member.id} value={member.id}>{member.name} ({member.role})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              Sort order
              <Input
                type="number"
                value={officeValues.sortOrder}
                onChange={(event) => setOfficeValues((values) => ({ ...values, sortOrder: Number(event.target.value) }))}
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={officeValues.isActive}
                onChange={(event) => setOfficeValues((values) => ({ ...values, isActive: event.target.checked }))}
              />
              Active
            </label>
            {!officeValues.assignedTo && (
              <p className="text-sm text-amber-700">No assignee, leads will be unassigned.</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOfficeDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={() => void saveOffice()} disabled={saving || !officeValues.name.trim()}>
              {saving && <Loader2 className="animate-spin" />}
              {editingOffice ? 'Save changes' : 'Create office'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(qrForm)} onOpenChange={(open) => { if (!open) setQrForm(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>QR code{qrForm ? `: ${qrForm.name}` : ''}</DialogTitle>
            <DialogDescription>Scan to open this form.</DialogDescription>
          </DialogHeader>
          {qrForm && (
            <div className="flex justify-center rounded-lg border bg-white p-4">
              <Image
                src={`/api/forms/${encodeURIComponent(qrForm.slug)}/qr?format=png&preview=1`}
                alt={`QR code for ${qrForm.name}`}
                width={256}
                height={256}
                unoptimized
              />
            </div>
          )}
          <DialogFooter>
            {qrForm && (
              <>
                <Button variant="outline" asChild>
                  <a href={`/api/forms/${encodeURIComponent(qrForm.slug)}/qr?format=png`} download={`${qrForm.slug}.png`}>
                    <Download /> Download PNG
                  </a>
                </Button>
                <Button variant="outline" asChild>
                  <a href={`/api/forms/${encodeURIComponent(qrForm.slug)}/qr?format=svg`} download={`${qrForm.slug}.svg`}>
                    <Download /> Download SVG
                  </a>
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
