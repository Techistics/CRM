'use client'

import { Input } from '@/components/ui/input'
import { Calendar as CalendarIcon } from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

interface DateRange {
  from: Date | null
  to: Date | null
}

interface DateOnlyRange {
  from: string | null
  to: string | null
}

interface DateRangePickerProps {
  value: DateRange
  onChange: (range: DateRange) => void
}

export function DateRangePicker({ value, onChange }: DateRangePickerProps) {
  const toDateOnly = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

  const fromDateOnly = (value: string): Date | null => {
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

  const toLocalRange = (range: { from: string | null; to: string | null }): DateRange => ({
    from: range.from ? fromDateOnly(range.from) : null,
    to: range.to ? fromDateOnly(range.to) : null,
  })

  const thisWeek = (): DateOnlyRange => {
    const today = new Date()
    const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate())
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
    return { from: toDateOnly(monday), to: toDateOnly(today) }
  }

  const thisMonth = (): DateOnlyRange => {
    const today = new Date()
    const start = new Date(today.getFullYear(), today.getMonth(), 1)
    return { from: toDateOnly(start), to: toDateOnly(today) }
  }

  const last30Days = (): DateOnlyRange => {
    const today = new Date()
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
    start.setDate(start.getDate() - 29)
    return { from: toDateOnly(start), to: toDateOnly(today) }
  }

  const thisYear = (): DateOnlyRange => {
    const today = new Date()
    const start = new Date(today.getFullYear(), 0, 1)
    return { from: toDateOnly(start), to: toDateOnly(today) }
  }

  const presets = [
    { label: 'This Month', value: 'month', getValue: thisMonth },
    { label: 'Last 30 Days', value: 'last30', getValue: last30Days },
    { label: 'This Week', value: 'week', getValue: thisWeek },
    { label: 'This Year', value: 'year', getValue: thisYear },
    { label: 'All Time', value: 'all', getValue: () => ({ from: null, to: null }) },
  ]

  const getCurrentPreset = () => {
    const from = value.from ? toDateOnly(value.from) : null
    const to = value.to ? toDateOnly(value.to) : null
    for (const p of presets) {
      const pRange = p.getValue()
      if (from === pRange.from && to === pRange.to) return p.value
    }
    return 'custom'
  }

  const formatDisplayDate = (dateOnly: string | null) => {
    if (!dateOnly) return '—'
    const date = fromDateOnly(dateOnly)
    if (!date) return '—'
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex h-8 items-center gap-1.5 rounded-consulty-sm border border-consulty-border-subtle bg-consulty-surface px-2.5 dark:border-consulty-border dark:bg-consulty-surface">
        <Select
          value={getCurrentPreset()}
          onValueChange={(val) => {
            const p = presets.find((x) => x.value === val)
            if (p) onChange(toLocalRange(p.getValue()))
          }}
        >
          <SelectTrigger className="h-7 w-auto min-w-24 border-none bg-transparent px-1 text-crm-xs shadow-none focus:ring-0">
            <SelectValue placeholder="Select period" />
          </SelectTrigger>
          <SelectContent>
            {presets.map((p) => (
              <SelectItem key={p.value} value={p.value} className="text-crm-xs">
                {p.label}
              </SelectItem>
            ))}
            <SelectItem value="custom" disabled className="text-crm-xs">
              Custom Range
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex h-8 items-center gap-1.5 rounded-consulty-sm border border-consulty-border-subtle bg-consulty-surface px-2.5 dark:border-consulty-border dark:bg-consulty-surface">
        <CalendarIcon className="h-3.5 w-3.5 text-consulty-text-muted" />
        <div className="flex items-center gap-1">
          <Input
            type="date"
            className="h-7 w-28 border-none bg-transparent p-0 text-crm-xs focus-visible:ring-0"
            value={value.from ? toDateOnly(value.from) : ''}
            onChange={(e) => {
              const date = e.target.value ? fromDateOnly(e.target.value) : null
              onChange({ ...value, from: date })
            }}
          />
          <span className="text-crm-xs text-consulty-text-muted">–</span>
          <Input
            type="date"
            className="h-7 w-28 border-none bg-transparent p-0 text-crm-xs focus-visible:ring-0"
            value={value.to ? toDateOnly(value.to) : ''}
            onChange={(e) => {
              const date = e.target.value ? fromDateOnly(e.target.value) : null
              onChange({ ...value, to: date })
            }}
          />
        </div>
        <span className="hidden text-crm-xs text-consulty-text-muted lg:inline">
          {formatDisplayDate(value.from ? toDateOnly(value.from) : null)} – {formatDisplayDate(value.to ? toDateOnly(value.to) : null)}
        </span>
      </div>
    </div>
  )
}
