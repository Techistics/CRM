import { db } from '@/db'
import { leads, leadReminders, users, tenantMembers, pipelineSubStatuses } from '@/db/schema'
import { eq, count, gte, lte, isNull, and, inArray, sql } from 'drizzle-orm'
import AnalyticsOverviewClient from './AnalyticsOverviewClient'
import { loadChartSnapshotsByWindow } from '@/lib/analytics-pipeline'
import { reconcileOverdueRemindersForTenant } from '@/lib/lead-reminders-sync'
import { requirePermissionSession } from '@/lib/tenant-server'
import { dashboardLeadVisibilityFilter } from '@/lib/dashboard-leads'
import { closedLeadWhere, openLeadWhere } from '@/lib/lead-status'

function parseDateOnly(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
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

function formatDateOnly(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export default async function AdminOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>
}) {
  const { tenant, role } = await requirePermissionSession('analytics.view')
  const { from, to } = await searchParams
  const leadVisibilityFilter = dashboardLeadVisibilityFilter(role === 'PRO')

  let rangeFrom = from && parseDateOnly(from) ? from : null
  let rangeTo = to && parseDateOnly(to) ? to : null
  let startDate: Date | null = null
  let endDate: Date | null = null

  if (rangeFrom) {
    startDate = parseDateOnly(rangeFrom)
  }
  if (rangeTo) {
    endDate = parseDateOnly(rangeTo)
    endDate?.setHours(23, 59, 59, 999)
  }

  // If both are missing (initial load), default to Last 30 Days.
  if (from === undefined && to === undefined) {
    const today = new Date()
    startDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29)
    startDate.setHours(0, 0, 0, 0)
    endDate = new Date(today)
    endDate.setHours(23, 59, 59, 999)
    rangeFrom = formatDateOnly(startDate)
    rangeTo = formatDateOnly(endDate)
  }

  const dateCondition = startDate && endDate
    ? and(gte(leads.createdAt, startDate), lte(leads.createdAt, endDate))
    : startDate
    ? gte(leads.createdAt, startDate)
    : endDate
    ? lte(leads.createdAt, endDate)
    : undefined

  const tScope = and(
    eq(leads.tenantId, tenant.id),
    dateCondition,
    leadVisibilityFilter,
  )

  await reconcileOverdueRemindersForTenant(tenant.id)

  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)

  const [
    overdueRemindersRow,
    byStage,
    newLeadsTodayRow,
    unassignedRow,
    counselorUsers,
    agentStatsRaw,
    valueAggs,
    teamPerformance,
    sparklineRaw,
    prevPeriodStats,
    currPeriodStats,
    chartByWindow,
    activeAgentStageRaw,
    filteredAgentStageRaw,
    totalLeadsRow
  ] = await Promise.all([
    db
      .select({ c: count(leadReminders.id) })
      .from(leadReminders)
      .innerJoin(leads, eq(leadReminders.leadId, leads.id))
      .where(and(
        eq(leadReminders.tenantId, tenant.id),
        eq(leads.tenantId, tenant.id),
        eq(leadReminders.status, 'overdue'),
        leadVisibilityFilter,
      )),
    db
      .select({ stage: leads.primaryStage, total: count(leads.id) })
      .from(leads)
      .where(tScope)
      .groupBy(leads.primaryStage),
    db
      .select({ c: count(leads.id) })
      .from(leads)
      .where(and(
        eq(leads.tenantId, tenant.id),
        gte(leads.createdAt, startOfToday),
        leadVisibilityFilter,
      )),
    db
      .select({ c: count(leads.id) })
      .from(leads)
      .where(and(tScope, isNull(leads.assignedTo))),
    db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(tenantMembers)
      .innerJoin(users, eq(tenantMembers.userId, users.id))
      .where(and(
        eq(tenantMembers.tenantId, tenant.id),
        inArray(tenantMembers.role, role === 'ADMIN' ? ['ADMIN', 'PRO'] : ['PRO']),
      )),
    db
      .select({
        assignedTo: leads.assignedTo,
        total: sql<number>`COUNT(*)::int`,
        paid: sql<number>`COUNT(*) FILTER (WHERE ${leads.primaryStage} = 'paid')::int`,
        cancelled: sql<number>`COUNT(*) FILTER (WHERE ${leads.primaryStage} = 'cancelled')::int`,
        active: sql<number>`COUNT(*) FILTER (WHERE ${leads.primaryStage} NOT IN ('paid', 'cancelled'))::int`,
        totalValue: sql<number>`COALESCE(SUM(${leads.dealValue}), 0)::int`,
      })
      .from(leads)
      .where(tScope)
      .groupBy(leads.assignedTo),
    db
      .select({
        currency: leads.dealCurrency,
        pipelineValue: sql<number>`COALESCE(SUM(${leads.dealValue}) FILTER (WHERE ${leads.primaryStage} NOT IN ('paid', 'cancelled')), 0)`,
        wonRevenue: sql<number>`COALESCE(SUM(${leads.dealValue}) FILTER (WHERE ${leads.primaryStage} = 'paid'), 0)`,
      })
      .from(leads)
      .where(tScope)
      .groupBy(leads.dealCurrency),
    db.execute(sql`
      SELECT
        u.id, u.name, u.email,
        COUNT(leads.id) as total_leads,
        COUNT(leads.id) FILTER (WHERE ${closedLeadWhere(tenant.id)}) as won,
        ROUND(COUNT(leads.id) FILTER (WHERE ${closedLeadWhere(tenant.id)})::numeric / NULLIF(COUNT(leads.id), 0) * 100, 1) as conversion_rate,
        MAX(leads.last_contacted_at) as last_activity
      FROM users u
      INNER JOIN tenant_members tm ON tm.user_id = u.id AND tm.tenant_id = ${tenant.id}
      LEFT JOIN leads ON leads.assigned_to = u.id
        AND leads.tenant_id = ${tenant.id}
        AND ${leadVisibilityFilter}
      GROUP BY u.id, u.name, u.email
      ORDER BY total_leads DESC
    `),
    db.execute(sql`
      SELECT 
        DATE(created_at) as day,
        COUNT(*) FILTER (WHERE tenant_id = ${tenant.id}) as total,
        COUNT(*) FILTER (WHERE tenant_id = ${tenant.id} AND ${closedLeadWhere(tenant.id)}) as closed,
        COUNT(*) FILTER (WHERE tenant_id = ${tenant.id} AND ${openLeadWhere(tenant.id)}) as in_progress
      FROM leads
      WHERE tenant_id = ${tenant.id}
        AND created_at >= NOW() - INTERVAL '7 days'
        AND ${leadVisibilityFilter}
      GROUP BY DATE(created_at)
      ORDER BY day ASC
    `),
    db
      .select({
        totalLeads: sql<number>`COUNT(*)::int`,
        newLeads: sql<number>`COUNT(*)::int`,
        closed: sql<number>`COUNT(*) FILTER (WHERE ${closedLeadWhere(tenant.id)})::int`,
        inProgress: sql<number>`COUNT(*) FILTER (WHERE ${openLeadWhere(tenant.id)})::int`,
      })
      .from(leads)
      .where(and(
        eq(leads.tenantId, tenant.id),
        gte(leads.createdAt, (() => { const d = new Date(); d.setDate(d.getDate() - 60); d.setHours(0,0,0,0); return d })()),
        lte(leads.createdAt, (() => { const d = new Date(); d.setDate(d.getDate() - 30); d.setHours(23,59,59,999); return d })()),
        leadVisibilityFilter,
      )),
    db
      .select({
        totalLeads: sql<number>`COUNT(*)::int`,
        closed: sql<number>`COUNT(*) FILTER (WHERE ${closedLeadWhere(tenant.id)})::int`,
        inProgress: sql<number>`COUNT(*) FILTER (WHERE ${openLeadWhere(tenant.id)})::int`,
      })
      .from(leads)
      .where(and(
        eq(leads.tenantId, tenant.id),
        gte(leads.createdAt, (() => { const d = new Date(); d.setDate(d.getDate() - 30); d.setHours(0,0,0,0); return d })()),
        leadVisibilityFilter,
      )),
    loadChartSnapshotsByWindow(tenant.id, role === 'PRO'),
    db
      .select({
        assignedTo: leads.assignedTo,
        stage: leads.primaryStage,
        count: count(leads.id),
        closedCount: sql<number>`COUNT(*) FILTER (WHERE ${pipelineSubStatuses.type} = 'closed_lost')::int`,
      })
      .from(leads)
      .leftJoin(pipelineSubStatuses, eq(leads.subStatusId, pipelineSubStatuses.id))
      .where(and(eq(leads.tenantId, tenant.id), leadVisibilityFilter))
      .groupBy(leads.assignedTo, leads.primaryStage),
    db
      .select({
        assignedTo: leads.assignedTo,
        stage: leads.primaryStage,
        count: count(leads.id),
        closedCount: sql<number>`COUNT(*) FILTER (WHERE ${pipelineSubStatuses.type} = 'closed_lost')::int`,
      })
      .from(leads)
      .leftJoin(pipelineSubStatuses, eq(leads.subStatusId, pipelineSubStatuses.id))
      .where(tScope)
      .groupBy(leads.assignedTo, leads.primaryStage),
    db
      .select({
        total: sql<number>`COUNT(*)::int`,
        closed: sql<number>`COUNT(*) FILTER (WHERE ${closedLeadWhere(tenant.id)})::int`,
      })
      .from(leads)
      .where(and(eq(leads.tenantId, tenant.id), isNull(leads.deletedAt))),
  ])

  const overdueRemindersCount = Number(overdueRemindersRow[0]?.c ?? 0)
  const totalLeadsCount = Number(totalLeadsRow[0]?.total ?? 0)
  const closedLeadsCount = Number(totalLeadsRow[0]?.closed ?? 0)
  const inProgressLeadsCount = totalLeadsCount - closedLeadsCount
  const totalLeads = byStage.reduce((sum, s) => sum + Number(s.total), 0)
  const newLeadsToday = Number(newLeadsTodayRow[0]?.c ?? 0)
  const unassignedCount = Number(unassignedRow[0]?.c ?? 0)

  const agentStats = counselorUsers.map(agent => {
    const stats = agentStatsRaw.find(s => s.assignedTo === agent.id)
    return { ...agent, total: stats?.total ?? 0, paid: stats?.paid ?? 0, cancelled: stats?.cancelled ?? 0, active: stats?.active ?? 0, totalValue: stats?.totalValue ?? 0 }
  })

  const paidCount = Number(byStage.find((b) => b.stage === 'paid')?.total ?? 0)
  const cancelledCount = Number(byStage.find((b) => b.stage === 'cancelled')?.total ?? 0)
  const activeCount = totalLeads - paidCount - cancelledCount
  const conversionRate = totalLeads > 0 ? Math.round((paidCount / totalLeads) * 100) : 0

  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (6 - i))
    d.setHours(0, 0, 0, 0)
    return d
  })

  const sparkRows = (sparklineRaw.rows ?? []) as Array<{ day: string; total: number; closed: number; in_progress: number }>
  const buildSpark = (key: 'total' | 'closed' | 'in_progress') =>
    last7Days.map((d) => {
      const dateStr = d.toISOString().split('T')[0]
      const row = sparkRows.find((r) => String(r.day).startsWith(dateStr))
      return Number(row?.[key] ?? 0)
    })

  const calcTrend = (curr: number, prev: number): { value: string; positive: boolean } => {
    if (prev === 0) return curr > 0 ? { value: '+100%', positive: true } : { value: '0%', positive: true }
    const pct = Math.round(((curr - prev) / prev) * 100)
    return { value: `${pct >= 0 ? '+' : ''}${pct}%`, positive: pct >= 0 }
  }

  const trends = {
    totalLeads: calcTrend(Number(currPeriodStats[0]?.totalLeads ?? 0), Number(prevPeriodStats[0]?.totalLeads ?? 0)),
    newToday: calcTrend(newLeadsToday, Math.round(Number(prevPeriodStats[0]?.newLeads ?? 0) / 30)),
    closed: calcTrend(Number(currPeriodStats[0]?.closed ?? 0), Number(prevPeriodStats[0]?.closed ?? 0)),
    inProgress: calcTrend(Number(currPeriodStats[0]?.inProgress ?? 0), Number(prevPeriodStats[0]?.inProgress ?? 0)),
  }

  const sparklines = {
    totalLeads: buildSpark('total'),
    newToday: last7Days.map((d) => {
      const dateStr = d.toISOString().split('T')[0]
      const row = sparkRows.find((r) => String(r.day).startsWith(dateStr))
      return Number(row?.total ?? 0)
    }),
    closed: buildSpark('closed'),
    inProgress: buildSpark('in_progress'),
  }

  const stageLookup = new Map(chartByWindow.week.stageData.map(s => [s.value, s.label]))
  
  type StageCounts = Record<string, { count: number; closedCount: number }>
  const bumpStage = (map: StageCounts, stage: string, count: number, closedCount: number) => {
    const prev = map[stage] ?? { count: 0, closedCount: 0 }
    map[stage] = { count: prev.count + count, closedCount: prev.closedCount + closedCount }
  }
  const toStageBreakdown = (stages: StageCounts) =>
    Object.entries(stages).map(([key, v]) => ({
      key,
      label: stageLookup.get(key) || key,
      count: v.count,
      closedCount: v.closedCount,
    })).sort((a, b) => b.count - a.count)

  const agentBreakdownMap = new Map<string, { agentId: string, agentName: string, totalLeads: number, stages: StageCounts }>()

  for (const agent of counselorUsers) {
    agentBreakdownMap.set(agent.id, {
      agentId: agent.id,
      agentName: agent.name || 'Unknown',
      totalLeads: 0,
      stages: {}
    })
  }

  const unassignedStages: StageCounts = {}

  for (const row of activeAgentStageRaw) {
    const c = Number(row.count)
    if (c === 0) continue
    const closed = Number(row.closedCount ?? 0)

    if (!row.assignedTo) {
      bumpStage(unassignedStages, row.stage, c, closed)
      continue
    }

    const mapItem = agentBreakdownMap.get(row.assignedTo)
    if (mapItem) {
      mapItem.totalLeads += c
      bumpStage(mapItem.stages, row.stage, c, closed)
    }
  }

  const unassignedBreakdown = toStageBreakdown(unassignedStages)

  const agentStageBreakdown = Array.from(agentBreakdownMap.values())
    .filter(item => item.totalLeads > 0)
    .map(item => ({
      agentId: item.agentId,
      agentName: item.agentName,
      totalLeads: item.totalLeads,
      stages: toStageBreakdown(item.stages),
    }))

  const filteredAgentBreakdownMap = new Map<string, { agentId: string, agentName: string, totalLeads: number, stages: StageCounts }>()
  for (const agent of counselorUsers) {
    filteredAgentBreakdownMap.set(agent.id, {
      agentId: agent.id,
      agentName: agent.name || 'Unknown',
      totalLeads: 0,
      stages: {}
    })
  }

  const filteredUnassignedStages: StageCounts = {}

  for (const row of filteredAgentStageRaw) {
    const c = Number(row.count)
    if (c === 0) continue
    const closed = Number(row.closedCount ?? 0)

    if (!row.assignedTo) {
      bumpStage(filteredUnassignedStages, row.stage, c, closed)
      continue
    }

    const mapItem = filteredAgentBreakdownMap.get(row.assignedTo)
    if (mapItem) {
      mapItem.totalLeads += c
      bumpStage(mapItem.stages, row.stage, c, closed)
    }
  }

  const filteredUnassignedBreakdown = toStageBreakdown(filteredUnassignedStages)

  const filteredAgentStageBreakdown = Array.from(filteredAgentBreakdownMap.values())
    .filter(item => item.totalLeads > 0)
    .map(item => ({
      agentId: item.agentId,
      agentName: item.agentName,
      totalLeads: item.totalLeads,
      stages: toStageBreakdown(item.stages),
    }))

  return (
    <AnalyticsOverviewClient
      chartByWindow={chartByWindow}
      overdueRemindersCount={overdueRemindersCount}
      totalLeads={totalLeadsCount}
      activeCount={activeCount}
      paidCount={paidCount}
      cancelledCount={cancelledCount}
      newLeadsToday={newLeadsToday}
      unassignedCount={unassignedCount}
      closedCount={closedLeadsCount}
      inProgressCount={inProgressLeadsCount}
      agentStats={agentStats}
      pipelineValues={valueAggs.map(({ currency, pipelineValue }) => ({
        currency,
        value: Number(pipelineValue),
      }))}
      wonRevenue={Number(valueAggs[0]?.wonRevenue ?? 0)}
      conversionRate={conversionRate}
      teamPerformance={teamPerformance.rows as any}
      sparklines={sparklines}
      trends={trends}
      dateRange={{ from: rangeFrom, to: rangeTo }}
      agentStageBreakdown={agentStageBreakdown}
      unassignedBreakdown={unassignedBreakdown}
      filteredAgentStageBreakdown={filteredAgentStageBreakdown}
      filteredUnassignedBreakdown={filteredUnassignedBreakdown}
    />
  )
}
