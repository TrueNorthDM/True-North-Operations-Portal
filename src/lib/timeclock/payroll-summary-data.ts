/**
 * Reads the payroll summary (payroll-summary.ts) for a pay period, a month, a
 * quarter or any days, with the same period choice as Reports.
 *
 * Who: Super Admins and Finance (seesAllMoney), the people who run payroll.
 * Whose hours: every US employee (people.employment_type 'us') who is active
 * or has hours in the period, contractors never (owner, 12 November 2026).
 * Which hours: everything recorded except a clock still running, approved or not; what is not
 * approved yet is counted apart so Tina can wait for it.
 */

import type { Access } from '@/lib/access/resolve'
import { allRows, db, loadCatalog, loadClockySettings, loadDirectory } from './clocky-context'
import { teamColour } from '@/lib/directory/team-colour'
import { localDate } from './format'
import { loadRouteSettings, seesAllMoney } from './pay-terms'
import { loadSubmissions } from './clocky-store'
import { buildPayroll, expectedHours, holidayEntries, payPeriodsIn, payrollBonusesOf, payrollDeductionsOf, payrollPeriod, timesheetCells, type PayrollBonuses, type PayrollDeductions, type PayrollEntry, type PayrollLine, type PayrollQuery, type SubmissionFact, type TimesheetCell } from './payroll-summary'
import { loadDeductions } from './advances-data'
import { loadPayrollBonuses } from './bonuses-data'
export type { PayrollQuery }

export interface PayrollPage {
  query: PayrollQuery
  from: string
  to: string
  label: string
  /** A day in the period before and after (null for Custom). */
  prev: string | null
  next: string | null
  /** 8 h a weekday in the range: 80 for a pay period. */
  expected: number
  lines: PayrollLine[]
  /** For the page only, never the file: each person's picture, team and its colour. */
  looks: Record<string, { avatarUrl: string | null; team: string | null; color: string }>
  /** "payroll-summary-2026-10-25-to-2026-11-07" */
  file: string
  /** Advance deductions by person (owner, December 2026): each installment taken off the pay in this range. */
  deductions: Record<string, PayrollDeductions>
  /** Bonuses by person (December 2026): each one on the pay of this range. */
  bonuses: Record<string, PayrollBonuses>
  /** Each person's timesheet in every pay period of the range (Tina, 21 December 2026). */
  timesheets: Record<string, TimesheetCell[]>
  /** The company's time zone, for the dates under the timesheet labels. */
  zone: string
}

/** Timesheet states whose hours count as approved. */
const HOURS_OK = new Set(['hours_approved', 'approved', 'recorded'])

/** Whether this person may open the payroll summary at all. */
export async function canSeePayroll(access: Pick<Access, 'personId' | 'can'>): Promise<boolean> {
  return !!access.personId && seesAllMoney(access, await loadRouteSettings())
}

/**
 * The period on screen (payroll-summary.ts payrollPeriod): the current month,
 * pay period or quarter unless another is chosen, or the days chosen.
 */
export async function loadPayroll(query: PayrollQuery, now = new Date()): Promise<PayrollPage | null> {
  const settings = await loadClockySettings()
  if (!settings.anchor) return null
  const today = localDate(now, settings.companyZone)
  const { from, to, label, prev, next } = payrollPeriod(query, today, settings.anchor)

  const c = db()
  const people = await allRows<{ id: string; full_name: string; last_name: string | null; status: string | null; weekly_hours: number | null; schedule: string | null }>(
    (a, b) => c.from('people').select('id, full_name, last_name, status, weekly_hours, schedule').eq('employment_type', 'us').order('id').range(a, b),
    'People could not be read')
  const ids = people.map(p => p.id)
  const [entries, catalog, subs, dir] = await Promise.all([
    ids.length ? allRows<{ person_id: string; jobcode_id: number | null; entry_date: string; duration_seconds: number; state: string | null }>(
      (a, b) => c.from('tc_entries').select('person_id, jobcode_id, entry_date, duration_seconds, state')
        
        // Leaves out only a clock still running: manual entries and all time off have no start or end.
        .in('person_id', ids).or('ended_at.not.is.null,started_at.is.null').gte('entry_date', from).lte('entry_date', to).order('id').range(a, b),
      'The hours could not be read') : Promise.resolve([]),
    loadCatalog(),
    loadSubmissions(c, ids),
    loadDirectory(),
  ])

  const approvedByTimesheet = (personId: string, date: string) =>
    (subs.get(personId) ?? []).some(s => s.start <= date && s.end >= date && HOURS_OK.has(s.state))
  const rows: PayrollEntry[] = entries.map(e => {
    const job = e.jobcode_id != null ? catalog.jobs.get(e.jobcode_id) : undefined
    const kind = job?.kind
    return {
      personId: e.person_id, date: e.entry_date, seconds: Number(e.duration_seconds) || 0,
      sort: kind === 'pto' ? 'pto' : kind === 'unpaid' ? 'unpaid' : 'work',
      // The type of paid time off is the job's own name, as the person's Time off tab shows it.
      ptoType: kind === 'pto' ? job?.name ?? null : null,
      approved: e.state === 'approved' || e.state === 'locked' || approvedByTimesheet(e.person_id, e.entry_date),
    }
  })
  const withHours = new Set(rows.map(r => r.personId))
  const pool = people.filter(p => p.status === 'active' || withHours.has(p.id))
    .map(p => ({ id: p.id, fullName: p.full_name, lastName: p.last_name, weeklyHours: p.weekly_hours == null ? null : Number(p.weekly_hours), schedule: p.schedule }))

  const expected = expectedHours(from, to)
  // Who reads this page sees everyone's money (canSeePayroll): the advance deductions of the range, by person.
  const byPerson = await loadDeductions(pool.map(p => p.id), { from, to })
  const deductions: PayrollPage['deductions'] = {}
  for (const [id, list] of byPerson) { const d = payrollDeductionsOf(list); if (d) deductions[id] = d }
  const bonusesBy = await loadPayrollBonuses(pool.map(p => p.id), { from, to })
  const bonuses: PayrollPage['bonuses'] = {}
  for (const [id, list] of bonusesBy) { const b = payrollBonusesOf(list); if (b) bonuses[id] = b }
  const looks: PayrollPage['looks'] = {}
  for (const p of pool) {
    const d = dir.people.get(p.id), t = d?.teamId ? dir.teams.get(d.teamId) : undefined
    looks[p.id] = { avatarUrl: d?.avatarUrl ?? null, team: t?.name ?? null, color: teamColour(t?.color, t?.name) }
  }
  // The timesheets of the pay periods in the range: submitted, approved, sent back, or not there yet.
  const periods = payPeriodsIn(from, to, settings.anchor)
  const facts = await loadTimesheetFacts(pool.map(p => p.id), periods)
  const timesheets: PayrollPage['timesheets'] = {}
  for (const p of pool) timesheets[p.id] = timesheetCells(periods, facts.get(p.id) ?? [])
  return {
    looks, timesheets, zone: settings.companyZone,
    query: { ...query, from, to }, from, to, label, prev, next, expected,
    lines: buildPayroll(pool, [...rows, ...holidayEntries(pool, rows, from, to)], expected),
    file: `payroll-summary-${from}-to-${to}`,
    deductions,
    bonuses,
  }
}

/** The pay-period timesheets of these people whose period starts on one of these days. */
async function loadTimesheetFacts(ids: readonly string[], periods: readonly { from: string }[]): Promise<Map<string, SubmissionFact[]>> {
  const out = new Map<string, SubmissionFact[]>()
  if (!ids.length || !periods.length) return out
  const c = db()
  const { data: ps, error } = await c.from('tc_periods').select('id, start_date').eq('kind', 'pay_period').in('start_date', periods.map(p => p.from))
  if (error) throw new Error(`The pay periods could not be read: ${error.message}`)
  const startOf = new Map(((ps ?? []) as { id: number; start_date: string }[]).map(p => [p.id, p.start_date]))
  if (!startOf.size) return out
  const subs = await allRows<{ id: number; person_id: string; period_id: number; state: string; submitted_at: string | null; approved_at: string | null; hours_approved_at: string | null }>(
    (a, b) => c.from('tc_submissions').select('id, person_id, period_id, state, submitted_at, approved_at, hours_approved_at')
      .in('person_id', ids as string[]).in('period_id', [...startOf.keys()]).order('id').range(a, b),
    'The timesheets could not be read')
  for (const x of subs) {
    const start = startOf.get(x.period_id)
    if (!start) continue
    ;(out.get(x.person_id) ?? out.set(x.person_id, []).get(x.person_id)!).push({ id: x.id, start, state: x.state, submittedAt: x.submitted_at, approvedAt: x.approved_at, hoursApprovedAt: x.hours_approved_at })
  }
  return out
}
