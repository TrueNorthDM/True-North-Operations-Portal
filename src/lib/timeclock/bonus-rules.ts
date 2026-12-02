/**
 * Bonuses (Finance, December 2026): a gift or bonus True North decided to give
 * someone, added to their next invoice (a contractor) or their next pay (a US
 * employee). Never hours.
 *
 *   goes on     one of the person's own periods (a month, or a pay period):
 *               by default their next invoice or pay period, or a later one
 *   due on an   every bonus whose period ends on or before the invoice's own
 *   invoice     and that no other sent invoice carries (one a period sent
 *               late still catches up), as advance installments do
 *   payroll     an employee's bonus is a line of the Payroll summary of the
 *               pay period it goes on
 *   expected    hours x rate + reimbursements + bonuses - advance installments
 *
 * Pure, and safe in the browser.
 */

import { addDays, isWholeMonth, periodContaining, periodLabel, rangeText, type CadenceRules, type Period } from './periods'

const toCents = (n: number) => Math.round(n * 100)
const dollars = (n: number) => `$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** "Bonus BON-2026-001: Christmas gift": the bonus as a line of an invoice. */
export const bonusLine = (number: string, reason: string): string => `Bonus ${number}: ${reason.trim()}`

/** "Bonus BON-2026-002: Year-end bonus, +$250.00": a line of the Payroll summary. */
export const bonusPayrollText = (number: string, reason: string, amount: number): string => `${bonusLine(number, reason)}, +${dollars(amount)}`

/** The tag beside a bonus line on an invoice. */
export const BONUS_TAG = 'From True North'

/**
 * Where a bonus goes by default: an employee's next pay is the pay period
 * holding today; a contractor's next invoice is the period after the last one
 * they sent (or the one holding today when they sent none, or the last one is
 * older than that).
 */
export function defaultBonusPeriod(today: string, rules: CadenceRules, employee: boolean, lastInvoicedEnd: string | null): Period {
  const now = periodContaining(today, rules)
  if (employee || !lastInvoicedEnd) return now
  const next = periodContaining(addDays(lastInvoicedEnd, 1), rules)
  return next.start <= now.start ? next : now
}

/** The default period and the five after it: what "Goes on" offers. */
export function bonusPeriodChoices(first: Period, rules: CadenceRules, n = 6): Period[] {
  const out: Period[] = [first]
  while (out.length < n) out.push(periodContaining(addDays(out[out.length - 1].end, 1), rules))
  return out
}

/** "December 2026 invoice" / "Pay period Dec 20 to Jan 2" (employees: "December 2026 pay" for a month). */
export function bonusGoesOn(p: Pick<Period, 'start' | 'end'>, employee: boolean): string {
  if (employee) return isWholeMonth(p) ? `${periodLabel(p).full} pay` : `Pay period ${rangeText(p.start, p.end)}`
  return `${isWholeMonth(p) ? periodLabel(p).full : rangeText(p.start, p.end)} invoice`
}

/** The form's preview: "Nohemi's December 2026 invoice, +$100.00" or "The pay period Dec 20 to Jan 2, +$100.00 on the Payroll summary". */
export function bonusPreview(first: string, p: Pick<Period, 'start' | 'end'>, employee: boolean, amount: number): string {
  if (employee) return `${isWholeMonth(p) ? `The ${periodLabel(p).full} pay` : `The pay period ${rangeText(p.start, p.end)}`}, +${dollars(amount)} on the Payroll summary`
  return `${first}'s ${bonusGoesOn(p, false)}, +${dollars(amount)}`
}

/** The bell line: "True North added a $100.00 Christmas gift to your December invoice." / "...to your pay for Dec 20 to Jan 2." */
export function bonusBellText(reason: string, amount: number, p: Pick<Period, 'start' | 'end'>, employee: boolean): string {
  const where = employee
    ? `your pay for ${isWholeMonth(p) ? periodLabel(p).full : rangeText(p.start, p.end)}`
    : `your ${isWholeMonth(p) ? periodLabel(p).label : rangeText(p.start, p.end)} invoice`
  return `True North added a ${dollars(amount)} ${reason.trim()} to ${where}.`
}

export interface BonusDueSource { id: number; number: string; reason: string; amount: number; periodEnd: string }
export interface BonusDue { bonusId: number; number: string; reason: string; amount: number; line: string; label: string }

/** The bonuses an invoice for a period carries: due by its end and on no other sent invoice. */
export function bonusesDue(bonuses: readonly BonusDueSource[], period: Pick<Period, 'end'>, taken: ReadonlySet<number>): BonusDue[] {
  return [...bonuses].sort((a, b) => a.periodEnd.localeCompare(b.periodEnd) || a.id - b.id)
    .filter(b => b.periodEnd <= period.end && !taken.has(b.id) && b.amount > 0)
    .map(b => ({ bonusId: b.id, number: b.number, reason: b.reason, amount: b.amount, line: bonusLine(b.number, b.reason), label: bonusLine(b.number, b.reason) }))
}

/** An employee's bonuses on the Payroll summary of a range: those whose pay period ends within it. */
export function payrollBonuses(bonuses: readonly (BonusDueSource & { periodStart: string })[], range: { from: string; to: string }): { bonusId: number; number: string; amount: number; text: string }[] {
  return [...bonuses].sort((a, b) => a.periodEnd.localeCompare(b.periodEnd) || a.id - b.id)
    .filter(b => b.periodEnd >= range.from && b.periodEnd <= range.to)
    .map(b => ({ bonusId: b.id, number: b.number, amount: b.amount, text: bonusPayrollText(b.number, b.reason, b.amount) }))
}

/** Hours x rate + reimbursements + bonuses - advance installments, in cents. */
export function expectedWithBonuses(base: number, reimbursements: number, bonuses: readonly number[], installments: readonly number[]): number {
  return (toCents(base) + toCents(reimbursements) + bonuses.reduce((n, x) => n + toCents(x), 0) - installments.reduce((n, x) => n + toCents(x), 0)) / 100
}

/** Where a bonus is, for its pill. */
export type BonusState = 'waiting' | 'on_invoice' | 'payroll' | 'paid'

export function bonusPill(st: BonusState, invoiceNumber?: string | null): { label: string; tone: 'ok' | 'warn' | 'teal' | 'navy' } {
  if (st === 'waiting') return { label: 'Waiting for the invoice', tone: 'warn' }
  if (st === 'on_invoice') return { label: `On invoice ${invoiceNumber ?? ''}`.trim(), tone: 'navy' }
  if (st === 'payroll') return { label: 'On the payroll summary', tone: 'teal' }
  return { label: 'Paid', tone: 'ok' }
}

/**
 * Where a bonus is: a contractor's waits for an invoice, is on one (sent), or
 * paid with it; an employee's is on the Payroll summary of its pay period, and
 * paid once that period has ended.
 */
export function bonusState(x: { employee: boolean; periodEnd: string; today: string; invoice: { state: string } | null }): BonusState {
  if (x.employee) return x.periodEnd < x.today ? 'paid' : 'payroll'
  if (!x.invoice || x.invoice.state === 'draft') return 'waiting'
  return x.invoice.state === 'paid' ? 'paid' : 'on_invoice'
}

/** Finance or a Super Admin may still change or remove it: no invoice carries it, and an employee's pay period has not ended. */
export const bonusEditable = (x: { employee: boolean; periodEnd: string; today: string; onInvoice: boolean }): boolean =>
  !x.onInvoice && (!x.employee || x.periodEnd >= x.today)

/** What a bonus is for, as typed: required, up to 120 characters. */
export function bonusReason(raw: unknown): string | null {
  const t = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  return t.length >= 2 ? t : null
}
