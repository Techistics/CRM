'use client'

import { useEffect, useState } from 'react'
import { Copy, Download, Loader2, Pencil, Plus, QrCode } from 'lucide-react'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

type FormRow = {
  id: string
  name: string
  slug: string
  isActive: boolean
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
}

type OfficeValues = {
  name: string
  assignedTo: string | null
  isActive: boolean
  sortOrder: number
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
}: {
  initialForms: FormRow[]
  initialOffices: OfficeRow[]
  members: Member[]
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
    setFormValues({ name: '', slug: '', isActive: true })
    setFormDialogOpen(true)
  }

  function openEditForm(form: FormRow) {
    setEditingForm(form)
    setSlugManuallyEdited(true)
    setFormValues({ name: form.name, slug: form.slug, isActive: form.isActive })
    setFormDialogOpen(true)
  }

  async function saveForm() {
    setSaving(true)
    try {
      if (editingForm) {
        const result = await patchJson<{ form: FormRow }>(`/api/admin/forms/${editingForm.id}`, {
          name: formValues.name,
          isActive: formValues.isActive,
        })
        setFormRows((rows) => rows.map((row) => row.id === editingForm.id ? result.form : row))
        toast.success('Form updated')
      } else {
        const result = await postJson<{ form: FormRow }>('/api/admin/forms', {
          name: formValues.name,
          slug: formValues.slug,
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
        <DialogContent>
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
