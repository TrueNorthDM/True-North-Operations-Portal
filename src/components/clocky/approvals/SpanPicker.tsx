'use client'

/**
 * The period of "See all" in Approvals and Invoices (owner, 10 December 2026): this month, the last
 * 3 or 6 months, this year, last year, or two days picked. Kept in the address like the other filters,
 * so Back returns to it.
 */

import { DateField } from '@/components/ui/DateField'
import { DATE_FIELD_CLASS } from '@/lib/ui/fields'
import { Segmented } from '@/components/ui/Segmented'
import { FIELD_LABEL } from '@/lib/ui/type'
import { useUrlState } from '@/lib/ui/url-state'
import { addDays } from '@/lib/timeclock/periods'
import { SPAN_KEYS, SPAN_OPTIONS, spanOf, type Span } from '@/lib/timeclock/approval-filters'

/** Every day of the last few years and the next two months: the days "Pick dates" may keep in the address. */
function urlDays(today: string): string[] {
  if (!today) return ['']
  return ['', ...Array.from({ length: 1260 }, (_, i) => addDays(today, 60 - i))]
}

/** The span picked, its days, and the filter itself. */
export function useSpan(today: string) {
  const [span, setSpan] = useUrlState<Span>('span', 'm1', SPAN_KEYS)
  const days = urlDays(today)
  const [from, setFrom] = useUrlState<string>('from', '', days)
  const [to, setTo] = useUrlState<string>('to', '', days)
  const range = today ? spanOf(span, today, from, to) : null
  const picker = (
    <div className="flex flex-col gap-[5px] min-w-0">
      <span className={FIELD_LABEL}>Period</span>
      <div className="flex flex-wrap items-center gap-2.5">
        <Segmented label="Period" options={SPAN_OPTIONS} value={span} onChange={k => {
          // "Pick dates" opens on the period shown now, to change from there.
          if (k === 'pick' && range && !(from && to)) { setFrom(range.start); setTo(range.end <= today ? range.end : today) }
          setSpan(k)
        }} />
        {span === 'pick' && (
          <span className="inline-flex flex-wrap items-center gap-2">
            <DateField value={from} onChange={setFrom} max={to || today} ariaLabel="From" placeholder="From" className={`${DATE_FIELD_CLASS} w-[160px]`} />
            <span className="text-[13px] text-muted">to</span>
            <DateField value={to} onChange={setTo} min={from || undefined} ariaLabel="To" placeholder="To" className={`${DATE_FIELD_CLASS} w-[160px]`} />
          </span>
        )}
      </div>
    </div>
  )
  return { span, range, picker }
}
