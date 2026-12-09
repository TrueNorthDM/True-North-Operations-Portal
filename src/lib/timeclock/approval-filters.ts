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
/** The choice is remembered per browser, the same for Approvals, Reports and Invoices. */
export const PAID_KEY = 'tn-paid'
export const PAID_OPTIONS = [{ key: '2w', label: 'Every 2 weeks' }, { key: 'mo', label: 'Monthly' }] as const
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

/** Paid that way, and the type picked: whatever the period. */
export function inGroup(r: FilterRow, paid: Paid, who: Who): boolean {
  if (r.cadence !== CADENCE[paid]) return false
  return who === 'all' || (who === 'con') === !!r.contractor
}

/** In the group, and in the period. */
export function inPeriod(r: FilterRow, paid: Paid, who: Who, p: Pick<PickedPeriod, 'start' | 'end'>): boolean {
  return inGroup(r, paid, who) && !!r.day && r.day >= p.start && r.day <= p.end
}
