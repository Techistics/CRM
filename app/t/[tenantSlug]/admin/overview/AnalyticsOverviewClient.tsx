'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter, usePathname, useSearchParams, useParams } from 'next/navigation'
import { Activity, CheckCircle2, TrendingUp, Users } from 'lucide-react'
import { toast } from 'sonner'
import { DashboardShell } from '@/components/consulty-dashboard/ui/dashboard-shell'
import { OverviewHeader } from '@/components/consulty-dashboard/overview-header'
import { MetricCardsGrid, type MetricCardData } from '@/components/consulty-dashboard/metric-card'
import { LeadDistributionCard } from '@/components/consulty-dashboard/lead-distribution-card'
import { PipelineDistributionCard } from '@/components/consulty-dashboard/pipeline-distribution-card'
import { TeamPerformanceTable } from '@/components/consulty-dashboard/team-performance-table'
import { TeamSnapshot } from '@/components/consulty-dashboard/team-snapshot'
import type { AgentStat, ChartWindow, PipelineChartSnapshot } from '@/types/analytics'

function parseLocalDate(dateOnly: string | null): Date | null {
  if (!dateOnly) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOnly)
  if (!match) return null

  const [, yearString, monthString, dayString] = match
  const year = Number(yearString)
  const month = Number(monthString)
  const day = Number(dayString)
  const date = new Date(year, month - 1, day)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null
  }
  return date
}

function formatLocalDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export default function AnalyticsOverviewClient({
  chartByWindow: _chartByWindow,
  overdueRemindersCount: _overdueRemindersCount,
  totalLeads,
  activeCount,
  paidCount,
  cancelledCount,
  newLeadsToday,
  unassignedCount,
  agentStats,
  pipelineValues,
  wonRevenue,
  inProgressCount,
  closedCount,
  conversionRate,
  teamPerformance,
  sparklines,
  trends,
  dateRange,
  agentStageBreakdown,
  unassignedBreakdown = [],
  // Period-filtered breakdowns are no longer used by the cards; still accepted for the page.
  filteredAgentStageBreakdown: _filteredAgentStageBreakdown,
  filteredUnassignedBreakdown: _filteredUnassignedBreakdown = [],
}: {
  chartByWindow: Record<ChartWindow, PipelineChartSnapshot>
  overdueRemindersCount: number
  totalLeads: number
  activeCount: number
  paidCount: number
  cancelledCount: number
  newLeadsToday: number
  unassignedCount: number
  agentStats: AgentStat[]
  pipelineValues: Array<{ currency: string; value: number }>
  wonRevenue: number
  inProgressCount: number
  closedCount: number
  conversionRate: number
  teamPerformance: Array<{
    id: string
    name: string
    email: string
    total_leads: number
    won: number
    conversion_rate: number | null
    last_activity: string | null
  }>
  sparklines?: {
    totalLeads: number[]
    newToday: number[]
    inProgress: number[]
    closed: number[]
  }
  trends?: {
    totalLeads: { value: string; positive: boolean }
    newToday: { value: string; positive: boolean }
    inProgress: { value: string; positive: boolean }
    closed: { value: string; positive: boolean }
  }
  dateRange: { from: string | null; to: string | null }
  agentStageBreakdown?: Array<{
    agentId: string | null
    agentName: string
    totalLeads: number
    stages: Array<{ key: string; label: string; count: number; closedCount?: number }>
  }>
  unassignedBreakdown?: Array<{ key: string; label: string; count: number; closedCount?: number }>
  filteredAgentStageBreakdown?: Array<{
    agentId: string | null
    agentName: string
    totalLeads: number
    stages: Array<{ key: string; label: string; count: number; closedCount?: number }>
  }>
  filteredUnassignedBreakdown?: Array<{ key: string; label: string; count: number; closedCount?: number }>
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const params = useParams()
  const tenantSlug = String(params?.tenantSlug ?? '')
  const safeDateRange = useMemo(
    () => ({
      from: parseLocalDate(dateRange.from),
      to: parseLocalDate(dateRange.to),
    }),
    [dateRange.from, dateRange.to],
  )

  const [exportingPipeline, setExportingPipeline] = useState(false)
  const [exportingAgent, setExportingAgent] = useState(false)
  const [allLeads, setAllLeads] = useState(false)

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(`consulty:dashboard:allLeads:${tenantSlug}`)
      if (stored === '1') setAllLeads(true)
    } catch {
      // ignore unavailable storage
    }
  }, [tenantSlug])

  const setAllLeadsPersisted = (next: boolean) => {
    setAllLeads(next)
    try {
      window.localStorage.setItem(`consulty:dashboard:allLeads:${tenantSlug}`, next ? '1' : '0')
    } catch {
      // ignore unavailable storage
    }
  }

  const toggleAllLeads = () => setAllLeadsPersisted(!allLeads)

  const handleExport = async (type: 'pipeline' | 'agent') => {
    const setLoader = type === 'pipeline' ? setExportingPipeline : setExportingAgent
    setLoader(true)

    try {
      const q = new URLSearchParams()
      if (dateRange.from) q.set('from', dateRange.from)
      if (dateRange.to) q.set('to', dateRange.to)
      q.set('tenantSlug', tenantSlug)

      const url = `/api/reports/${type}-export?${q.toString()}`
      const res = await fetch(url)
      if (!res.ok) throw new Error('Export failed')
      const blob = await res.blob()
      const downloadUrl = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = downloadUrl
      const filename =
        res.headers.get('Content-Disposition')?.split('filename=')[1]?.replace(/"/g, '') ||
        `${type}-report.csv`
      link.setAttribute('download', filename)
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(downloadUrl)
      toast.success(`${type === 'pipeline' ? 'Pipeline' : 'Counselor'} report downloaded`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Export failed'
      toast.error(message)
    } finally {
      setLoader(false)
    }
  }

  const handleRangeChange = (range: { from: Date | null; to: Date | null }) => {
    if (allLeads) setAllLeadsPersisted(false)
    const nextParams = new URLSearchParams(searchParams.toString())
    if (!range.from && !range.to) {
      nextParams.set('from', '')
      nextParams.set('to', '')
    } else {
      if (range.from) nextParams.set('from', formatLocalDate(range.from))
      else nextParams.delete('from')
      if (range.to) nextParams.set('to', formatLocalDate(range.to))
      else nextParams.delete('to')
    }
    router.push(`${pathname}?${nextParams.toString()}`, { scroll: false })
  }

  const activeAgentBreakdown = allLeads ? agentStageBreakdown : _filteredAgentStageBreakdown
  const activeUnassignedBreakdown = allLeads ? unassignedBreakdown : _filteredUnassignedBreakdown

  const breakdown = activeAgentBreakdown ?? []
  const donutUnassignedCount = (activeUnassignedBreakdown ?? []).reduce((sum, b) => sum + b.count, 0)
  const listedTotalLeads = donutUnassignedCount + breakdown.reduce((sum, a) => sum + a.totalLeads, 0)
  const donutTotalLeads = allLeads ? totalLeads : listedTotalLeads
  const unlistedAssigneesCount = Math.max(0, donutTotalLeads - listedTotalLeads)

  const cardBreakdown =
    unlistedAssigneesCount > 0
      ? [
          ...breakdown,
          {
            agentId: null,
            agentName: 'Other / Unlisted',
            totalLeads: unlistedAssigneesCount,
            stages: [],
          },
        ]
      : breakdown
  const comparisonLabel = 'vs previous period'

  // Closed vs open comes from the lead's sub-status (closed_lost), never from the stage key.
  const openStageTotals = new Map<string, { label: string; count: number }>()
  const closedStageTotals = new Map<string, { label: string; count: number }>()
  for (const stage of [
    ...breakdown.flatMap((agent) => agent.stages),
    ...(activeUnassignedBreakdown ?? []),
  ]) {
    const closed = Math.min(stage.count, stage.closedCount ?? 0)
    const open = stage.count - closed
    const bump = (target: Map<string, { label: string; count: number }>, amount: number) => {
      if (amount <= 0) return
      const prev = target.get(stage.key)
      target.set(stage.key, { label: prev?.label ?? stage.label, count: (prev?.count ?? 0) + amount })
    }
    bump(openStageTotals, open)
    bump(closedStageTotals, closed)
  }

  const sumStageTotals = (totals: Map<string, { label: string; count: number }>) =>
    Array.from(totals.values()).reduce((sum, value) => sum + value.count, 0)

  const openStageSum = sumStageTotals(openStageTotals)
  const closedStageSum = sumStageTotals(closedStageTotals)
  const inProgressTotal = allLeads ? inProgressCount : openStageSum
  const closedTotal = allLeads ? closedCount : closedStageSum

  const toPipelineStages = (
    totals: Map<string, { label: string; count: number }>,
    residual: number,
  ) => {
    const stages = Array.from(totals.entries()).map(([key, value]) => ({
      key,
      label: value.label,
      count: value.count,
    }))
    if (residual > 0) {
      stages.push({ key: 'unknown_stage', label: 'Unknown stage', count: residual })
    }
    return stages.sort((a, b) => b.count - a.count)
  }

  const pipelineGroups = [
    { key: 'in_progress', label: 'In Progress', count: inProgressTotal, totals: openStageTotals, stageSum: openStageSum },
    { key: 'closed', label: 'Closed', count: closedTotal, totals: closedStageTotals, stageSum: closedStageSum },
  ].map(({ key, label, count, totals, stageSum }) => ({
    key,
    label,
    count,
    stages: toPipelineStages(totals, Math.max(0, count - stageSum)),
  }))

  const metricCards: MetricCardData[] = [
    {
      label: 'Total Leads',
      value: donutTotalLeads.toLocaleString(),
      trend: trends?.totalLeads.value ?? '+0%',
      positive: trends?.totalLeads.positive ?? true,
      comparison: comparisonLabel,
      icon: Users,
      accent: 'primary',
      sparkData: sparklines?.totalLeads ?? [3, 5, 4, 7, 6, 8, totalLeads],
      colorIndex: 0,
    },
    {
      label: 'New Today',
      value: newLeadsToday.toLocaleString(),
      trend: trends?.newToday.value ?? '+0%',
      positive: trends?.newToday.positive ?? true,
      comparison: 'vs yesterday',
      icon: TrendingUp,
      accent: 'success',
      sparkData: sparklines?.newToday ?? [1, 2, 1, 3, 2, 4, newLeadsToday],
      colorIndex: 1,
    },
    {
      label: 'In Progress',
      value: inProgressCount.toLocaleString(),
      trend: trends?.inProgress.value ?? '+0%',
      positive: trends?.inProgress.positive ?? true,
      comparison: comparisonLabel,
      icon: Activity, // You can change this if you have another icon for In Progress
      accent: 'secondary',
      sparkData: sparklines?.inProgress ?? [5, 4, 6, 3, 5, 4, inProgressCount],
      colorIndex: 2,
    },
    {
      label: 'Closed',
      value: closedCount.toLocaleString(),
      trend: trends?.closed.value ?? '+0%',
      positive: trends?.closed.positive ?? true,
      comparison: comparisonLabel,
      icon: CheckCircle2, // Can be changed as well
      accent: 'danger',
      sparkData: sparklines?.closed ?? [2, 3, 1, 4, 5, 2, closedCount],
      colorIndex: 3,
    },
  ]


  return (
    <DashboardShell>
      <OverviewHeader
        dateRange={safeDateRange}
        onDateRangeChange={handleRangeChange}
        onExport={handleExport}
        exportingPipeline={exportingPipeline}
        exportingAgent={exportingAgent}
        allLeads={allLeads}
        onToggleAllLeads={toggleAllLeads}
      />

      <MetricCardsGrid metrics={metricCards} />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-10">
        <LeadDistributionCard
          unassignedCount={donutUnassignedCount}
          breakdown={cardBreakdown}
          unassignedBreakdown={activeUnassignedBreakdown}
          totalLeads={donutTotalLeads}
          tenantSlug={tenantSlug}
          className="lg:col-span-7"
        />
        <PipelineDistributionCard
          groups={pipelineGroups}
          totalLeads={donutTotalLeads}
          description="All leads by pipeline stage"
          className="lg:col-span-3"
          compact={true}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-4">
        <TeamPerformanceTable
          rows={teamPerformance}
          tenantSlug={tenantSlug}
          className="lg:col-span-3"
        />
        <TeamSnapshot
          counselorCount={agentStats.length}
          pipelineValues={pipelineValues}
          conversionRate={conversionRate}
          className="lg:col-span-1"
        />
      </div>
    </DashboardShell>
  )
}
