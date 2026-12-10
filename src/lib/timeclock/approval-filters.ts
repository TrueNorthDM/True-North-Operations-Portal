/**
 * The filters of Approvals (Tina, 8 December 2026; mockup "Approvals filters"):
 *
 *   Paid    how the person is paid, every 2 weeks or monthly (Timesheet periods):
 *           picked first, and nothing shows until it is
 *   Period  then which pay period (every 2 weeks) or month (monthly), with arrows;
 *           the one open today unless another is picked
 *   Type    then employees, contractors or both
 *
 * A row belongs to a period by its day (a timesheet or invoice: its period's
 * first day; time off: its first day; else the day it was asked). Pure.
 */

import { addDays, gridPeriod, monthEnd, monthStart, periodLabel, type AnchorChange, type Cadence } from './periods'

export type Paid = '2w' | 'mo'
/** "See all" (owner, 10 December 2026): both schedules in one list, over a period picked below. */
export type PaidOrAll = Paid | 'all'
/** The choice is remembered per browser, the same for Approvals, Reports and Invoices. */
export const PAID_KEY = 'tn-paid'
export const PAID_OPTIONS = [{ key: '2w', label: 'Every 2 weeks' }, { key: 'mo', label: 'Monthly' }] as const
/** Approvals and Invoices also offer "See all" (owner, 10 December 2026); Reports keeps the two. */
export const PAID_OPTIONS_ALL = [...PAID_OPTIONS, { key: 'all', label: 'See all' }] as const

/**
 * The period of "See all" (owner, 10 December 2026): this month, the last 3 or 6 months (this one
 * included), this year, last year, or two days picked. Whole months, so a month is never cut in two.
 */
export type Span = 'm1' | 'm3' | 'm6' | 'y' | 'ly' | 'pick'
export const SPAN_OPTIONS = [
  { key: 'm1', label: 'This month' }, { key: 'm3', label: 'Last 3 months' }, { key: 'm6', label: 'Last 6 months' },
  { key: 'y', label: 'This year' }, { key: 'ly', label: 'Last year' }, { key: 'pick', label: 'Pick dates' },
] as const
export const SPAN_KEYS: readonly Span[] = SPAN_OPTIONS.map(o => o.key)

/** The first day of the month `n` months before the month of `day`. */
function monthsBack(day: string, n: number): string {
  const y = Number(day.slice(0, 4)), m = Number(day.slice(5, 7)) - 1 - n
  const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12
  return `${yy}-${String(mm + 1).padStart(2, '0')}-01`
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayWords = (d: string, year: boolean) => `${MON[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}${year ? `, ${d.slice(0, 4)}` : ''}`
/** "Jun 1 to Nov 30, 2026"; "Dec 1, 2025 to Jan 31, 2026" across two years. */
export function rangeLabel(start: string, end: string): string {
  return `${dayWords(start, start.slice(0, 4) !== end.slice(0, 4))} to ${dayWords(end, true)}`
}

/** The days a span covers, both included. "Pick dates" with a day missing or the two the wrong way round falls back to this month. */
export function spanOf(span: Span, today: string, from = '', to = ''): { start: string; end: string; label: string } {
  const out = (start: string, end: string) => ({ start, end, label: rangeLabel(start, end) })
  const y = today.slice(0, 4)
  switch (span) {
    case 'm3': return out(monthsBack(today, 2), monthEnd(today))
    case 'm6': return out(monthsBack(today, 5), monthEnd(today))
    case 'y': return out(`${y}-01-01`, `${y}-12-31`)
    case 'ly': return out(`${Number(y) - 1}-01-01`, `${Number(y) - 1}-12-31`)
    case 'pick': if (/^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to) return out(from, to); break
  }
  return out(monthStart(today), monthEnd(today))
}
export const WHO_OPTIONS = [{ key: 'all', label: 'Everyone' }, { key: 'emp', label: 'Employees' }, { key: 'con', label: 'Contractors' }] as const
export type Who = 'all' | 'emp' | 'con'
export interface FilterRow { contractor?: boolean; cadence?: Cadence; day?: string }
export interface PickedPeriod { start: string; end: string; label: string; prev: string; next: string }

const CADENCE: Record<Paid, Cadence> = { '2w': 'biweekly', mo: 'monthly' }

/** The pay period (every 2 weeks) or the month (monthly) a day falls in, with the days that step to the one before and after. */
export function periodOfPaid(paid: Paid, day: string, anchors: readonly AnchorChange[]): PickedPeriod {
  const grid = paid === '2w' ? gridPeriod(day, anchors) : null
  const p = grid ?? { start: monthStart(day), end: monthEnd(day) }
  return { start: p.start, end: p.end, label: periodLabel(p).full, prev: addDays(p.start, -1), next: addDays(p.end, 1) }
}

/** Paid that way (or either, with "See all"), and the type picked: whatever the period. */
export function inGroup(r: FilterRow, paid: PaidOrAll, who: Who): boolean {
  if (paid !== 'all' && r.cadence !== CADENCE[paid]) return false
  return who === 'all' || (who === 'con') === !!r.contractor
}

/** In the group, and in the period. */
export function inPeriod(r: FilterRow, paid: PaidOrAll, who: Who, p: Pick<PickedPeriod, 'start' | 'end'>): boolean {
  return inGroup(r, paid, who) && !!r.day && r.day >= p.start && r.day <= p.end
}
