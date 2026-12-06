import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { getStageInfo } from '@/constants/pipeline-stages'
import type { StageInfo } from '@/types/leads'

export function CampaignOfficeBadges({
  campaignName,
  officeName,
  formName,
  source,
}: {
  campaignName: string | null
  officeName: string | null
  formName?: string | null
  source?: string | null
}) {
  if (!campaignName && !officeName && !formName && !getLeadSourceLabel(source)) return <span>—</span>

  return (
    <div className="flex flex-wrap items-center gap-1">
      {campaignName && (
        <Badge
          variant="outline"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold bg-violet-50 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-700/50"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-violet-500" />
          {campaignName}
        </Badge>
      )}
      {officeName && (
        <Badge
          variant="outline"
          className="rounded px-1.5 py-0.5 text-xs font-semibold bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-700/50"
        >
          {officeName}
        </Badge>
      )}
      {formName && (
        <Badge
          variant="outline"
          className="rounded px-1 py-0.5 text-[10px] font-medium bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
        >
          {formName}
        </Badge>
      )}
      {source && getLeadSourceLabel(source) && <LeadSourceBadge source={source} />}
    </div>
  )
}

function getLeadSourceLabel(source: string | null | undefined) {
  const value = source?.trim()
  if (!value || value.toLowerCase() === 'csv_import') return null
  if (/^walk[\s_-]*in$/i.test(value)) return 'Walk-in'
  return value.replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export function LeadSourceBadge({ source }: { source: string | null }) {
  const label = getLeadSourceLabel(source)
  if (!label) return null
  return (
    <Badge
      variant="outline"
      className="max-w-[180px] truncate rounded px-1.5 py-0.5 text-xs font-medium bg-cyan-50 dark:bg-cyan-900/30 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-700/50"
      title={label}
    >
      {label}
    </Badge>
  )
}

export function LeadStatusBadge({ subStatusType }: { subStatusType?: string | null }) {
  return subStatusType === 'closed_lost' ? (
    <Badge
      variant="outline"
      className="inline-flex items-center gap-1.5 rounded-md border-transparent px-2 py-1 text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
      Closed
    </Badge>
  ) : (
    <Badge
      variant="outline"
      className="inline-flex items-center gap-1.5 rounded-md border-transparent px-2 py-1 text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
      In Progress
    </Badge>
  )
}

export function LeadSubStatusBadge({
  label,
  type,
  closedAction,
}: {
  label?: string | null
  type?: string | null
  closedAction?: string | null
}) {
  const subStatusLabel = label?.trim()
  const action = closedAction?.trim()
  const fullLabel = action
    ? type === 'in_progress'
      ? action
      : type === 'closed_lost'
        ? `${subStatusLabel || 'Closed Lost'} — ${action}`
        : subStatusLabel
    : subStatusLabel

  if (!fullLabel) return <span className="text-sm text-slate-400">—</span>

  return (
    <Badge
      variant="outline"
      title={fullLabel}
      className="max-w-[220px] rounded-md border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
    >
      <span className="block max-w-[200px] truncate">{fullLabel}</span>
    </Badge>
  )
}

export function LeadStageBadge({
  stage,
  stageInfo,
}: {
  stage: string | null
  stageInfo?: StageInfo
}) {
  const builtIn = getStageInfo(stage)
  const info = stageInfo ?? (
    stage && builtIn.value !== stage
      ? {
          label: stage.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()),
          badgeClasses: 'bg-slate-100 text-slate-700 border-slate-200 shadow-sm',
        }
      : { label: builtIn.label, badgeClasses: builtIn.badgeClasses }
  )
  return (
    <Badge
      variant="outline"
      className={`rounded-full border px-2.5 py-1 text-xs font-medium tracking-wide ${info.badgeClasses}`}
    >
      {info.label}
    </Badge>
  )
}

export function LeadAssigneeCell({
  assignedTo,
  assigneeName,
  unassignedBadge = false,
}: {
  assignedTo: string | null
  assigneeName: string | null
  unassignedBadge?: boolean
}) {
  if (!assignedTo) {
    return unassignedBadge ? (
      <Badge
        variant="outline"
        className="rounded-md border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
      >
        Unassigned
      </Badge>
    ) : (
      <span className="text-sm text-slate-400 italic">Unassigned</span>
    )
  }

  const name = assigneeName ?? 'Unknown'
  return (
    <div className="flex items-center gap-2">
      <Avatar className="h-6 w-6">
        <AvatarFallback className="bg-brand-light text-brand text-xs font-semibold">
          {name.charAt(0).toUpperCase()}
        </AvatarFallback>
      </Avatar>
      <span className="text-sm text-slate-700 dark:text-slate-300">{name}</span>
    </div>
  )
}
