/**
 * The payroll summary (owner and Tina, 12 November 2026): the file Tina sends
 * to Rippling each pay period, in the shape she exported from TSheets.
 *
 *   type,hours,fname,lname
 *   REG,72,Tina,Gennette
 *   PTO,8,,
 *
 * One REG row per US employee, and a PTO row right under it when they had
 * paid time off. The hours are what was recorded, never topped up or capped
 * (owner, 12 November 2026): a person short of the expected hours (80 in a pay
 * period, less for someone whose week is shorter than 40 hours) is flagged for
 * Tina to decide, and one over shows the real hours.
 *
 * Plain data only: who is in it and the rows come from payroll-summary-data.ts.
 */

import { addDays, payPeriodStart, PAY_PERIOD_DAYS } from './periods'
import { rangeText, type PeriodKind } from './reports'
import { holidaysBetween, paidHolidays } from './time-off'

/**
 * The period on screen (owner, 12 November 2026): the one holding `at`, the
 * current one when none is chosen, and the arrows step one period back or on.
 * Custom is the From and To days.
 */
export interface PayrollQuery { kind: PeriodKind; at?: string; from?: string; to?: string; ts?: TimesheetFilter }

/**
 * Each person's timesheet in the payroll summary (Tina, 21 December 2026): whether it was
 * submitted, approved, sent back or not submitted yet, for every pay period in the range.
 *   approved   approved (hours approved counts too: payroll reads those hours as approved)
 *   recorded   the Deputy Director's, which needs no approval
 *   waiting    submitted, not approved yet
 *   back       sent back to fix
 *   none       not submitted (or reopened by the person)
 */
export type TimesheetMark = 'approved' | 'recorded' | 'waiting' | 'back' | 'none'
export interface TimesheetCell {
  /** The pay period. */
  from: string
  to: string
  mark: TimesheetMark
  /** When it was approved, submitted or sent back (an instant), for the line under the label. */
  at: string | null
  /** The timesheet to open, when there is one. */
  submissionId: number | null
}
/** The filter above the table: everyone, or the people with a timesheet in that state. */
export type TimesheetFilter = 'none' | 'waiting' | 'back' | 'approved'
export const TIMESHEET_FILTERS: readonly { key: TimesheetFilter; label: string }[] = [
  { key: 'none', label: 'Not submitted' }, { key: 'waiting', label: 'Waiting' }, { key: 'back', label: 'Sent back' }, { key: 'approved', label: 'Approved' },
]

/** The pay periods that touch a range, first to last. */
export function payPeriodsIn(from: string, to: string, anchor: string): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = []
  for (let start = payPeriodStart(from, anchor); start <= to && out.length < 60; start = addDays(start, PAY_PERIOD_DAYS)) out.push({ from: start, to: addDays(start, PAY_PERIOD_DAYS - 1) })
  return out
}

export interface SubmissionFact { id: number; start: string; state: string; submittedAt: string | null; approvedAt: string | null; hoursApprovedAt: string | null }

/** One person's timesheet in each pay period of the range; a period with no timesheet is not submitted. */
export function timesheetCells(periods: readonly { from: string; to: string }[], subs: readonly SubmissionFact[]): TimesheetCell[] {
  return periods.map(p => {
    const s = subs.find(x => x.start === p.from)
    if (!s) return { ...p, mark: 'none' as const, at: null, submissionId: null }
    const [mark, at]: [TimesheetMark, string | null] =
      s.state === 'approved' ? ['approved', s.approvedAt ?? s.hoursApprovedAt]
        : s.state === 'hours_approved' ? ['approved', s.hoursApprovedAt ?? s.approvedAt]
          : s.state === 'recorded' ? ['recorded', s.submittedAt]
            : s.state === 'submitted' ? ['waiting', s.submittedAt]
              // Sent back: the decision's time is kept with the approval's.
              : s.state === 'returned' ? ['back', s.approvedAt ?? s.submittedAt]
                : ['none', null]
    return { ...p, mark, at, submissionId: mark === 'none' ? null : s.id }
  })
}

/** Whether a person's timesheets belong under the filter: any pay period in that state. */
export function inTimesheetFilter(cells: readonly TimesheetCell[], f: TimesheetFilter | undefined): boolean {
  if (!f) return true
  return cells.some(c => (f === 'approved' ? c.mark === 'approved' || c.mark === 'recorded' : c.mark === f))
}

/** The counts for the card and the filter: people with a timesheet in each state; approved means every period is. */
export function timesheetCounts(all: readonly (readonly TimesheetCell[])[]): Record<TimesheetFilter, number> & { people: number } {
  const done = (c: TimesheetCell) => c.mark === 'approved' || c.mark === 'recorded'
  return {
    people: all.length,
    approved: all.filter(cs => cs.length > 0 && cs.every(done)).length,
    waiting: all.filter(cs => cs.some(c => c.mark === 'waiting')).length,
    back: all.filter(cs => cs.some(c => c.mark === 'back')).length,
    none: all.filter(cs => cs.some(c => c.mark === 'none')).length,
  }
}

const ISO = /^\d{4}-\d{2}-\d{2}$/
const day = (v: string | undefined) => (v && ISO.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined)

export function parsePayrollQuery(sp: Record<string, string | undefined>): PayrollQuery {
  const kind = (['month', 'pp', 'quarter', 'custom'] as const).find(k => k === sp.period) ?? 'pp'
  const ts = TIMESHEET_FILTERS.find(f => f.key === sp.ts)?.key
  return { kind, at: day(sp.at), from: day(sp.from), to: day(sp.to), ...(ts ? { ts } : {}) }
}

/** The address of a period: always says which kind, since the default here is not Reports' default. */
export function payrollSearch(q: PayrollQuery): string {
  const p = new URLSearchParams({ period: q.kind })
  if (q.kind === 'custom') {
    if (q.from) p.set('from', q.from)
    if (q.to) p.set('to', q.to)
  } else if (q.at) p.set('at', q.at)
  if (q.ts) p.set('ts', q.ts)
  return p.toString()
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const ymd = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10)

export interface PayrollPeriod {
  from: string
  to: string
  /** "Nov 8 to 21, 2026", "November 2026", "Q4 2026 (Oct to Dec)": the kind is on the switch beside it. */
  label: string
  /** A day in the period before and after, for the arrows; null for Custom. */
  prev: string | null
  next: string | null
}

/** The month, pay period or quarter holding `at` (today when none), or the custom days. */
export function payrollPeriod(q: PayrollQuery, today: string, anchor: string): PayrollPeriod {
  const at = q.at ?? today
  const [y, m] = at.split('-').map(Number)
  if (q.kind === 'custom') {
    const from = q.from && q.to && q.from <= q.to ? q.from : ymd(y, m - 1, 1)
    const to = q.from && q.to && q.from <= q.to ? q.to : at
    return { from, to, label: rangeText(from, to), prev: null, next: null }
  }
  if (q.kind === 'pp') {
    const from = payPeriodStart(at, anchor), to = addDays(from, PAY_PERIOD_DAYS - 1)
    return { from, to, label: rangeText(from, to), prev: addDays(from, -PAY_PERIOD_DAYS), next: addDays(from, PAY_PERIOD_DAYS) }
  }
  if (q.kind === 'quarter') {
    const q0 = Math.floor((m - 1) / 3) * 3
    const from = ymd(y, q0, 1), to = ymd(y, q0 + 3, 0)
    return { from, to, label: `Q${q0 / 3 + 1} ${y} (${MONTHS[q0].slice(0, 3)} to ${MONTHS[q0 + 2].slice(0, 3)})`, prev: ymd(y, q0 - 3, 1), next: ymd(y, q0 + 3, 1) }
  }
  const from = ymd(y, m - 1, 1), to = ymd(y, m, 0)
  return { from, to, label: `${MONTHS[m - 1]} ${y}`, prev: ymd(y, m - 2, 1), next: ymd(y, m, 1) }
}

/** The hours a salaried US employee is paid for each weekday. */
export const DAY_HOURS = 8

/**
 * The hours expected in a range: 8 for every weekday in it, so 80 for a
 * two-week pay period, and the right figure for a month, a quarter or any days.
 */
export function expectedHours(from: string, to: string): number {
  let n = 0
  for (let t = Date.parse(`${from}T00:00:00Z`), end = Date.parse(`${to}T00:00:00Z`); t <= end; t += 86_400_000) {
    const d = new Date(t).getUTCDay()
    if (d !== 0 && d !== 6) n++
  }
  return n * DAY_HOURS
}

export interface PayrollPerson {
  id: string; fullName: string; lastName: string | null
  /** Their week when it is shorter than 40 hours (the Work tab's Weekly hours): Amy's is 32 (Tina, 20 November 2026). */
  weeklyHours?: number | null
  /** Full or part-time (the Work tab's Schedule): part-time employees are not paid the company holidays (Tina, 8 December 2026). */
  schedule?: string | null
}

/** The full week the expected hours are written for. */
export const FULL_WEEK = 40
/** What is expected of one person: the range's hours, in the share their week is of 40. */
export function expectedFor(expected: number, weeklyHours: number | null | undefined): number {
  const w = Number(weeklyHours)
  return w > 0 && w < FULL_WEEK ? Math.round(expected * (w / FULL_WEEK) * 100) / 100 : expected
}

export interface PayrollEntry {
  personId: string
  date: string
  seconds: number
  /** 'pto' for paid time off (Vacation, Sick, Holiday), 'unpaid', or 'work'. */
  sort: 'work' | 'pto' | 'unpaid'
  /** For paid time off: its type as the job names it ("Vacation", "Sick", "Holiday"). */
  ptoType?: string | null
  approved: boolean
}

export interface PayrollLine {
  personId: string
  fname: string
  lname: string
  reg: number
  pto: number
  /**
   * The paid time off by type (owner, 20 November 2026), in the order Vacation,
   * Sick, Holiday, then any other by name: payroll needs to know which it was.
   * Empty when there is none; the hours add up to `pto`.
   */
  ptoTypes: { type: string; hours: number }[]
  /**
   * Company holiday hours (Tina, 8 December 2026): apart from paid time off, so they never count
   * against a PTO balance in Rippling. In the file as their own HOLIDAY row.
   */
  holiday: number
  /** Unpaid time off, in hours: not in the file or the total, shown so payroll knows why hours are short. */
  unpaid: number
  /** Recorded but not approved yet, in hours (work and time off together). */
  pending: number
  /** The hours expected of this person in the range: 80 in a pay period, 64 for a 32-hour week. */
  expected: number
  /** Short of or over their expected hours, REG, PTO and holidays together; 0 when exact. */
  gap: number
}

/** Hours to two decimals, the way TSheets writes them (67.5, 80.75, 11.25). */
export const hoursOf = (seconds: number): number => Math.round((seconds / 3600) * 100) / 100

/**
 * First and last name from the Directory: the last name as kept, and the first
 * name as what comes before it. "Joy Deche" with last name "Deche" is Joy, Deche.
 */
export function splitName(fullName: string, lastName: string | null): { fname: string; lname: string } {
  const full = fullName.replace(/\s+/g, ' ').trim()
  const last = (lastName ?? '').trim()
  if (last && full.toLowerCase().endsWith(` ${last.toLowerCase()}`)) {
    return { fname: full.slice(0, full.length - last.length).trim(), lname: last }
  }
  const cut = full.lastIndexOf(' ')
  return cut < 0 ? { fname: full, lname: last } : { fname: full.slice(0, cut), lname: last || full.slice(cut + 1) }
}

/**
 * Company holidays are paid to full-time US employees (owner, 6 December 2026;
 * Tina, 8 December 2026): each weekday holiday in the range is a Holiday entry
 * of 8 hours, whatever the person's weekly hours, unless a Holiday entry is
 * already on that day. Employees do not work on company holidays. Pure.
 */
export function holidayEntries(people: readonly PayrollPerson[], entries: readonly PayrollEntry[], from: string, to: string): PayrollEntry[] {
  const days = [...holidaysBetween(from, to).keys()].filter(d => { const w = new Date(`${d}T00:00:00Z`).getUTCDay(); return w !== 0 && w !== 6 })
  if (!days.length) return []
  const had = new Set(entries.filter(e => e.sort === 'pto' && (e.ptoType ?? '').trim().toLowerCase() === 'holiday').map(e => `${e.personId}:${e.date}`))
  const out: PayrollEntry[] = []
  for (const p of people) {
    if (!paidHolidays({ contractor: false, schedule: p.schedule })) continue
    const daily = HOLIDAY_SECONDS
    for (const d of days) if (!had.has(`${p.id}:${d}`)) out.push({ personId: p.id, date: d, seconds: daily, sort: 'pto', ptoType: 'Holiday', approved: true })
  }
  return out
}

/** A company holiday is paid 8 hours to every full-time employee (Tina, 8 December 2026). */
export const HOLIDAY_SECONDS = 8 * 3600
/** A Holiday entry: kept apart from paid time off. */
const isHoliday = (e: PayrollEntry) => e.sort === 'pto' && (e.ptoType ?? '').trim().toLowerCase() === 'holiday'

/** One line per person, by first name then last name, everyone shown even with no hours. */
const PTO_ORDER = ['Vacation', 'Sick']
const ptoRank = (t: string) => { const i = PTO_ORDER.indexOf(t); return i < 0 ? PTO_ORDER.length : i }
/** A paid time off entry with no type on record. */
export const PTO_UNNAMED = 'Other'

export function buildPayroll(people: readonly PayrollPerson[], entries: readonly PayrollEntry[], expected: number): PayrollLine[] {
  const sums = new Map<string, { reg: number; pto: number; hol: number; pending: number; unpaid: number; types: Map<string, number> }>()
  for (const e of entries) {
    const s = sums.get(e.personId) ?? { reg: 0, pto: 0, hol: 0, pending: 0, unpaid: 0, types: new Map<string, number>() }
    if (e.sort === 'unpaid') { s.unpaid += e.seconds; sums.set(e.personId, s); continue }
    if (isHoliday(e)) s.hol += e.seconds
    else if (e.sort === 'pto') {
      s.pto += e.seconds
      const type = e.ptoType?.trim() || PTO_UNNAMED
      s.types.set(type, (s.types.get(type) ?? 0) + e.seconds)
    } else s.reg += e.seconds
    if (!e.approved) s.pending += e.seconds
    sums.set(e.personId, s)
  }
  return people.map(p => {
    const s = sums.get(p.id) ?? { reg: 0, pto: 0, hol: 0, pending: 0, unpaid: 0, types: new Map<string, number>() }
    const reg = hoursOf(s.reg), pto = hoursOf(s.pto), holiday = hoursOf(s.hol)
    const ptoTypes = [...s.types].map(([type, seconds]) => ({ type, hours: hoursOf(seconds) })).filter(t => t.hours > 0)
      .sort((x, y) => ptoRank(x.type) - ptoRank(y.type) || x.type.localeCompare(y.type))
    const own = expectedFor(expected, p.weeklyHours)
    return { personId: p.id, ...splitName(p.fullName, p.lastName), reg, pto, ptoTypes, holiday, unpaid: hoursOf(s.unpaid), pending: hoursOf(s.pending), expected: own, gap: Math.round((reg + pto + holiday - own) * 100) / 100 }
  }).sort((a, b) => a.fname.localeCompare(b.fname) || a.lname.localeCompare(b.lname))
}

/** What the check column says: "8 h short of 80", "0.75 h over 80", or nothing. */
export function gapText(gap: number, expected: number): string | null {
  if (gap === 0) return null
  return gap < 0 ? `${-gap} h short of ${expected}` : `${gap} h over ${expected}`
}

/** A CSV cell: quoted only when it has to be. */
const cell = (v: string | number): string => {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/**
 * Tina's file: type, hours, fname, lname as she exported them from TSheets,
 * and a fifth column, pto_type, on the PTO rows (owner, 20 November 2026):
 * one PTO row under the person for each type of paid time off they had. Then
 * advance_deduction and advances on the REG row (owner, December 2026). Company
 * holidays on their own HOLIDAY row, never as PTO (Tina, 8 December 2026).
 */
export function payrollCsv(lines: readonly PayrollLine[], deductions: Readonly<Record<string, PayrollDeductions>> = {}, bonuses: Readonly<Record<string, PayrollBonuses>> = {}): string {
  // Advance deductions (owner, December 2026): on the person's REG row, their total for the range and which
  // installments it is ("ADV-2026-003 (1 of 4); ADV-2026-004 (1 of 1)"), as the page shows them. Empty for no advance.
  // Bonuses (December 2026): the bonus column next to advance_deduction, and which ones ("BON-2026-002: Year-end bonus").
  const out = ['type,hours,fname,lname,pto_type,advance_deduction,bonus,advances,bonuses']
  for (const l of lines) {
    const d = deductions[l.personId], b = bonuses[l.personId]
    out.push(['REG', l.reg, l.fname, l.lname, '', d ? d.amount.toFixed(2) : '', b ? b.amount.toFixed(2) : '', d ? d.items.join('; ') : '', b ? b.items.join('; ') : ''].map(cell).join(','))
    for (const t of l.ptoTypes) out.push(['PTO', t.hours, '', '', t.type, '', '', '', ''].map(cell).join(','))
    if (l.holiday) out.push(['HOLIDAY', l.holiday, '', '', '', '', '', '', ''].map(cell).join(','))
  }
  return out.join('\n') + '\n'
}

/**
 * Advance deductions (owner, December 2026): an employee paid an advance has
 * one installment taken off their pay each pay period. The summary shows each
 * as its own line under the person, with the period's total, for Finance to
 * take off the pay in Rippling. Never hours: REG, PTO and the file stay as they are.
 */
export interface PayrollDeductions {
  lines: string[]
  total: string
  /** The total taken off, in dollars (positive). */
  amount: number
  /** Which installments, for the file: "ADV-2026-003 (1 of 4)". */
  items: string[]
}

export function payrollDeductionsOf(list: readonly { text: string; amount: number; number: string; installment: number; of: number }[]): PayrollDeductions | null {
  if (!list.length) return null
  const cents = list.reduce((n, d) => n + Math.round(d.amount * 100), 0)
  return {
    lines: list.map(d => d.text), amount: cents / 100, items: list.map(d => `${d.number} (${d.installment} of ${d.of})`),
    total: `-$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
  }
}

/**
 * Bonuses (Finance, December 2026): an employee's bonus is its own line under
 * the person on the summary of the pay period it goes on ("Bonus BON-2026-002:
 * Year-end bonus, +$250.00"), with the period's total, for Finance to add to
 * the pay in Rippling. Never hours.
 */
export interface PayrollBonuses { lines: string[]; total: string; amount: number; items: string[] }

export function payrollBonusesOf(list: readonly { text: string; amount: number; number: string }[]): PayrollBonuses | null {
  if (!list.length) return null
  const cents = list.reduce((n, b) => n + Math.round(b.amount * 100), 0)
  return {
    lines: list.map(b => b.text), amount: cents / 100, items: list.map(b => b.text.replace(/^Bonus /, '').replace(/, \+\$[\d,.]+$/, '')),
    total: `+$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
  }
}
