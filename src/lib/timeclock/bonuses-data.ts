/**
 * Bonuses (Finance, December 2026) as their viewer may see them, and the ones
 * an invoice carries. The rules are bonus-rules.ts.
 *
 *   Requests > Bonuses   each person their own; Super Admins and Finance
 *                        everyone's, and they record, change and remove them
 *   Invoices             the bonuses due on an invoice for a period
 *                        (bonusesOnInvoice), and which invoice carries each
 *   Payroll summary      an employee's bonuses in a range (loadPayrollBonuses)
 *
 * Money (owner, 5 November 2026): shown only to the person, Super Admins
 * (ck-money) and Finance (pay-terms.ts seesMoney). Every read goes through the
 * privileged client after that check. Not a "use server" file.
 */

import type { Access } from '@/lib/access/resolve'
import { createAdminClient } from '@/lib/supabase/admin'
import { teamColour } from '@/lib/directory/team-colour'
import { allRows, loadDirectory, type Directory } from './clocky-context'
import { dateLabel, initials as initialsOf, localDate } from './format'
import { usd } from './invoice-doc'
import { isFinance, loadRouteSettings, loadRoutes, seesAllMoney, MONEY_KEY } from './pay-terms'
import { loadRepayRules } from './advances-data'
import type { CadenceRules } from './periods'
import { bonusEditable, bonusGoesOn, bonusPill, bonusState, bonusesDue, payrollBonuses, type BonusDue } from './bonus-rules'

export const BON_COLS = 'id, number, person_id, amount, reason, approved_by, recorded_by, recorded_at, period_start, period_end, removed_at'

export type BonRow = {
  id: number; number: string; person_id: string; amount: number; reason: string; approved_by: string | null; recorded_by: string | null
  recorded_at: string; period_start: string; period_end: string; removed_at: string | null
}

/** Which invoice carries a bonus. */
export interface BonusLineOn { bonusId: number; invoiceId: number; number: string; state: string; paidOn?: string | null }

const c = () => createAdminClient()

/** Every invoice line of these bonuses, with its invoice's number and state (a sent-back one, draft, included). */
export async function loadBonusLines(bonusIds: readonly number[]): Promise<BonusLineOn[]> {
  if (!bonusIds.length) return []
  const rows = await allRows<{ bonus_id: number | null; invoice_id: number; invoices: { number: string; state: string; paid_on: string | null } | null }>(
    (a, b) => c().from('invoice_lines').select('bonus_id, invoice_id, invoices(number, state, paid_on)').eq('kind', 'bonus').in('bonus_id', [...bonusIds]).order('id').range(a, b),
    'The bonuses on invoices could not be read')
  return rows.filter(r => r.bonus_id != null && r.invoices).map(r => ({ bonusId: r.bonus_id!, invoiceId: r.invoice_id, number: r.invoices!.number, state: r.invoices!.state, paidOn: r.invoices!.paid_on }))
}

/** The line that places a bonus: a sent one first (waiting, approved or paid), else a sent-back one. */
const placed = (lines: readonly BonusLineOn[], id: number): BonusLineOn | null =>
  lines.find(l => l.bonusId === id && l.state !== 'draft') ?? lines.find(l => l.bonusId === id) ?? null

/**
 * The bonuses an invoice for this person and period carries: due by its end
 * and on no other sent invoice (bonus-rules.ts bonusesDue). `invoiceId`: the
 * invoice sent again, whose own lines do not count. Throws when it cannot be
 * read: an invoice is never sent without its bonuses.
 */
export async function bonusesOnInvoice(personId: string, period: { start: string; end: string }, invoiceId?: number | null): Promise<BonusDue[]> {
  const { data, error } = await c().from('bonuses').select(BON_COLS).eq('person_id', personId).is('removed_at', null)
  if (error) throw new Error(`Bonuses could not be read: ${error.message}`)
  const rows = (data ?? []) as BonRow[]
  if (!rows.length) return []
  const lines = await loadBonusLines(rows.map(r => r.id))
  const taken = new Set(lines.filter(l => l.state !== 'draft' && l.invoiceId !== invoiceId).map(l => l.bonusId))
  return bonusesDue(rows.map(r => ({ id: r.id, number: r.number, reason: r.reason, amount: Number(r.amount), periodEnd: r.period_end })), period, taken)
}

/** An employee's bonuses on the Payroll summary of a range, by person. Money: after the caller's check. */
export async function loadPayrollBonuses(personIds: readonly string[], range: { from: string; to: string }): Promise<Map<string, ReturnType<typeof payrollBonuses>>> {
  const out = new Map<string, ReturnType<typeof payrollBonuses>>()
  if (!personIds.length) return out
  const rows = await allRows<BonRow>((a, b) => c().from('bonuses').select(BON_COLS).in('person_id', [...personIds]).is('removed_at', null)
    .gte('period_end', range.from).lte('period_end', range.to).order('id').range(a, b), 'Bonuses could not be read')
  for (const id of new Set(rows.map(r => r.person_id))) {
    const list = payrollBonuses(rows.filter(r => r.person_id === id).map(r => ({ id: r.id, number: r.number, reason: r.reason, amount: Number(r.amount), periodStart: r.period_start, periodEnd: r.period_end })), range)
    if (list.length) out.set(id, list)
  }
  return out
}

// ── The views ───────────────────────────────────────────────────────────────

export interface BonusView {
  id: number
  number: string
  reason: string
  personId: string
  who: { name: string; initials: string; team: string | null; color: string }
  approvedBy: string
  amount: string
  value: number
  /** "December 2026 invoice", "Pay period Dec 20 to Jan 2" */
  goesOn: string
  st: { label: string; tone: 'ok' | 'warn' | 'teal' | 'navy' }
  /** Finance and Super Admins may still change or remove it. */
  editable: boolean
  employee: boolean
  periodStart: string
  periodEnd: string
  recordedAt: string
  /** Home: when it was done (paid), for the 30 days it stays. */
  doneOn: string | null
}

/** The rows. Pure but for the names. */
export function buildBonusViews(x: { rows: readonly BonRow[]; lines: readonly BonusLineOn[]; employees: ReadonlySet<string>; dir: Pick<Directory, 'nameOf' | 'people' | 'teams'>; today: string; canEdit: boolean }): BonusView[] {
  return x.rows.map(b => {
    const employee = x.employees.has(b.person_id)
    const line = placed(x.lines, b.id)
    const st = bonusState({ employee, periodEnd: b.period_end, today: x.today, invoice: line ? { state: line.state } : null })
    const p = x.dir.people.get(b.person_id), t = p?.teamId ? x.dir.teams.get(p.teamId) : undefined
    const name = x.dir.nameOf(b.person_id)
    return {
      id: b.id, number: b.number, reason: b.reason, personId: b.person_id,
      who: { name, initials: initialsOf(name), team: t?.name ?? null, color: teamColour(t?.color, t?.name) },
      approvedBy: x.dir.nameOf(b.approved_by), amount: `+${usd(Number(b.amount))}`, value: Number(b.amount),
      goesOn: bonusGoesOn({ start: b.period_start, end: b.period_end }, employee), st: bonusPill(st, line?.number),
      editable: x.canEdit && bonusEditable({ employee, periodEnd: b.period_end, today: x.today, onInvoice: !!line }),
      employee, periodStart: b.period_start, periodEnd: b.period_end, recordedAt: b.recorded_at,
      doneOn: st === 'paid' ? (employee ? b.period_end : line?.paidOn ?? x.today) : null,
    }
  })
}

export interface BonusRecordData {
  /** Contractors and US employees, with how they are paid. */
  people: { value: string; label: string; employee: boolean }[]
  approvers: { value: string; label: string }[]
  defaultApprover: string | null
  /** Each person's period rules and the end of the last invoice they sent, for "Goes on". */
  rules: Record<string, CadenceRules>
  lastInvoiced: Record<string, string | null>
}

export interface BonusesPage {
  me: string
  rows: BonusView[]
  /** Finance and Super Admins: everyone's, and Record a bonus. Null for the rest. */
  everyone: BonusView[] | null
  today: string
  record: BonusRecordData | null
}

/** The page for this viewer; null for a login linked to nobody. */
export async function loadBonusesPage(v: Pick<Access, 'personId' | 'can'>, zone: string, now = new Date()): Promise<BonusesPage | null> {
  if (!v.personId) return null
  const me = v.personId
  const [dir, settings] = await Promise.all([loadDirectory(), loadRouteSettings()])
  const seesAll = seesAllMoney(v, settings)
  const canRecord = seesAll && (isFinance(v, settings) || v.can(MONEY_KEY))
  const loaded = await allRows<BonRow>((a, b) => {
    const q = c().from('bonuses').select(BON_COLS).is('removed_at', null)
    return (seesAll ? q : q.eq('person_id', me)).order('recorded_at', { ascending: false }).order('id', { ascending: false }).range(a, b)
  }, 'Bonuses could not be read')
  const today = localDate(now, zone)
  const routes = await loadRoutes()
  const employees = new Set([...routes.values()].filter(r => !r.isContractor).map(r => r.personId))
  const lines = await loadBonusLines(loaded.map(b => b.id))
  const build = (rows: BonRow[], edit: boolean) => buildBonusViews({ rows, lines, employees, dir, today, canEdit: edit })
  let record: BonusRecordData | null = null
  if (canRecord) {
    const staff = [...routes.values()].filter(r => dir.people.get(r.personId)?.active && r.personId !== me).map(r => r.personId)
    const { data: admins, error } = await c().from('people').select('id').eq('status', 'active').in('access_level', ['admin', 'super_admin'])
    if (error) throw new Error(`Approvers could not be read: ${error.message}`)
    const rules = await loadRepayRules(staff)
    const lastInvoiced: Record<string, string | null> = {}
    const contractors = staff.filter(id => !employees.has(id))
    for (let i = 0; i < contractors.length; i += 200) {
      const { data: invs, error: iErr } = await c().from('invoices').select('person_id, period_end').in('person_id', contractors.slice(i, i + 200)).neq('state', 'draft')
      if (iErr) throw new Error(`Invoices could not be read: ${iErr.message}`)
      for (const r of invs ?? []) if (!lastInvoiced[r.person_id] || lastInvoiced[r.person_id]! < r.period_end) lastInvoiced[r.person_id] = r.period_end
    }
    const approverIds = [...new Set([...settings.reimbursementApprovers, ...settings.finance, ...(admins ?? []).map(p => p.id as string)])]
    record = {
      people: staff.map(id => ({ value: id, label: dir.nameOf(id), employee: employees.has(id) })).sort((a, b) => a.label.localeCompare(b.label)),
      approvers: approverIds.map(id => ({ value: id, label: dir.nameOf(id) })).sort((a, b) => a.label.localeCompare(b.label)),
      defaultApprover: settings.defaultApprover ?? approverIds[0] ?? null,
      rules: Object.fromEntries(staff.map(id => [id, rules.get(id)!])),
      lastInvoiced,
    }
  }
  return {
    me,
    rows: build(loaded.filter(b => b.person_id === me), false),
    everyone: seesAll ? build(loaded, canRecord) : null,
    today, record,
  }
}

/** A person's bonuses, for their Payments tab and Home. Money: after seesMoney. */
export async function loadPersonBonuses(personId: string, today: string): Promise<BonusView[]> {
  const { data, error } = await c().from('bonuses').select(BON_COLS).eq('person_id', personId).is('removed_at', null).order('period_end', { ascending: false })
  if (error) throw new Error(`Bonuses could not be read: ${error.message}`)
  const rows = (data ?? []) as BonRow[]
  if (!rows.length) return []
  const [dir, routes, lines] = await Promise.all([loadDirectory(), loadRoutes([personId]), loadBonusLines(rows.map(r => r.id))])
  const employees = new Set(routes.get(personId) && !routes.get(personId)!.isContractor ? [personId] : [])
  return buildBonusViews({ rows, lines, employees, dir, today, canEdit: false })
}

/** "Recorded Dec 2, 2026 by Tina Gennette, approved by Dave Sharpe" */
export const recordedText = (b: Pick<BonusView, 'recordedAt' | 'approvedBy'>): string => `Recorded ${dateLabel(b.recordedAt.slice(0, 10))}, approved by ${b.approvedBy}`
