/**
 * Advances (owner and Finance, December 2026): money paid to a contractor
 * ahead of their invoice, then taken off their next invoices in installments.
 * Never hours: reports, job codes and the i7 budget read hours only.
 *
 *   installments   equal, in cents; the cents left over go on the last one
 *                  ($100 over 3: $33.33, $33.33, $33.34)
 *   how many       1 to 3 for someone who submits monthly, 1 to 6 for someone
 *                  who submits every 2 weeks (their timesheet cadence)
 *   when           from the first invoice whose period ends after the advance
 *                  was paid, one a period after it (the person's own periods)
 *   due on an      every installment whose period ends on or before the
 *   invoice        invoice's own, not already taken off another invoice sent
 *                  (one a period sent late still catches up)
 *   expected       hours x rate (+ reimbursements) - the installments due
 *
 * Pure, and safe in the browser: the forms show the schedule live with these,
 * and the server decides with the same ones.
 */

import { addDays, cadenceOn, isWholeMonth, periodContaining, periodLabel, rangeText, type Cadence, type CadenceRules, type Period } from './periods'

export type AdvanceState = 'pending' | 'approved' | 'declined' | 'paid'

/** The most installments for a cadence: monthly 3 invoices, every 2 weeks 6. */
export const maxInstallments = (cadence: Cadence): number => (cadence === 'biweekly' ? 6 : 3)

/** The cadence a person submits with on a day. */
export const cadenceOf = (day: string, rules: Pick<CadenceRules, 'changes' | 'fallback'>): Cadence => cadenceOn(day, rules).cadence

/** Whether a number of installments is allowed for this cadence. */
export const installmentsAllowed = (n: number, cadence: Cadence): boolean => Number.isInteger(n) && n >= 1 && n <= maxInstallments(cadence)

const toCents = (n: number) => Math.round(n * 100)

/** Equal installments in dollars, to the cent; the cents left over go on the last one. Empty for a bad count or amount. */
export function splitInstallments(amount: number, n: number): number[] {
  const total = toCents(amount)
  if (!Number.isInteger(n) || n < 1 || !(total > 0)) return []
  const each = Math.floor(total / n)
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? total - each * (n - 1) : each) / 100)
}

/** The first period whose end is after the day the advance was paid, then one after another. */
export function schedulePeriods(paidOn: string, n: number, rules: CadenceRules): Period[] {
  const out: Period[] = []
  let p = periodContaining(paidOn, rules)
  if (p.end <= paidOn) p = periodContaining(addDays(p.end, 1), rules)
  for (let i = 0; i < n && i < 60; i++) {
    out.push(p)
    p = periodContaining(addDays(p.end, 1), rules)
  }
  return out
}

/** "January 2027 invoice", or "Dec 20 to Jan 2 invoice" for a pay period. */
export function periodInvoiceLabel(p: Pick<Period, 'start' | 'end'>): string {
  return `${isWholeMonth(p) ? periodLabel(p).full : rangeText(p.start, p.end)} invoice`
}

/**
 * An employee's installment comes off their pay (owner, December 2026: US
 * employees get advances too, paid through payroll): "Pay period Dec 20 to
 * Jan 2", or "November 2026 pay" for someone paid monthly.
 */
export function periodPayLabel(p: Pick<Period, 'start' | 'end'>): string {
  return isWholeMonth(p) ? `${periodLabel(p).full} pay` : `Pay period ${rangeText(p.start, p.end)}`
}

export interface ScheduleRow {
  /** Which one, from 1. */
  n: number
  /** "January 2027 invoice" */
  label: string
  amount: number
  start: string
  end: string
}

/** The whole plan: each installment, its invoice and its amount. Empty when it cannot be made. */
export function advanceSchedule(amount: number, n: number, paidOn: string, rules: CadenceRules, from: 'invoice' | 'pay' = 'invoice'): ScheduleRow[] {
  const parts = splitInstallments(amount, n)
  if (!parts.length) return []
  const periods = schedulePeriods(paidOn, n, rules)
  const label = from === 'pay' ? periodPayLabel : periodInvoiceLabel
  return parts.map((a, i) => ({ n: i + 1, label: label(periods[i]), amount: a, start: periods[i].start, end: periods[i].end }))
}

/** "Less advance ADV-2026-001 (1 of 3)": the line an installment is on an invoice. */
export const advanceLineText = (number: string, k: number, of: number): string => `Less advance ${number} (${k} of ${of})`

/** How an installment is named on the check: "Advance ADV-2026-001 (1 of 3)". */
export const installmentLabel = (number: string, k: number, of: number): string => `Advance ${number} (${k} of ${of})`

export interface RepayingAdvance {
  id: number
  number: string
  amount: number
  installments: number
  /** The day it was paid; an advance not paid yet is never taken off. */
  paidOn: string | null
}

export interface DueInstallment {
  advanceId: number
  number: string
  /** Which one, from 1. */
  installment: number
  of: number
  /** In dollars, positive: what comes off. */
  amount: number
  /** "Advance ADV-2026-001 (1 of 3)" */
  label: string
  /** "Less advance ADV-2026-001 (1 of 3)" */
  line: string
}

/**
 * The installments to take off an invoice for a period: every one of a paid
 * advance whose period ends on or before this one's end, not already taken
 * off another invoice (`taken`, by advance and installment). Oldest first.
 */
export function installmentsDue(
  advances: readonly RepayingAdvance[],
  rules: CadenceRules,
  period: Pick<Period, 'end'>,
  taken: readonly { advanceId: number; installment: number }[],
): DueInstallment[] {
  const done = new Set(taken.map(t => `${t.advanceId}:${t.installment}`))
  const out: DueInstallment[] = []
  for (const a of [...advances].sort((x, y) => (x.paidOn ?? '').localeCompare(y.paidOn ?? '') || x.id - y.id)) {
    if (!a.paidOn) continue
    const parts = splitInstallments(a.amount, a.installments)
    const periods = schedulePeriods(a.paidOn, parts.length, rules)
    parts.forEach((amount, i) => {
      const k = i + 1
      if (!(amount > 0) || periods[i].end > period.end || done.has(`${a.id}:${k}`)) return
      out.push({ advanceId: a.id, number: a.number, installment: k, of: parts.length, amount, label: installmentLabel(a.number, k, parts.length), line: advanceLineText(a.number, k, parts.length) })
    })
  }
  return out
}

/** What is left to repay: the amount less the installments taken off, never below zero. */
export function leftToRepay(amount: number, repaid: readonly number[]): number {
  return Math.max(0, toCents(amount) - repaid.reduce((n, x) => n + toCents(Math.abs(x)), 0)) / 100
}

/** The total an invoice should come to: hours x rate (+ reimbursements) - the installments due, in cents. */
export function expectedTotal(base: number, reimbursements: number, installments: readonly number[]): number {
  return (toCents(base) + toCents(reimbursements) - installments.reduce((n, x) => n + toCents(x), 0)) / 100
}

/** The pill an advance shows: where it is, for its person and for Finance. */
export function advancePill(a: { state: string; left: number; paidWithInvoice?: boolean }): { label: string; tone: 'ok' | 'warn' | 'bad' | 'neu' | 'teal' | 'navy' } {
  if (a.state === 'pending') return { label: 'Waiting', tone: 'warn' }
  if (a.state === 'declined') return { label: 'Declined', tone: 'bad' }
  if (a.state === 'approved') return { label: a.paidWithInvoice ? 'Paid with invoice' : 'Approved', tone: 'teal' }
  return a.left > 0 ? { label: 'Repaying', tone: 'navy' } : { label: 'Repaid', tone: 'ok' }
}

/** "Repaid over 3 invoices" */
export const repaidOverText = (n: number): string => `${n} invoice${n === 1 ? '' : 's'}`

/** What is wrong with an amount and a number of installments, in the person's words; null when it can be sent. */
export function advanceProblem(amount: number | null, n: number, cadence: Cadence): string | null {
  if (amount == null || !(amount > 0)) return 'Write the amount, like 100 or 250.00.'
  if (!installmentsAllowed(n, cadence)) return cadence === 'biweekly' ? 'Repay it over 1 to 6 invoices.' : 'Repay it over 1 to 3 invoices.'
  // Every installment is at least a dollar: an invoice line of $0.00 repays nothing.
  if (amount < n) return 'Each installment must be at least $1.00. Choose fewer invoices.'
  return null
}

/** The choices for "Repay over": 1 to 3 invoices, or 1 to 6 for someone who submits every 2 weeks. */
export const installmentChoices = (cadence: Cadence): { value: string; label: string }[] =>
  Array.from({ length: maxInstallments(cadence) }, (_, i) => ({ value: String(i + 1), label: i === 0 ? '1 invoice' : `${i + 1} invoices` }))

// ── Employees: taken off the pay (owner, December 2026) ─────────────────────

const dollars = (n: number) => `$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** "Advance deduction ADV-2026-003 (1 of 4): -$75.00": one installment on the payroll summary. */
export const deductionText = (number: string, k: number, of: number, amount: number): string => `Advance deduction ${number} (${k} of ${of}): -${dollars(amount)}`

export interface Deduction { advanceId: number; number: string; installment: number; of: number; amount: number; text: string }

/**
 * The installments an employee's pay takes off in a range of days (a pay
 * period, or a month or quarter on the payroll summary): every one of a paid
 * advance whose period ends within it, one a period. Oldest first. An
 * employee sends no invoice, so nothing else marks one taken: the payroll of
 * its period takes it off.
 */
export function payrollDeductions(advances: readonly RepayingAdvance[], rules: CadenceRules, range: { from: string; to: string }): Deduction[] {
  const out: Deduction[] = []
  for (const a of [...advances].sort((x, y) => (x.paidOn ?? '').localeCompare(y.paidOn ?? '') || x.id - y.id)) {
    if (!a.paidOn) continue
    const parts = splitInstallments(a.amount, a.installments)
    const periods = schedulePeriods(a.paidOn, parts.length, rules)
    parts.forEach((amount, i) => {
      if (!(amount > 0) || periods[i].end < range.from || periods[i].end > range.to) return
      out.push({ advanceId: a.id, number: a.number, installment: i + 1, of: parts.length, amount, text: deductionText(a.number, i + 1, parts.length, amount) })
    })
  }
  return out
}

/** The deductions of a range, added up in cents. */
export const deductionsTotal = (list: readonly Pick<Deduction, 'amount'>[]): number => list.reduce((n, d) => n + toCents(d.amount), 0) / 100

/** An employee's installments already taken off: those whose pay period has ended by `today`. */
export function deductedSoFar(a: RepayingAdvance, rules: CadenceRules, today: string): number[] {
  if (!a.paidOn) return []
  const parts = splitInstallments(a.amount, a.installments)
  const periods = schedulePeriods(a.paidOn, parts.length, rules)
  return parts.filter((_, i) => periods[i].end < today)
}
