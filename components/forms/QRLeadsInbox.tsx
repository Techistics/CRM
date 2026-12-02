'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { format } from 'date-fns'
import { Loader2, QrCode, UserRound } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { FormAnswers } from '@/components/forms/FormAnswers'
import {
  CampaignOfficeBadges,
  LeadAssigneeCell,
  LeadSourceBadge,
  LeadStageBadge,
  LeadStatusBadge,
} from '@/components/leads/LeadTableCells'

type InboxLead = {
  id: string
  displayId: string | null
  fullName: string
  contactNumber: string | null
  email: string | null
  city: string | null
  country: string | null
  lastQualification: string | null
  grades: string | null
  tuitionBudget: string | null
  intakeMonth: number | null
  intakeYear: number | null
  programOfInterest: string | null
  destinationCountry: string | null
  englishTest: string | null
  source: string | null
  campaignName: string | null
  stage: string | null
  subStatusType: string | null
  assignedTo: string | null
  assignedToName: string | null
  createdAt: string | null
  updatedAt: string | null
  formName: string
  officeId: string | null
  officeName: string | null
  formAnswers: unknown
}

type InboxMember = {
  id: string
  name: string
  role: 'ADMIN' | 'PRO'
}

type InboxResponse = {
  leads: InboxLead[]
  members: InboxMember[]
}

const MAX_BULK_ASSIGNMENT = 100

function getErrorMessage(body: unknown, fallback: string) {
  if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') {
    return body.error
  }
  return fallback
}

function getInboxData(body: unknown): InboxResponse | null {
  if (!body || typeof body !== 'object' || !('data' in body)) return null
  const data = body.data
  if (
    !data ||
    typeof data !== 'object' ||
    !('leads' in data) ||
    !Array.isArray(data.leads) ||
    !('members' in data) ||
    !Array.isArray(data.members)
  ) return null
  return data as InboxResponse
}

function Answer({ label, value }: { label: string; value: string | number | null }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm">{value == null || value === '' ? '—' : value}</dd>
    </div>
  )
}

function formatActivityTime(value: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : format(date, 'MMM d, yyyy h:mm a')
}

export default function QRLeadsInbox({ canAssign }: { canAssign: boolean }) {
  const [leads, setLeads] = useState<InboxLead[]>([])
  const [members, setMembers] = useState<InboxMember[]>([])
  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<string>>(new Set())
  const [selectedLead, setSelectedLead] = useState<InboxLead | null>(null)
  const [search, setSearch] = useState('')
  const [officeFilter, setOfficeFilter] = useState('all')
  const [sourceFilter, setSourceFilter] = useState('all')
  const [assigneeId, setAssigneeId] = useState('')
  const [bulkAssigneeId, setBulkAssigneeId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [assigning, setAssigning] = useState(false)
  const [bulkAssigning, setBulkAssigning] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)

  const loadInbox = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch('/api/forms/inbox', { cache: 'no-store' })
      const body: unknown = await response.json()
      if (!response.ok) throw new Error(getErrorMessage(body, 'Could not load QR leads'))
      const data = getInboxData(body)
      if (!data) throw new Error('The QR leads response was invalid')
      setLeads(data.leads)
      setMembers(data.members)
      setSelectedLeadIds(new Set())
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load QR leads')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadInbox()
  }, [loadInbox])

  useEffect(() => {
    setSelectedLeadIds(new Set())
  }, [search, officeFilter, sourceFilter])

  async function assignLead() {
    if (!selectedLead || !assigneeId) return
    setAssigning(true)
    setError(null)
    try {
      const response = await fetch(`/api/forms/inbox/${selectedLead.id}/assign`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignedTo: assigneeId }),
      })
      const body: unknown = await response.json()
      if (!response.ok) throw new Error(getErrorMessage(body, 'Could not assign lead'))
      setLeads((rows) => rows.filter((row) => row.id !== selectedLead.id))
      setSelectedLeadIds((ids) => {
        const next = new Set(ids)
        next.delete(selectedLead.id)
        return next
      })
      setSelectedLead(null)
      setAssigneeId('')
    } catch (assignError) {
      setError(assignError instanceof Error ? assignError.message : 'Could not assign lead')
    } finally {
      setAssigning(false)
    }
  }

  async function assignSelectedLeads() {
    if (!canAssign || selectedLeadIds.size === 0 || !bulkAssigneeId) return
    setBulkAssigning(true)
    setError(null)
    setFeedback(null)
    try {
      const response = await fetch('/api/forms/inbox/bulk-assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadIds: [...selectedLeadIds].slice(0, MAX_BULK_ASSIGNMENT),
          assigneeId: bulkAssigneeId,
        }),
      })
      const body: unknown = await response.json()
      if (!response.ok) throw new Error(getErrorMessage(body, 'Could not assign selected leads'))
      const result =
        body && typeof body === 'object' && 'data' in body ? body.data : null
      if (
        !result ||
        typeof result !== 'object' ||
        !('assigned' in result) ||
        typeof result.assigned !== 'number' ||
        !('skipped' in result) ||
        typeof result.skipped !== 'number'
      ) {
        throw new Error('The bulk assignment response was invalid')
      }

      setFeedback(`Assigned ${result.assigned} lead${result.assigned === 1 ? '' : 's'}; skipped ${result.skipped}.`)
      setBulkAssigneeId('')
      await loadInbox()
    } catch (assignError) {
      setError(assignError instanceof Error ? assignError.message : 'Could not assign selected leads')
    } finally {
      setBulkAssigning(false)
    }
  }

  const officeOptions = useMemo(
    () => {
      const offices = leads
        .filter((lead): lead is InboxLead & { officeId: string; officeName: string } =>
          Boolean(lead.officeId && lead.officeName),
        )
        .map((lead) => [lead.officeId, lead.officeName] as const)
      return Array.from(new Map(offices)).sort((a, b) => a[1].localeCompare(b[1]))
    },
    [leads],
  )
  const sourceOptions = useMemo(
    () => Array.from(new Set(leads.map((lead) => lead.source).filter((source): source is string => Boolean(source))))
      .sort((a, b) => a.localeCompare(b)),
    [leads],
  )
  const filteredLeads = useMemo(() => {
    const query = search.trim().toLowerCase()
    return leads.filter((lead) => {
      const matchesSearch = !query || [
        lead.fullName,
        lead.displayId,
        lead.email,
        lead.contactNumber,
        lead.officeName,
        lead.source,
        lead.formName,
        lead.campaignName,
      ].some((value) => value?.toLowerCase().includes(query))
      const matchesOffice =
        officeFilter === 'all' ||
        (officeFilter === '__no_office__'
          ? !lead.officeId
          : lead.officeId === officeFilter)
      const matchesSource =
        sourceFilter === 'all' ||
        (sourceFilter === '__no_source__'
          ? !lead.source
          : lead.source === sourceFilter.slice('source:'.length))
      return matchesSearch && matchesOffice && matchesSource
    })
  }, [leads, officeFilter, search, sourceFilter])

  const selectedAll =
    filteredLeads.length > 0 && filteredLeads.every((lead) => selectedLeadIds.has(lead.id))
  const selectedSome = filteredLeads.some((lead) => selectedLeadIds.has(lead.id))

  return (
    <div className="space-y-6">
      <header className="flex items-start gap-3">
        <div className="rounded-xl bg-brand-light p-2.5 text-brand dark:bg-brand/10">
          <QrCode className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">QR Leads</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Unassigned leads submitted through your workspace forms.
          </p>
        </div>
      </header>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}
      {feedback && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <h2 className="font-semibold">Inbox</h2>
          <span className="text-sm text-muted-foreground">
            {filteredLeads.length === leads.length
              ? `${leads.length} unassigned`
              : `${filteredLeads.length} of ${leads.length} unassigned`}
          </span>
        </div>
        <div className="flex flex-wrap gap-3 border-b px-5 py-4">
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, ID, contact, office, source…"
            aria-label="Search QR leads"
            className="min-w-[220px] flex-1"
          />
          <Select value={officeFilter} onValueChange={setOfficeFilter}>
            <SelectTrigger aria-label="Filter by office" className="w-full sm:w-[190px]">
              <SelectValue placeholder="All offices" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All offices</SelectItem>
              <SelectItem value="__no_office__">No office</SelectItem>
              {officeOptions.map(([officeId, officeName]) => (
                <SelectItem key={officeId} value={officeId}>{officeName}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sourceFilter} onValueChange={setSourceFilter}>
            <SelectTrigger aria-label="Filter by source" className="w-full sm:w-[190px]">
              <SelectValue placeholder="All sources" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sources</SelectItem>
              <SelectItem value="__no_source__">No source</SelectItem>
              {sourceOptions.map((source) => (
                <SelectItem key={source} value={`source:${source}`}>{source}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {canAssign && leads.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 border-b px-5 py-3">
            <span className="text-sm text-muted-foreground">
              {selectedLeadIds.size} selected
            </span>
            <div className="ml-auto flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2 sm:flex-initial">
              <Select
                value={bulkAssigneeId}
                onValueChange={setBulkAssigneeId}
                disabled={selectedLeadIds.size === 0 || bulkAssigning}
              >
                <SelectTrigger aria-label="Assign selected leads to" className="min-w-[220px]">
                  <SelectValue placeholder="Choose assignee" />
                </SelectTrigger>
                <SelectContent>
                  {members.map((member) => (
                    <SelectItem key={member.id} value={member.id}>
                      {member.name} ({member.role})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                onClick={() => void assignSelectedLeads()}
                disabled={selectedLeadIds.size === 0 || !bulkAssigneeId || bulkAssigning}
              >
                {bulkAssigning && <Loader2 className="animate-spin" />}
                Assign selected
              </Button>
            </div>
          </div>
        )}
        {loading ? (
          <div className="flex items-center justify-center gap-2 px-5 py-12 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading leads…
          </div>
        ) : leads.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-muted-foreground">
            No unassigned form leads right now.
          </p>
        ) : filteredLeads.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-muted-foreground">
            No form leads match these search and filter settings.
          </p>
        ) : (
          <div className="crm-table-scroll">
            <table className="w-full min-w-[1050px] text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50">
                <tr>
                  {canAssign && (
                    <th className="w-8 px-3 py-3 text-left">
                      <Checkbox
                        checked={selectedAll ? true : selectedSome ? 'indeterminate' : false}
                        onCheckedChange={(checked) => {
                          if (!Boolean(checked)) {
                            setSelectedLeadIds(new Set())
                            setFeedback(null)
                            return
                          }
                          setSelectedLeadIds(new Set(
                            filteredLeads.slice(0, MAX_BULK_ASSIGNMENT).map((lead) => lead.id),
                          ))
                          setFeedback(
                            filteredLeads.length > MAX_BULK_ASSIGNMENT
                              ? `Selected the first ${MAX_BULK_ASSIGNMENT} leads; assign up to ${MAX_BULK_ASSIGNMENT} at a time.`
                              : null,
                          )
                        }}
                        aria-label="Select all QR leads"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Name</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Contact</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Campaign</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Source</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Last Activity</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Stage</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Assigned To</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
                {filteredLeads.map((lead) => (
                  <tr
                    key={lead.id}
                    className={cn(
                      'group border-b border-slate-100 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50',
                      selectedLeadIds.has(lead.id) && 'bg-brand-light/50 border-l-2 border-l-brand',
                    )}
                  >
                    {canAssign && (
                      <td className="px-3 py-3">
                        <Checkbox
                          checked={selectedLeadIds.has(lead.id)}
                          disabled={
                            !selectedLeadIds.has(lead.id) &&
                            selectedLeadIds.size >= MAX_BULK_ASSIGNMENT
                          }
                          onCheckedChange={(checked) => {
                            setFeedback(null)
                            setSelectedLeadIds((ids) => {
                              const next = new Set(ids)
                              if (Boolean(checked)) next.add(lead.id)
                              else next.delete(lead.id)
                              return next
                            })
                          }}
                          aria-label={`Select ${lead.fullName}`}
                        />
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedLead(lead)
                          setAssigneeId('')
                        }}
                        className="text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{lead.fullName}</span>
                          {lead.displayId && (
                            <span className="shrink-0 rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                              {lead.displayId}
                            </span>
                          )}
                        </div>
                        {lead.email && <p className="mt-0.5 text-xs text-slate-400">{lead.email}</p>}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-600 dark:text-slate-400">
                      {lead.contactNumber ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <CampaignOfficeBadges
                        campaignName={lead.campaignName}
                        officeName={lead.officeName}
                        formName={lead.formName}
                      />
                    </td>
                    <td className="px-4 py-3"><LeadSourceBadge source={lead.source} /></td>
                    <td className="px-4 py-3 text-sm text-slate-600 dark:text-slate-400">
                      {formatActivityTime(lead.updatedAt ?? lead.createdAt)}
                    </td>
                    <td className="px-4 py-3"><LeadStatusBadge subStatusType={lead.subStatusType} /></td>
                    <td className="px-4 py-3"><LeadStageBadge stage={lead.stage} /></td>
                    <td className="px-4 py-3">
                      <LeadAssigneeCell
                        assignedTo={lead.assignedTo}
                        assigneeName={lead.assignedToName}
                        unassignedBadge
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog
        open={Boolean(selectedLead)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedLead(null)
            setAssigneeId('')
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          {selectedLead && (
            <>
              <DialogHeader>
                <DialogTitle>{selectedLead.fullName}</DialogTitle>
                <DialogDescription>Read-only form submission summary.</DialogDescription>
              </DialogHeader>
              <dl className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
                <Answer label="Phone" value={selectedLead.contactNumber} />
                <Answer label="Email" value={selectedLead.email} />
                <Answer label="Office" value={selectedLead.officeName} />
                <Answer label="Source" value={selectedLead.source} />
                <Answer label="Form" value={selectedLead.formName} />
                <Answer label="City" value={selectedLead.city} />
                <Answer label="Country" value={selectedLead.country} />
                <Answer label="Last qualification" value={selectedLead.lastQualification} />
                <Answer label="Grades" value={selectedLead.grades} />
                <Answer label="Tuition budget" value={selectedLead.tuitionBudget} />
                <Answer label="Intake month" value={selectedLead.intakeMonth} />
                <Answer label="Intake year" value={selectedLead.intakeYear} />
                <Answer label="Program of interest" value={selectedLead.programOfInterest} />
                <Answer label="Destination country" value={selectedLead.destinationCountry} />
                <Answer label="English test" value={selectedLead.englishTest} />
              </dl>
              <FormAnswers answers={selectedLead.formAnswers} />
              {canAssign && (
                <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row">
                  <Select value={assigneeId} onValueChange={setAssigneeId}>
                    <SelectTrigger aria-label="Assign lead to">
                      <SelectValue placeholder="Choose a workspace member" />
                    </SelectTrigger>
                    <SelectContent>
                      {members.map((member) => (
                        <SelectItem key={member.id} value={member.id}>
                          {member.name} ({member.role})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button onClick={() => void assignLead()} disabled={!assigneeId || assigning}>
                    {assigning ? <Loader2 className="animate-spin" /> : <UserRound />}
                    Assign lead
                  </Button>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
