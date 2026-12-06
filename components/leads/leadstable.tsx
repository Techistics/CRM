'use client'

import { memo } from 'react'
import { Loader2 } from 'lucide-react'

import { Checkbox } from '@/components/ui/checkbox'
import { getStageInfo } from '@/constants/pipeline-stages'
import {
  CampaignOfficeBadges,
  LeadAssigneeCell,
  LeadStageBadge,
  LeadSubStatusBadge,
  LeadStatusBadge,
} from '@/components/leads/LeadTableCells'

import { cn } from '@/lib/utils'
import { LeadRow } from '@/types/LeadsDashboard'
import type { StageInfo, LeadsTableProps } from '@/types/leads'

export type { StageInfo, LeadsTableProps }

const LeadTableRow = memo(function LeadTableRow({
  lead,
  isSelected,
  stageInfo,
  assigneeName,
  onToggleSelect,
  onRowClick,
}: {
  lead: LeadRow
  isSelected: boolean
  stageInfo: StageInfo
  assigneeName: string | null
  onToggleSelect: (id: string, checked: boolean) => void
  onRowClick: (id: string) => void
}) {


  return (
    <tr
      onClick={() => onRowClick(lead.id)}
      className={cn(
        'group cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors border-b border-slate-100 dark:border-slate-800',
        isSelected && 'bg-brand-light/50 border-l-2 border-l-brand',
      )}
    >
      <td className="px-3 py-3">
        <Checkbox
          checked={isSelected}
          onCheckedChange={(checked) => onToggleSelect(lead.id, Boolean(checked))}
          aria-label={`Select ${lead.fullName}`}
          onClick={(e) => e.stopPropagation()}
        />
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-1.5">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{lead.fullName}</p>
          {lead.displayId && (
            <span className="text-[10px] font-mono font-semibold px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
              {lead.displayId}
            </span>
          )}
        </div>
        {lead.email && <p className="text-xs text-slate-400 mt-0.5">{lead.email}</p>}
        <div className="flex flex-wrap gap-1 mt-1.5">
          {lead.tags.length > 0 && (
            <>
              {lead.tags.slice(0, 2).map((tag) => (
                <span
                  key={tag.id}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium"
                  style={{ backgroundColor: `${tag.color}20`, color: tag.color, border: `1px solid ${tag.color}40` }}
                >
                  <span className="h-1.5 w-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: tag.color }} />
                  {tag.name}
                </span>
              ))}
              {lead.tags.length > 2 && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs text-muted-foreground bg-muted">
                  +{lead.tags.length - 2}
                </span>
              )}
            </>
          )}
        </div>
      </td>
      <td className="px-4 py-3 text-sm text-slate-600 dark:text-slate-400">{lead.contactNumber ?? '—'}</td>
      <td className="hidden px-4 py-3 text-sm text-slate-600 dark:text-slate-400 md:table-cell">
        <CampaignOfficeBadges
          campaignName={lead.campaignName}
          officeName={lead.officeName ?? null}
          source={lead.source}
        />
      </td>
      <td className="hidden px-4 py-3 text-sm text-slate-600 dark:text-slate-400 lg:table-cell">
        <div className="max-w-[200px] truncate" title={lead.latestLog ?? ''}>
          {lead.latestLog ?? '—'}
        </div>
      </td>
      <td className="hidden px-4 py-3 text-sm text-slate-600 dark:text-slate-400 lg:table-cell">
        {lead.updatedAt ? new Date(lead.updatedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'}
      </td>
      <td className="px-4 py-3 text-center text-sm font-semibold text-slate-700 dark:text-slate-300">
        {lead.applicationCount && lead.applicationCount > 0 ? (
          <div className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-md bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800/50">
            {lead.applicationCount}
          </div>
        ) : (
          <span className="text-slate-400 font-normal">—</span>
        )}
      </td>
      <td className="px-4 py-3">
        <LeadStatusBadge subStatusType={lead.subStatusType} />
      </td>
      <td className="px-4 py-3">
        <LeadStageBadge stage={lead.stage} stageInfo={stageInfo} />
      </td>
      <td className="px-4 py-3">
        <LeadSubStatusBadge
          label={lead.subStatusLabel}
          type={lead.subStatusType}
          closedAction={lead.closedAction}
        />
      </td>

      <td className="hidden px-4 py-3 sm:table-cell">
        <LeadAssigneeCell assignedTo={lead.assignedTo} assigneeName={assigneeName} />
      </td>
    </tr>
  )
})

export function LeadsTable({
  leads,
  loading,
  error,
  totalLeads,
  isAdmin,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  stageInfoMap,
  assigneeNameById,
  onRowClick,
}: LeadsTableProps) {
  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (error) {
    return <div className="text-center py-24 text-destructive">{error}</div>
  }

  if (leads.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-500">
        {totalLeads === 0
          ? isAdmin ? 'No leads yet. Import a CSV to get started.' : 'No leads assigned to you yet.'
          : 'No leads found for this search/page.'}
      </div>
    )
  }

  const selectedAll = leads.every((l) => selectedIds.has(l.id))
  const selectedSome = leads.some((l) => selectedIds.has(l.id))

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f172a] shadow-crm-sm">
      <div className="crm-table-scroll">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700">
            <tr>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 w-8">
                <Checkbox
                  checked={selectedAll ? true : selectedSome ? 'indeterminate' : false}
                  onCheckedChange={(checked) => onToggleSelectAll(Boolean(checked))}
                  aria-label="Select all"
                />
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Name</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Contact</th>
              <th className="hidden px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 md:table-cell">Campaign</th>
              <th className="hidden px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 lg:table-cell">Note/Logs</th>
              <th className="hidden px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 lg:table-cell">Last Activity</th>
              <th className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">Apps</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Status</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Stage</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Sub Status</th>

              <th className="hidden px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 sm:table-cell">Assigned To</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {leads.map((lead) => (
              <LeadTableRow
                key={lead.id}
                lead={lead}
                isSelected={selectedIds.has(lead.id)}
                stageInfo={stageInfoMap.get(lead.stage ?? '') ?? getStageInfo(lead.stage)}
                assigneeName={lead.assignedTo ? assigneeNameById.get(lead.assignedTo) ?? null : null}
                onToggleSelect={onToggleSelect}
                onRowClick={onRowClick}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}