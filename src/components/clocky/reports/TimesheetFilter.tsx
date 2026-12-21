'use client'

/**
 * The payroll summary's timesheet filter (Tina and owner, 21 December 2026): everyone,
 * or only the people whose timesheet is not submitted, waiting, sent back or approved,
 * each with how many. A choice changes the address; the period stays as it is.
 */

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { withViewAs } from '@/components/ViewAsKeeper'
import { Segmented } from '@/components/ui/Segmented'
import { FIELD_LABEL } from '@/lib/ui/type'
import { payrollSearch, TIMESHEET_FILTERS, type PayrollQuery, type TimesheetFilter as Filter } from '@/lib/timeclock/payroll-summary'

export function TimesheetFilter({ query, counts }: { query: PayrollQuery; counts: Record<Filter, number> & { people: number } }) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const pick = (k: Filter | 'all') =>
    startTransition(() => router.replace(withViewAs(`/clocky-hours/reports/payroll?${payrollSearch({ ...query, ts: k === 'all' ? undefined : k })}`), { scroll: false }))
  return (
    <div className="flex flex-col items-start gap-[5px]">
      <span className={FIELD_LABEL}>Timesheet</span>
      <Segmented label="Timesheet" value={query.ts ?? 'all'} onChange={pick}
        options={[{ key: 'all' as const, label: `All ${counts.people}` }, ...TIMESHEET_FILTERS.map(f => ({ key: f.key, label: `${f.label} ${counts[f.key]}` }))]} />
    </div>
  )
}
