'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { AlertTriangle, Filter, RotateCcw, ChevronDown, ChevronRight } from 'lucide-react'

import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, SheetFooter } from '@/components/ui/sheet'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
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

const FIELD_LABEL_CLASS = FILTER_FIELD_CLASSES.label
const FIELD_TRIGGER_CLASS = FILTER_FIELD_CLASSES.trigger
const FIELD_INPUT_CLASS = FILTER_FIELD_CLASSES.input
const DROPDOWN_SCROLL_CLASS = FILTER_FIELD_CLASSES.dropdownScroll

type FilterOption = { value: string; label: string }
type FilterUrlParams = { get: (key: string) => string | null }

const MULTI_SELECT_URL_KEYS = [
  'stage', 'tags', 'subStatusType', 'subStatusId', 'assignedTo', 'source',
  'campaignName', 'importFileName', 'office', 'country', 'appSource',
  'appStatus', 'hasApplications', 'leadIntakeMonth', 'leadIntakeYear',
  'appIntakeMonth', 'appIntakeYear', 'revIntakeMonth', 'revIntakeYear',
]

function urlHasMultipleFilterValues(searchParams: FilterUrlParams) {
  return MULTI_SELECT_URL_KEYS.some((key) =>
    (searchParams.get(key)?.split(',').filter(Boolean).length ?? 0) > 1,
  )
}

function MultiCheckboxFilter({
  value,
  options,
  onChange,
  emptyLabel,
  disabled = false,
}: {
  value: string | null
  options: FilterOption[]
  onChange: (value: string | null) => void
  emptyLabel: string
  disabled?: boolean
}) {
  const selected = value?.split(',').filter(Boolean) ?? []
  const visibleOptions = [
    ...options,
    ...selected
      .filter((item) => !options.some((option) => option.value === item))
      .map((item) => ({ value: item, label: item })),
  ]

  return (
    <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 p-2 dark:border-slate-700/80 dark:bg-slate-800/80">
      {visibleOptions.map((option) => (
        <label key={option.value} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700/70">
          <Checkbox
            checked={selected.includes(option.value)}
            disabled={disabled}
            onCheckedChange={(checked) => {
              const next = checked
                ? [...selected, option.value]
                : selected.filter((item) => item !== option.value)
              onChange(next.length > 0 ? next.join(',') : null)
            }}
          />
          <span>{option.label}</span>
        </label>
      ))}
      {selected.length === 0 && <p className="px-2 py-1 text-xs text-slate-400">{emptyLabel}</p>}
    </div>
  )
}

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
  const [officeOptions, setOfficeOptions] = useState<FilterOption[]>([])
  const [countryOptions, setCountryOptions] = useState<string[]>([])
  const [tagOptions, setTagOptions] = useState<FilterOption[]>([])
  const [filterOptionsError, setFilterOptionsError] = useState<string | null>(null)
  const [leadsExpanded, setLeadsExpanded] = useState(true)
  const [appsExpanded, setAppsExpanded] = useState(true)
  const [multiSelect, setMultiSelect] = useState(() => urlHasMultipleFilterValues(searchParams))

  const buildInitialFilters = useCallback((): PendingFilters => ({
    tags: searchParams.get('tags') ? searchParams.get('tags')!.split(',') : [],
    stage: searchParams.get('stage'),
    subStatusType: searchParams.get('subStatusType') as SubStatusType | null,
    subStatusId: searchParams.get('subStatusId'),
    closedAction: searchParams.get('closedAction'),
    assignedTo: searchParams.get('assignedTo'),
    source: searchParams.get('source'),
    campaignName: searchParams.get('campaignName'),
    office: searchParams.get('office'),
    country: searchParams.get('country'),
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
  const selectedSubStatusOptionValue = pendingFilters.closedAction
    ? `${pendingFilters.subStatusId}::${pendingFilters.closedAction}`
    : pendingFilters.subStatusId

  const loadFilterOptions = useCallback(async () => {
    setFilterOptionsError(null)
    setCampaignOptions([])
    setFileOptions([])
    setOfficeOptions([])
    setCountryOptions([])

    try {
      const [campaignRes, fileRes, officeRes, countryRes] = await Promise.all([
        fetch('/api/leads?optionType=campaign-name', { cache: 'no-store' }),
        fetch('/api/leads?optionType=file-name', { cache: 'no-store' }),
        fetch('/api/leads?optionType=office', { cache: 'no-store' }),
        fetch('/api/leads?optionType=country-name', { cache: 'no-store' }),
      ])
      const [campaignPayload, filePayload, officePayload, countryPayload] = await Promise.all([
        campaignRes.json(),
        fileRes.json(),
        officeRes.json(),
        countryRes.json(),
      ])

      if (!campaignRes.ok || !fileRes.ok || !officeRes.ok || !countryRes.ok) {
        throw new Error(
          [campaignPayload, filePayload, officePayload, countryPayload]
            .find((payload) => typeof payload?.error === 'string')?.error
            ?? 'Failed to load filter options',
        )
      }

      const campaignValues = campaignPayload?.data?.values
      const fileValues = filePayload?.data?.values
      const officeValues = officePayload?.data?.values
      const countryValues = countryPayload?.data?.values
      if (!Array.isArray(campaignValues) || !Array.isArray(fileValues)
        || !Array.isArray(officeValues) || !Array.isArray(countryValues)) {
        throw new Error('Received invalid filter options')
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
      setCountryOptions(normalizeOptions(countryValues))
      setOfficeOptions(officeValues.filter(
        (value): value is { id: string; name: string } =>
          value && typeof value.id === 'string' && typeof value.name === 'string',
      ).map(({ id, name }) => ({ value: id, label: name })))
    } catch (error) {
      setCampaignOptions([])
      setFileOptions([])
      setOfficeOptions([])
      setCountryOptions([])
      setFilterOptionsError(
        error instanceof Error ? error.message : 'Failed to load filter options',
      )
    }
  }, [])

  useEffect(() => {
    if (isOpen) {
      setPendingFilters(buildInitialFilters())
      setMultiSelect(urlHasMultipleFilterValues(searchParams))
      void loadFilterOptions()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  useEffect(() => {
    if (!multiSelect) return
    fetch('/api/tags', { cache: 'no-store' })
      .then((response) => response.json())
      .then((payload) => {
        const rows = payload?.data?.tags
        setTagOptions(Array.isArray(rows)
          ? rows.filter((tag): tag is { id: string; name: string } =>
              tag && typeof tag.id === 'string' && typeof tag.name === 'string',
            ).map((tag) => ({ value: tag.id, label: tag.name }))
          : [])
      })
      .catch(() => setTagOptions([]))
  }, [multiSelect])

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
    () => {
      if (!multiSelect) {
        return buildSubStatusOptions(subStatuses, pendingFilters.subStatusType as SubStatusType | null)
      }
      const selectedTypes = (pendingFilters.subStatusType?.split(',').filter(Boolean) ?? []) as SubStatusType[]
      return selectedTypes.flatMap((type) => buildSubStatusOptions(subStatuses, type))
    },
    [multiSelect, subStatuses, pendingFilters.subStatusType],
  )

  const patch = (fields: Partial<PendingFilters>) =>
    setPendingFilters((p) => ({ ...p, ...fields }))

  const handleMultiSelectChange = (enabled: boolean) => {
    if (!enabled) {
      setPendingFilters((current) => {
        const firstValue = (value: string | null) => value?.split(',').filter(Boolean)[0] ?? null
        const selectedSubStatus = firstValue(
          current.subStatusId && current.closedAction && !current.subStatusId.includes(',')
            ? `${current.subStatusId}::${current.closedAction}`
            : current.subStatusId,
        )
        const [subStatusId, closedAction] = selectedSubStatus?.split('::', 2) ?? []
        return {
          ...current,
          subStatusType: firstValue(current.subStatusType),
          subStatusId: subStatusId ?? null,
          closedAction: closedAction ?? (selectedSubStatus ? current.closedAction : null),
          assignedTo: firstValue(current.assignedTo),
          source: firstValue(current.source),
          campaignName: firstValue(current.campaignName),
          importFileName: firstValue(current.importFileName),
          office: firstValue(current.office),
          country: firstValue(current.country),
          appSource: firstValue(current.appSource),
          appStatus: firstValue(current.appStatus),
          hasApplications: firstValue(current.hasApplications),
          appIntakeMonth: firstValue(current.appIntakeMonth),
          appIntakeYear: firstValue(current.appIntakeYear),
          leadIntakeMonth: firstValue(current.leadIntakeMonth),
          leadIntakeYear: firstValue(current.leadIntakeYear),
          revIntakeMonth: firstValue(current.revIntakeMonth),
          revIntakeYear: firstValue(current.revIntakeYear),
        }
      })
    }
    setMultiSelect(enabled)
  }

  const handleApplyFilters = () => {
    const sp = new URLSearchParams(searchParams.toString())
    const setOrDelete = (key: string, value: string | null | undefined) => {
      if (value) sp.set(key, value)
      else sp.delete(key)
    }

    setOrDelete('tags', pendingFilters.tags.length > 0 ? pendingFilters.tags.join(',') : null)
    setOrDelete('stage', selectedStages.length > 0 ? selectedStages.join(',') : null)
    setOrDelete('subStatusType', pendingFilters.subStatusType)
    setOrDelete(
      'subStatusId',
      multiSelect
        ? selectedSubStatusOptionValue
        : selectedStages.length === 1 && pendingFilters.subStatusType
          ? pendingFilters.subStatusId
          : null,
    )
    setOrDelete('closedAction', multiSelect ? null : pendingFilters.closedAction)
    setOrDelete('assignedTo', pendingFilters.assignedTo && pendingFilters.assignedTo !== 'all' ? pendingFilters.assignedTo : null)
    setOrDelete('source', pendingFilters.source)
    setOrDelete('source', pendingFilters.source)
    setOrDelete('campaignName', pendingFilters.campaignName)
    setOrDelete('importFileName', pendingFilters.importFileName)
    setOrDelete('office', pendingFilters.office)
    setOrDelete('country', pendingFilters.country)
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

    sp.set('page', '1')
    router.push('?' + sp.toString())
    setIsOpen(false)
  }

  const handleClearAll = () => {
    setPendingFilters({ ...EMPTY_FILTERS })
    setMultiSelect(false)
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

        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-3 dark:border-slate-800">
          <Label htmlFor="multi-select-toggle" className={FIELD_LABEL_CLASS}>Multi-select</Label>
          <Switch
            id="multi-select-toggle"
            checked={multiSelect}
            onCheckedChange={handleMultiSelectChange}
          />
        </div>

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
                  {multiSelect ? (
                    <MultiCheckboxFilter
                      value={pendingFilters.subStatusType}
                      options={SUB_STATUS_TYPE_OPTIONS}
                      emptyLabel="Any Status"
                      onChange={(subStatusType) => patch({ subStatusType, subStatusId: null, closedAction: null })}
                    />
                  ) : (
                    <Select
                      value={pendingFilters.subStatusType ?? 'all'}
                      onValueChange={(val) => patch({
                        subStatusType: val === 'all' ? null : val,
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
                  )}
                </div>
              )}

              {selectedStages.length > 0 && (
                <div className="space-y-1.5">
                  <Label className={FIELD_LABEL_CLASS}>Status Type</Label>
                  {multiSelect ? (
                    <MultiCheckboxFilter
                      value={pendingFilters.subStatusType}
                      options={SUB_STATUS_TYPE_OPTIONS}
                      emptyLabel="Any Status"
                      onChange={(subStatusType) => patch({ subStatusType, subStatusId: null, closedAction: null })}
                    />
                  ) : (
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
                  )}
                </div>
              )}

              {selectedStages.length === 1 && pendingFilters.subStatusType && (
                <div className="space-y-1.5">
                  <Label className={FIELD_LABEL_CLASS}>Sub-Status</Label>
                  {multiSelect ? (
                    <MultiCheckboxFilter
                      value={selectedSubStatusOptionValue}
                      options={subStatusOptions.map((option) => ({ value: option.value, label: option.label }))}
                      emptyLabel={subStatusesLoading ? 'Loading…' : 'Any Sub-Status'}
                      disabled={subStatusesLoading}
                      onChange={(value) => patch({ subStatusId: value, closedAction: null })}
                    />
                  ) : (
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
                  )}
                  {!subStatusesLoading && subStatusOptions.length === 0 && (
                    <p className="text-[11px] text-slate-400">No sub-statuses of this type for this stage.</p>
                  )}
                </div>
              )}

              {isAdmin && agents.length > 0 && (
                <div className="space-y-1.5">
                  <Label className={FIELD_LABEL_CLASS}>Assigned Counselor</Label>
                  {multiSelect ? (
                    <MultiCheckboxFilter
                      value={pendingFilters.assignedTo}
                      options={[
                        { value: 'unassigned', label: 'Unassigned' },
                        ...agents.map((agent) => ({ value: agent.userId, label: agent.name })),
                      ]}
                      emptyLabel="Any Team Member"
                      onChange={(assignedTo) => patch({ assignedTo })}
                    />
                  ) : (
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
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Lead Intake</Label>
                <MonthYearSelect
                  month={pendingFilters.leadIntakeMonth}
                  year={pendingFilters.leadIntakeYear}
                  onMonthChange={(v) => patch({ leadIntakeMonth: v })}
                  onYearChange={(v) => patch({ leadIntakeYear: v })}
                  multiSelect={multiSelect}
                />
              </div>

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Lead Source</Label>
                {multiSelect ? (
                  <MultiCheckboxFilter
                    value={pendingFilters.source}
                    options={SOURCES.map((source) => ({ value: source, label: source }))}
                    emptyLabel="Any Source"
                    onChange={(source) => patch({ source })}
                  />
                ) : (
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
                )}
              </div>

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Revenue Intake</Label>
                <MonthYearSelect
                  month={pendingFilters.revIntakeMonth}
                  year={pendingFilters.revIntakeYear}
                  onMonthChange={(v) => patch({ revIntakeMonth: v })}
                  onYearChange={(v) => patch({ revIntakeYear: v })}
                  multiSelect={multiSelect}
                />
              </div>

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Tags</Label>
                {multiSelect ? (
                  <MultiCheckboxFilter
                    value={pendingFilters.tags.join(',')}
                    options={tagOptions}
                    emptyLabel="Any Tags"
                    onChange={(value) => patch({ tags: value?.split(',').filter(Boolean) ?? [] })}
                  />
                ) : (
                  <TagFilter value={pendingFilters.tags} onChange={(tags) => patch({ tags })} />
                )}
              </div>

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Office</Label>
                {multiSelect ? (
                  <MultiCheckboxFilter
                    value={pendingFilters.office}
                    options={[
                      { value: 'unassigned', label: 'No Office' },
                      ...officeOptions,
                    ]}
                    emptyLabel="Any Office"
                    onChange={(office) => patch({ office })}
                  />
                ) : (
                  <Select
                    value={pendingFilters.office ?? 'all'}
                    onValueChange={(val) => patch({ office: val === 'all' ? null : val })}
                  >
                    <SelectTrigger className={FIELD_TRIGGER_CLASS}><SelectValue placeholder="Any Office" /></SelectTrigger>
                    <SelectContent className={DROPDOWN_SCROLL_CLASS}>
                      <SelectItem value="all">Any Office</SelectItem>
                      <SelectItem value="unassigned">No Office</SelectItem>
                      {officeOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Country</Label>
                {multiSelect ? (
                  <MultiCheckboxFilter
                    value={pendingFilters.country}
                    options={[
                      { value: 'unassigned', label: 'No Country' },
                      ...countryOptions.map((country) => ({ value: country, label: country })),
                    ]}
                    emptyLabel="Any Country"
                    onChange={(country) => patch({ country })}
                  />
                ) : (
                  <Select
                    value={pendingFilters.country ?? 'all'}
                    onValueChange={(val) => patch({ country: val === 'all' ? null : val })}
                  >
                    <SelectTrigger className={FIELD_TRIGGER_CLASS}><SelectValue placeholder="Any Country" /></SelectTrigger>
                    <SelectContent className={DROPDOWN_SCROLL_CLASS}>
                      <SelectItem value="all">Any Country</SelectItem>
                      <SelectItem value="unassigned">No Country</SelectItem>
                      {countryOptions.map((country) => (
                        <SelectItem key={country} value={country}>{country}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              <div className="flex gap-3">
                <div className="space-y-1.5 flex-1 w-1/2">
                  <Label className={FIELD_LABEL_CLASS}>Campaign Name</Label>
                  {multiSelect ? (
                    <MultiCheckboxFilter
                      value={pendingFilters.campaignName}
                      options={campaignOptions.map((option) => ({ value: option, label: option }))}
                      emptyLabel="Any Campaign"
                      onChange={(campaignName) => patch({ campaignName })}
                    />
                  ) : (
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
                  )}
                </div>
                <div className="space-y-1.5 flex-1 w-1/2">
                  <Label className={FIELD_LABEL_CLASS}>File Name</Label>
                  {multiSelect ? (
                    <MultiCheckboxFilter
                      value={pendingFilters.importFileName}
                      options={fileOptions.map((option) => ({ value: option, label: option }))}
                      emptyLabel="Any File"
                      onChange={(importFileName) => patch({ importFileName })}
                    />
                  ) : (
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
                  )}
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
                  multiSelect={multiSelect}
                />
              </div>

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Number of Applications</Label>
                {multiSelect ? (
                  <MultiCheckboxFilter
                    value={pendingFilters.hasApplications}
                    options={[
                      { value: 'yes', label: '1 or more' },
                      { value: 'no', label: 'None (0)' },
                    ]}
                    emptyLabel="Any"
                    onChange={(hasApplications) => patch({ hasApplications })}
                  />
                ) : (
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
                )}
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
                {multiSelect ? (
                  <MultiCheckboxFilter
                    value={pendingFilters.appSource}
                    options={[
                      { value: 'direct_uni', label: 'Direct University' },
                      { value: 'partner_portal', label: 'Partner Portal' },
                    ]}
                    emptyLabel="Any Source"
                    onChange={(appSource) => patch({ appSource })}
                  />
                ) : (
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
                )}
              </div>

              <div className="space-y-1.5">
                <Label className={FIELD_LABEL_CLASS}>Application Status</Label>
                {multiSelect ? (
                  <MultiCheckboxFilter
                    value={pendingFilters.appStatus}
                    options={[
                      { value: 'tag', label: 'Tag' },
                      { value: 'new_application', label: 'New Application' },
                      { value: 'intake', label: 'Intake' },
                    ]}
                    emptyLabel="Any Status"
                    onChange={(appStatus) => patch({ appStatus })}
                  />
                ) : (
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
                )}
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
