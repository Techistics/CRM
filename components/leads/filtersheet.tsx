'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { AlertTriangle, Filter, RotateCcw, ChevronDown, ChevronRight } from 'lucide-react'

import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, SheetFooter } from '@/components/ui/sheet'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { TagFilter } from '@/components/leads/TagFilter'
import { MonthYearSelect } from '@/components/leads/Monthyearselect'
import { cn } from '@/lib/utils'
import { SOURCES } from '@/constants/lead-options'
import {
  SubStatusRow,
  SubStatusType,
  SUB_STATUS_TYPE_OPTIONS,
  buildSubStatusOptions,
} from '@/types/LeadsDashboard'
import type { PendingFilters, FilterSheetProps } from '@/types/leads'
import {
  EMPTY_FILTERS,
  FILTER_URL_KEYS,
  FILTER_FIELD_CLASSES,
} from '@/constants/leads'

const DROPDOWN_SCROLL_CLASS = FILTER_FIELD_CLASSES.dropdownScroll
const FIELD_LABEL_CLASS = FILTER_FIELD_CLASSES.label
const FIELD_TRIGGER_CLASS = FILTER_FIELD_CLASSES.trigger
const FIELD_INPUT_CLASS = FILTER_FIELD_CLASSES.input

export function FilterSheet({
  tenantStages,
  agents,
  isAdmin,
  activeFilterCount,
}: FilterSheetProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [isOpen, setIsOpen] = useState(false)
  const [subStatuses, setSubStatuses] = useState<SubStatusRow[]>([])
  const [subStatusesLoading, setSubStatusesLoading] = useState(false)
  const [campaignOptions, setCampaignOptions] = useState<string[]>([])
  const [fileOptions, setFileOptions] = useState<string[]>([])
  const [filterOptionsError, setFilterOptionsError] = useState<string | null>(null)
  const [leadsExpanded, setLeadsExpanded] = useState(true)
  const [appsExpanded, setAppsExpanded] = useState(true)

  const buildInitialFilters = useCallback((): PendingFilters => ({
    tags: searchParams.get('tags') ? searchParams.get('tags')!.split(',') : [],
    stage: searchParams.get('stage'),
    subStatusType: searchParams.get('subStatusType') as SubStatusType | null,
    subStatusId: searchParams.get('subStatusId'),
    closedAction: searchParams.get('closedAction'),
    assignedTo: searchParams.get('assignedTo'),
    source: searchParams.get('source'),
    campaignName: searchParams.get('campaignName'),
    appUniversityName: searchParams.get('appUniversityName'),
    appCourseName: searchParams.get('appCourseName'),
    appSource: searchParams.get('appSource'),
    appStatus: searchParams.get('appStatus'),
    appIntakeMonth: searchParams.get('appIntakeMonth'),
    appIntakeYear: searchParams.get('appIntakeYear'),
    leadIntakeMonth: searchParams.get('leadIntakeMonth'),
    leadIntakeYear: searchParams.get('leadIntakeYear'),
    revIntakeMonth: searchParams.get('revIntakeMonth'),
    revIntakeYear: searchParams.get('revIntakeYear'),
    hasApplications: searchParams.get('hasApplications'),
    importFileName: searchParams.get('importFileName'),
  }), [searchParams])

  const [pendingFilters, setPendingFilters] = useState<PendingFilters>(buildInitialFilters)
  const selectedStages = pendingFilters.stage?.split(',').filter(Boolean) ?? []
  const selectedStage = selectedStages.length === 1 ? selectedStages[0] : null

  const loadFilterOptions = useCallback(async () => {
    setFilterOptionsError(null)
    setCampaignOptions([])
    setFileOptions([])

    try {
      const [campaignRes, fileRes] = await Promise.all([
        fetch('/api/leads?optionType=campaign-name', { cache: 'no-store' }),
        fetch('/api/leads?optionType=file-name', { cache: 'no-store' }),
      ])
      const [campaignPayload, filePayload] = await Promise.all([
        campaignRes.json(),
        fileRes.json(),
      ])

      if (!campaignRes.ok) {
        throw new Error(
          typeof campaignPayload?.error === 'string'
            ? campaignPayload.error
            : 'Failed to load campaign names',
        )
      }
      if (!fileRes.ok) {
        throw new Error(
          typeof filePayload?.error === 'string'
            ? filePayload.error
            : 'Failed to load file names',
        )
      }

      const campaignValues = campaignPayload?.data?.values
      const fileValues = filePayload?.data?.values
      if (!Array.isArray(campaignValues) || !Array.isArray(fileValues)) {
        throw new Error('Received invalid import filter options')
      }

      const normalizeOptions = (values: unknown[]) =>
        Array.from(
          new Set(
            values.filter(
              (value): value is string =>
                typeof value === 'string' && value.trim().length > 0,
            ),
          ),
        ).sort((a, b) => a.localeCompare(b))

      setCampaignOptions(normalizeOptions(campaignValues))
      setFileOptions(normalizeOptions(fileValues))
    } catch (error) {
      setCampaignOptions([])
      setFileOptions([])
      setFilterOptionsError(
        error instanceof Error ? error.message : 'Failed to load import filter options',
      )
    }
  }, [])

  useEffect(() => {
    if (isOpen) {
      setPendingFilters(buildInitialFilters())
      void loadFilterOptions()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  useEffect(() => {
    const stageKey = selectedStage
    if (!stageKey) {
      setSubStatuses([])
      setSubStatusesLoading(false)
      return
    }
    setSubStatusesLoading(true)
    fetch(`/api/sub-statuses?stageKey=${encodeURIComponent(stageKey)}`)
      .then((r) => r.json())
      .then((data) => {
        const rows = Array.isArray(data)
          ? data as Array<Record<string, unknown>>
          : (Array.isArray((data as { data?: unknown })?.data) ? ((data as { data?: unknown[] }).data as Array<Record<string, unknown>>) : [])

        setSubStatuses(rows.map((r) => {
          const row = r as Record<string, unknown>
          const typeValue = (row.type as SubStatusType | undefined) ?? 'in_progress'

          return {
            id: String(row.id ?? ''),
            stageKey: String(row.stageKey ?? ''),
            label: String(row.label ?? ''),
            type: typeValue,
            closedActions: Array.isArray(row.closedActions) ? row.closedActions.map((item) => String(item)) : [],
          }
        }))
      })
      .catch(() => setSubStatuses([]))
      .finally(() => setSubStatusesLoading(false))
  }, [selectedStage])

  const subStatusOptions = useMemo(
    () => buildSubStatusOptions(subStatuses, pendingFilters.subStatusType),
    [subStatuses, pendingFilters.subStatusType],
  )

  const selectedSubStatusOptionValue = pendingFilters.closedAction
    ? `${pendingFilters.subStatusId}::${pendingFilters.closedAction}`
    : pendingFilters.subStatusId

  const patch = (fields: Partial<PendingFilters>) =>
    setPendingFilters((p) => ({ ...p, ...fields }))

  const handleApplyFilters = () => {
    const sp = new URLSearchParams(searchParams.toString())
    const setOrDelete = (key: string, value: string | null | undefined) => {
      if (value) sp.set(key, value)
      else sp.delete(key)
    }

    setOrDelete('tags', pendingFilters.tags.length > 0 ? pendingFilters.tags.join(',') : null)
    setOrDelete('stage', selectedStages.length > 0 ? selectedStages.join(',') : null)
    setOrDelete('subStatusType', pendingFilters.subStatusType)
    setOrDelete('subStatusId', selectedStages.length === 1 && pendingFilters.subStatusType ? pendingFilters.subStatusId : null)
    setOrDelete('closedAction', pendingFilters.closedAction)
    setOrDelete('assignedTo', pendingFilters.assignedTo && pendingFilters.assignedTo !== 'all' ? pendingFilters.assignedTo : null)
    setOrDelete('source', pendingFilters.source)
    setOrDelete('campaignName', pendingFilters.campaignName)
    setOrDelete('importFileName', pendingFilters.importFileName)
    setOrDelete('appUniversityName', pendingFilters.appUniversityName)
    setOrDelete('appCourseName', pendingFilters.appCourseName)
    setOrDelete('appSource', pendingFilters.appSource && pendingFilters.appSource !== 'all' ? pendingFilters.appSource : null)

    if (pendingFilters.appStatus && pendingFilters.appStatus !== 'all') {
      sp.set('appStatus', pendingFilters.appStatus)
    } else {
      sp.delete('appStatus')
    }
    setOrDelete('appIntakeMonth', pendingFilters.appIntakeMonth)
    setOrDelete('appIntakeYear', pendingFilters.appIntakeYear)

    setOrDelete('leadIntakeMonth', pendingFilters.leadIntakeMonth)
    setOrDelete('leadIntakeYear', pendingFilters.leadIntakeYear)
    setOrDelete('revIntakeMonth', pendingFilters.revIntakeMonth)
    setOrDelete('revIntakeYear', pendingFilters.revIntakeYear)
    setOrDelete('hasApplications', pendingFilters.hasApplications && pendingFilters.hasApplications !== 'all' ? pendingFilters.hasApplications : null)

    sp.delete('page')
    router.push('?' + sp.toString())
    setIsOpen(false)
  }

  const handleClearAll = () => {
    setPendingFilters({ ...EMPTY_FILTERS })
    const sp = new URLSearchParams(searchParams.toString())
    FILTER_URL_KEYS.forEach((k) => sp.delete(k))
    router.push(`?${sp.toString()}`)
    setIsOpen(false)
  }

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" className="h-9 gap-2 shrink-0 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-full px-4 hover:border-slate-300 dark:hover:border-slate-600 transition-all shadow-xs">
          <Filter className="h-4 w-4 text-slate-500 dark:text-slate-400" />
          <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Filters</span>
          {activeFilterCount > 0 && (
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white ml-0.5">
              {activeFilterCount}
            </span>
          )}
        </Button>
      </SheetTrigger>

      <SheetContent side="right" className="w-full sm:max-w-md flex flex-col p-0 border-l border-slate-200 dark:border-slate-800 overflow-hidden gap-0 bg-white dark:bg-slate-900 shadow-2xl">
        <SheetHeader className="flex-row items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 shrink-0 pr-12 space-y-0 bg-slate-50/50 dark:bg-slate-900/50">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <SheetTitle className="text-base font-bold text-slate-900 dark:text-slate-100">Filters</SheetTitle>
            {activeFilterCount > 0 && (
              <span className="ml-1 rounded-full bg-blue-50 dark:bg-blue-950/70 border border-blue-200 dark:border-blue-800 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                {activeFilterCount} active
              </span>
            )}
          </div>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              title="Reset all filters"
              className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          )}
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-8">
          {/* LEADS SECTION */}
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => setLeadsExpanded(!leadsExpanded)}
              className="flex w-full items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 transition-colors"
            >
              <span>Leads</span>
              {leadsExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
            {leadsExpanded && (
              <div className="space-y-3.5">
              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Pipeline Stage</Label>
                <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 p-2 dark:border-slate-700/80 dark:bg-slate-800/80">
                  {tenantStages.map((stage) => (
                    <label key={stage.key} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700/70">
                      <Checkbox
                        checked={selectedStages.includes(stage.key)}
                        onCheckedChange={(checked) => {
                          const nextStages = checked
                            ? [...selectedStages, stage.key]
                            : selectedStages.filter((key) => key !== stage.key)
                          patch({
                            stage: nextStages.length > 0 ? nextStages.join(',') : null,
                            subStatusType: null,
                            subStatusId: null,
                            closedAction: null,
                          })
                        }}
                      />
                      <span>{stage.label}</span>
                    </label>
                  ))}
                  {selectedStages.length === 0 && (
                    <p className="px-2 py-1 text-xs text-slate-400">Any Stage</p>
                  )}
                </div>
              </div>

              {selectedStages.length === 0 && (
                <div className="space-y-1.5">
                  <Label className={FIELD_LABEL_CLASS}>Lead Status</Label>
                  <Select
                    value={pendingFilters.subStatusType ?? 'all'}
                    onValueChange={(val) => patch({
                      subStatusType: val === 'all' ? null : (val as SubStatusType),
                      subStatusId: null,
                      closedAction: null,
                    })}
                  >
                    <SelectTrigger className={FIELD_TRIGGER_CLASS}><SelectValue placeholder="Any Status" /></SelectTrigger>
                    <SelectContent className={DROPDOWN_SCROLL_CLASS}>
                      <SelectItem value="all">Any Status</SelectItem>
                      {SUB_STATUS_TYPE_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {selectedStages.length > 0 && (
                <div className="space-y-1.5">
                  <Label className={FIELD_LABEL_CLASS}>Status Type</Label>
                  <div className="flex gap-1 rounded-xl bg-slate-100/90 dark:bg-slate-800 p-1 border border-slate-200/60 dark:border-slate-700/60">
                    {SUB_STATUS_TYPE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => patch({
                          subStatusType: pendingFilters.subStatusType === opt.value ? null : opt.value,
                          subStatusId: null,
                          closedAction: null,
                        })}
                        className={cn(
                          'flex-1 h-8 rounded-lg text-[11px] font-semibold transition-all',
                          pendingFilters.subStatusType === opt.value
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedStages.length === 1 && pendingFilters.subStatusType && (
                <div className="space-y-1.5">
                  <Label className={FIELD_LABEL_CLASS}>Sub-Status</Label>
                  <Select
                    value={selectedSubStatusOptionValue ?? 'all'}
                    onValueChange={(val) => {
                      if (val === 'all') {
                        patch({ subStatusId: null, closedAction: null })
                        return
                      }
                      const opt = subStatusOptions.find((o) => o.value === val)
                      patch({ subStatusId: opt?.subStatusId ?? null, closedAction: opt?.closedAction ?? null })
                    }}
                    disabled={subStatusesLoading}
                  >
                    <SelectTrigger className={FIELD_TRIGGER_CLASS}>
                      <SelectValue placeholder={subStatusesLoading ? 'Loading…' : 'Any Sub-Status'} />
                    </SelectTrigger>
                    <SelectContent className={DROPDOWN_SCROLL_CLASS}>
                      <SelectItem value="all">Any Sub-Status</SelectItem>
                      {subStatusOptions.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {!subStatusesLoading && subStatusOptions.length === 0 && (
                    <p className="text-[11px] text-slate-400">No sub-statuses of this type for this stage.</p>
                  )}
                </div>
              )}

              {isAdmin && agents.length > 0 && (
                <div className="space-y-1.5">
                  <Label className={FIELD_LABEL_CLASS}>Assigned Counselor</Label>
                  <Select
                    value={pendingFilters.assignedTo ?? 'all'}
                    onValueChange={(val) => patch({ assignedTo: val === 'all' ? null : val })}
                  >
                    <SelectTrigger className={FIELD_TRIGGER_CLASS}><SelectValue placeholder="Any Team Member" /></SelectTrigger>
                    <SelectContent className={DROPDOWN_SCROLL_CLASS}>
                      <SelectItem value="all">Any Team Member</SelectItem>
                      <SelectItem value="unassigned">
                        <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-medium">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          <span>Unassigned</span>
                        </div>
                      </SelectItem>
                      {agents.map((agent) => (
                        <SelectItem key={agent.userId} value={agent.userId}>{agent.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Lead Intake</Label>
                <MonthYearSelect
                  month={pendingFilters.leadIntakeMonth}
                  year={pendingFilters.leadIntakeYear}
                  onMonthChange={(v) => patch({ leadIntakeMonth: v })}
                  onYearChange={(v) => patch({ leadIntakeYear: v })}
                />
              </div>

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Lead Source</Label>
                <Select
                  value={pendingFilters.source ?? 'all'}
                  onValueChange={(val) => patch({ source: val === 'all' ? null : val })}
                >
                  <SelectTrigger className={FIELD_TRIGGER_CLASS}><SelectValue placeholder="Any Source" /></SelectTrigger>
                  <SelectContent className={DROPDOWN_SCROLL_CLASS}>
                    <SelectItem value="all">Any Source</SelectItem>
                    {SOURCES.map((source) => (
                      <SelectItem key={source} value={source}>{source}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Revenue Intake</Label>
                <MonthYearSelect
                  month={pendingFilters.revIntakeMonth}
                  year={pendingFilters.revIntakeYear}
                  onMonthChange={(v) => patch({ revIntakeMonth: v })}
                  onYearChange={(v) => patch({ revIntakeYear: v })}
                />
              </div>

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Tags</Label>
                <TagFilter value={pendingFilters.tags} onChange={(tags) => patch({ tags })} />
              </div>

              <div className="flex gap-3">
                <div className="space-y-1.5 flex-1 w-1/2">
                  <Label className={FIELD_LABEL_CLASS}>Campaign Name</Label>
                  <Select
                    value={pendingFilters.campaignName ?? 'all'}
                    onValueChange={(val) => patch({ campaignName: val === 'all' ? null : val })}
                  >
                    <SelectTrigger className={FIELD_TRIGGER_CLASS}><SelectValue placeholder="Any Campaign" /></SelectTrigger>
                    <SelectContent className={DROPDOWN_SCROLL_CLASS}>
                      <SelectItem value="all">Any Campaign</SelectItem>
                      {campaignOptions.map((option) => (
                        <SelectItem key={option} value={option}>{option}</SelectItem>
                      ))}
                      {pendingFilters.campaignName && !campaignOptions.includes(pendingFilters.campaignName) && (
                        <SelectItem value={pendingFilters.campaignName}>{pendingFilters.campaignName}</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 flex-1 w-1/2">
                  <Label className={FIELD_LABEL_CLASS}>File Name</Label>
                  <Select
                    value={pendingFilters.importFileName ?? 'all'}
                    onValueChange={(val) => patch({ importFileName: val === 'all' ? null : val })}
                  >
                    <SelectTrigger className={FIELD_TRIGGER_CLASS}><SelectValue placeholder="Any File" /></SelectTrigger>
                    <SelectContent className={DROPDOWN_SCROLL_CLASS}>
                      <SelectItem value="all">Any File</SelectItem>
                      {fileOptions.map((option) => (
                        <SelectItem key={option} value={option}>{option}</SelectItem>
                      ))}
                      {pendingFilters.importFileName && !fileOptions.includes(pendingFilters.importFileName) && (
                        <SelectItem value={pendingFilters.importFileName}>{pendingFilters.importFileName}</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {filterOptionsError && (
                <p role="alert" className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {filterOptionsError}
                </p>
              )}
            </div>
            )}
          </div>

          {/* APPLICATIONS SECTION */}
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => setAppsExpanded(!appsExpanded)}
              className="flex w-full items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 transition-colors"
            >
              <span>Applications</span>
              {appsExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
            {appsExpanded && (
              <div className="space-y-3.5">
              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>App Intake</Label>
                <MonthYearSelect
                  month={pendingFilters.appIntakeMonth}
                  year={pendingFilters.appIntakeYear}
                  onMonthChange={(v) => patch({ appIntakeMonth: v })}
                  onYearChange={(v) => patch({ appIntakeYear: v })}
                />
              </div>

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Number of Applications</Label>
                <Select
                  value={pendingFilters.hasApplications ?? 'all'}
                  onValueChange={(val) => patch({ hasApplications: val === 'all' ? null : val })}
                >
                  <SelectTrigger className={FIELD_TRIGGER_CLASS}><SelectValue placeholder="Any" /></SelectTrigger>
                  <SelectContent className={DROPDOWN_SCROLL_CLASS}>
                    <SelectItem value="all">Any</SelectItem>
                    <SelectItem value="yes">1 or more</SelectItem>
                    <SelectItem value="no">None (0)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>University Name</Label>
                <input
                  value={pendingFilters.appUniversityName ?? ''}
                  onChange={(e) => patch({ appUniversityName: e.target.value || null })}
                  placeholder="University name..."
                  className={FIELD_INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Course Name</Label>
                <input
                  value={pendingFilters.appCourseName ?? ''}
                  onChange={(e) => patch({ appCourseName: e.target.value || null })}
                  placeholder="Course name..."
                  className={FIELD_INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Application Source</Label>
                <Select
                  value={pendingFilters.appSource ?? 'all'}
                  onValueChange={(val) => patch({ appSource: val === 'all' ? null : val })}
                >
                  <SelectTrigger className={FIELD_TRIGGER_CLASS}><SelectValue placeholder="Any Source" /></SelectTrigger>
                  <SelectContent className={DROPDOWN_SCROLL_CLASS}>
                    <SelectItem value="all">Any Source</SelectItem>
                    <SelectItem value="direct_uni">Direct University</SelectItem>
                    <SelectItem value="partner_portal">Partner Portal</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Application Status</Label>
                <Select
                  value={pendingFilters.appStatus ?? 'all'}
                  onValueChange={(val) => patch({ appStatus: val === 'all' ? null : val })}
                >
                  <SelectTrigger className={FIELD_TRIGGER_CLASS}><SelectValue placeholder="Any Status" /></SelectTrigger>
                  <SelectContent className={DROPDOWN_SCROLL_CLASS}>
                    <SelectItem value="all">Any Status</SelectItem>
                    <SelectItem value="tag">Tag</SelectItem>
                    <SelectItem value="new_application">New Application</SelectItem>
                    <SelectItem value="intake">Intake</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            )}
          </div>
        </div>

        <SheetFooter className="p-4 border-t border-slate-100 dark:border-slate-800 shrink-0 flex-row gap-3 sm:space-x-0 bg-slate-50/80 dark:bg-slate-900/80">
          <Button onClick={handleApplyFilters} className="flex-1 h-11 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white font-semibold shadow-xs transition-all">
            Apply Filters
          </Button>
          <Button
            variant="outline"
            onClick={handleClearAll}
            className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold transition-all"
          >
            Clear All
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
