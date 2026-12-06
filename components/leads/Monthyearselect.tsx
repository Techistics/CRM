'use client'

import { ChevronDown, Check } from 'lucide-react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { MONTH_NAMES, yearOptions } from '@/types/LeadsDashboard'

const TRIGGER_BASE_CLASS =
  'flex h-10 w-full items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-800 dark:text-slate-100 ring-offset-background placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 disabled:cursor-not-allowed disabled:opacity-50 [&>span]:line-clamp-1 transition-all'

const TRIGGER_CLASS =
  'w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 hover:bg-slate-100/80 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 text-sm font-medium'

const CONTENT_CLASS =
  'z-50 max-h-[280px] min-w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5 text-slate-900 dark:text-slate-100 shadow-xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2'

const ITEM_CLASS =
  'relative flex w-full cursor-pointer select-none items-center rounded-lg py-2 pl-8 pr-2 text-sm text-slate-700 dark:text-slate-200 outline-none transition-colors hover:bg-slate-100/80 focus:bg-slate-100 focus:text-slate-900 dark:focus:bg-slate-800 dark:focus:text-slate-100 data-[disabled]:pointer-events-none data-[disabled]:opacity-50 font-medium'

const SELECTED_ITEM_CLASS = 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'

function IntakeDropdown({
  value,
  onChange,
  options,
  placeholder,
  emptyLabel,
  multiSelect,
}: {
  value: string | null
  onChange: (value: string | null) => void
  options: { value: string; label: string }[]
  placeholder: string
  emptyLabel: string
  multiSelect: boolean
}) {
  const selected = Array.from(new Set(value?.split(',').map((item) => item.trim()).filter(Boolean) ?? []))
  const label = selected.length > 2
    ? `${selected.length} selected`
    : selected.map((item) => options.find((option) => option.value === item)?.label ?? item).join(', ')

  const toggleOption = (option: string) => {
    if (!multiSelect) {
      onChange(option === 'all' ? null : option)
      return
    }

    if (option === 'all') {
      onChange(null)
      return
    }

    const next = selected.includes(option)
      ? selected.filter((item) => item !== option)
      : [...selected, option]
    onChange(next.length > 0 ? next.join(',') : null)
  }

  const renderItem = (itemValue: string, itemLabel: string, checked: boolean) => (
    <DropdownMenuItem
      key={itemValue}
      onSelect={(event) => {
        if (multiSelect) event.preventDefault()
        toggleOption(itemValue)
      }}
      className={`${ITEM_CLASS} ${checked ? SELECTED_ITEM_CLASS : ''}`}
    >
      <span className="absolute left-2.5 flex h-3.5 w-3.5 items-center justify-center">
        {checked && <Check className="h-4 w-4 text-blue-600 dark:text-blue-400" />}
      </span>
      {itemLabel}
    </DropdownMenuItem>
  )

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={cn(TRIGGER_BASE_CLASS, TRIGGER_CLASS)}>
          <span className="line-clamp-1">{label || placeholder}</span>
          <ChevronDown className="ml-2 h-4 w-4 shrink-0 text-slate-400 opacity-80 dark:text-slate-400" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={4} className={CONTENT_CLASS}>
        {renderItem('all', emptyLabel, selected.length === 0)}
        {options.map((option) =>
          renderItem(option.value, option.label, selected.includes(option.value)),
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function MonthYearSelect({
  month,
  year,
  onMonthChange,
  onYearChange,
  multiSelect = false,
}: {
  month: string | null
  year: string | null
  onMonthChange: (v: string | null) => void
  onYearChange: (v: string | null) => void
  multiSelect?: boolean
}) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <IntakeDropdown
        value={month}
        onChange={onMonthChange}
        options={MONTH_NAMES.map((name, index) => ({ value: String(index + 1), label: name }))}
        placeholder="Month"
        emptyLabel="Any Month"
        multiSelect={multiSelect}
      />
      <IntakeDropdown
        value={year}
        onChange={onYearChange}
        options={yearOptions().map((option) => ({ value: String(option), label: String(option) }))}
        placeholder="Year"
        emptyLabel="Any Year"
        multiSelect={multiSelect}
      />
    </div>
  )
}
