/**
 * Advances (owner and Finance, December 2026) as their viewer may see them,
 * and the installments an invoice takes off. The rules are advance-rules.ts.
 *
 *   Requests > Advances   the person's own advances, with what is left to
 *                         repay; Super Admins and Finance also see everyone's
 *                         and record one already agreed outside the portal
 *   To pay                approved advances not paid yet, for Finance
 *   Invoices              the installments due on an invoice for a period
 *                         (dueOnInvoice), and the ones taken off each one
 *
 * Money (owner, 5 November 2026): someone's advances are shown only to them,
 * Super Admins (ck-money) and Finance (pay-terms.ts seesMoney). Every read here
 * goes through the privileged client after that check. Not a "use server" file.
 */

import type { Access } from '@/lib/access/resolve'
import { createAdminClient } from '@/lib/supabase/admin'
import { teamColour } from '@/lib/directory/team-colour'
import { allRows, loadCadenceChanges, loadClockySettings, loadDirectory, rowsOf, type Directory } from './clocky-context'
import { dateLabel, initials as initialsOf, localDate } from './format'
import { usd } from './invoice-doc'
import { isFinance, loadRouteSettings, loadRoutes, seesAllMoney, MONEY_KEY, type InvoiceSettings } from './pay-terms'
import { cadenceOn, periodLabel, type Cadence, type CadenceRules } from './periods'
import { orList, reimbursementApprovers } from './routing'
import { advancePill, advanceSchedule, deductedSoFar, installmentsDue, leftToRepay, payrollDeductions, repaidOverText, splitInstallments, type Deduction, type DueInstallment, type RepayingAdvance } from './advance-rules'
import { rulesFor } from './clocky-context'

export const ADV_COLS = 'id, number, person_id, amount, installments, reason, state, asked_by, asked_at, recorded, decided_by, decided_at, decision_note, paid_on, paid_ref, paid_by, paid_with_invoice_id'

export type AdvRow = {
  id: number; number: string; person_id: string; amount: number; installments: number; reason: string | null; state: string
  asked_by: string | null; asked_at: string; recorded: boolean; decided_by: string | null; decided_at: string | null; decision_note: string | null
  paid_on: string | null; paid_ref: string | null; paid_by: string | null; paid_with_invoice_id: number | null
}

/** One installment taken off an invoice. */
export interface TakenLine { advanceId: number; installment: number; amount: number; invoiceId: number; invoiceNumber: string; invoiceState: string }

const c = () => createAdminClient()

/** Each person's period rules (their cadence and the company's pay periods), for the schedules. */
export async function loadRepayRules(personIds: readonly string[]): Promise<Map<string, CadenceRules>> {
  const ids = [...new Set(personIds)]
  if (!ids.length) return new Map()
  const [changes, settings] = await Promise.all([loadCadenceChanges(c(), ids), loadClockySettings()])
  return new Map(ids.map(id => [id, rulesFor(id, changes, settings)]))
}

/** The installments taken off invoices for these advances, on any invoice but a sent-back one (draft) and `except`. */
export async function loadTaken(advanceIds: readonly number[], except?: number | null): Promise<TakenLine[]> {
  if (!advanceIds.length) return []
  const rows = await allRows<{ advance_id: number | null; advance_installment: number | null; amount: number; invoice_id: number; invoices: { number: string; state: string } | null }>(
    (a, b) => c().from('invoice_lines').select('advance_id, advance_installment, amount, invoice_id, invoices(number, state)').eq('kind', 'advance').in('advance_id', [...advanceIds]).order('id').range(a, b),
    'The advances taken off invoices could not be read')
  return rows
    .filter(r => r.advance_id != null && r.advance_installment != null && r.invoices && r.invoices.state !== 'draft' && r.invoice_id !== except)
    .map(r => ({ advanceId: r.advance_id!, installment: r.advance_installment!, amount: Math.abs(Number(r.amount)), invoiceId: r.invoice_id, invoiceNumber: r.invoices!.number, invoiceState: r.invoices!.state }))
}

const repaying = (a: AdvRow): RepayingAdvance => ({ id: a.id, number: a.number, amount: Number(a.amount), installments: a.installments, paidOn: a.state === 'paid' ? a.paid_on : null })

/**
 * The installments to take off this person's invoice for a period: every one
 * of a paid advance due by its end and not taken off another invoice sent
 * (advance-rules.ts installmentsDue). `invoiceId`: the invoice sent again,
 * whose own lines do not count as taken. Throws when it cannot be read: an
 * invoice is never sent without the advances it owes.
 */
export async function dueOnInvoice(personId: string, period: { start: string; end: string }, invoiceId?: number | null): Promise<DueInstallment[]> {
  const { data, error } = await c().from('advances').select(ADV_COLS).eq('person_id', personId).eq('state', 'paid')
  if (error) throw new Error(`Advances could not be read: ${error.message}`)
  const advances = (data ?? []) as AdvRow[]
  if (!advances.length) return []
  const [rules, taken] = await Promise.all([loadRepayRules([personId]), loadTaken(advances.map(a => a.id), invoiceId)])
  return installmentsDue(advances.map(repaying), rules.get(personId)!, period, taken)
}

// ── The views ───────────────────────────────────────────────────────────────

export type AdvTone = 'ok' | 'warn' | 'bad' | 'neu' | 'teal' | 'navy'

export interface AdvanceView {
  id: number
  number: string
  personId: string
  /** Everyone's view: who it is for. */
  who?: { name: string; initials: string; team: string | null; color: string }
  amount: string
  value: number
  /** "3 invoices" */
  over: string
  st: { label: string; tone: AdvTone }
  left: string
  leftValue: number
  /** Where it is, in a sentence: "Waiting for Dave Sharpe.", "Paid Dec 3, 2026, ref. ACH-1." */
  info: string
  reason: string | null
  /** Each installment: its invoice, its amount, and whether it is already taken off ("INV-2026-150"). */
  schedule: { label: string; amount: string; taken: string | null }[]
  /** Not paid yet: the schedule is the one it would have if paid today. */
  preview: boolean
  /** When it was asked, decided and paid, and the last day of its last installment's period: Home's own rows. */
  askedAt?: string
  decidedAt?: string | null
  lastDue?: string | null
}

/** Every advance as its rows read it, with what is left. Pure but for the names. */
export function buildAdvanceViews(x: {
  rows: readonly AdvRow[]; taken: readonly TakenLine[]; rules: ReadonlyMap<string, CadenceRules>; dir: Pick<Directory, 'nameOf' | 'people' | 'teams'>
  settings: Pick<InvoiceSettings, 'reimbursementApprovers' | 'invoiceApprovers' | 'defaultApprover' | 'deputyDirector'>; invoiceNumbers: ReadonlyMap<number, string>
  me: string; today: string; withWho: boolean
  /** US employees (owner, December 2026): theirs comes off their pay, one pay period after another, not off an invoice. */
  employees?: ReadonlySet<string>
}): AdvanceView[] {
  const { dir } = x
  const whoOf = (id: string): AdvanceView['who'] => {
    const p = dir.people.get(id), t = p?.teamId ? dir.teams.get(p.teamId) : undefined
    const name = dir.nameOf(id)
    return { name, initials: initialsOf(name), team: t?.name ?? null, color: teamColour(t?.color, t?.name) }
  }
  return x.rows.map(a => {
    const amount = Number(a.amount)
    const employee = !!x.employees?.has(a.person_id)
    const rules = x.rules.get(a.person_id)
    const mine = x.taken.filter(t => t.advanceId === a.id)
    // An employee's installment is taken off with the payroll of its pay period, once that period has ended.
    const deducted = employee && rules ? deductedSoFar(repaying(a), rules, x.today) : []
    const left = a.state === 'paid' ? leftToRepay(amount, employee ? deducted : mine.map(t => t.amount)) : a.state === 'declined' ? 0 : amount
    const withInvoice = a.paid_with_invoice_id != null ? x.invoiceNumbers.get(a.paid_with_invoice_id) ?? null : null
    const st = advancePill({ state: a.state, left, paidWithInvoice: a.state === 'approved' && !!withInvoice })
    const preview = a.state !== 'paid'
    const sched = rules && a.state !== 'declined' ? advanceSchedule(amount, a.installments, a.state === 'paid' && a.paid_on ? a.paid_on : x.today, rules, employee ? 'pay' : 'invoice') : []
    const by = (id: string | null) => (id === x.me ? 'you' : dir.nameOf(id))
    const day = (t: string | null) => (t ? dateLabel(t.slice(0, 10)) : '')
    let info: string
    if (a.state === 'pending') {
      const who = orList(reimbursementApprovers(a.person_id, x.settings).map(id => dir.nameOf(id)))
      info = who ? `Waiting for ${who}.` : 'Waiting for a decision.'
    } else if (a.state === 'declined') info = `Declined by ${by(a.decided_by)}${a.decision_note ? `: "${a.decision_note}"` : '.'}`
    else if (a.state === 'approved') info = `${a.recorded ? 'Recorded' : 'Approved'} by ${by(a.decided_by)}${a.decided_at ? `, ${day(a.decided_at)}` : ''}. ${withInvoice ? `Finance pays it with ${withInvoice}.` : 'Finance pays it.'}`
    else info = `Paid ${a.paid_on ? dateLabel(a.paid_on) : ''}${withInvoice ? ` with ${withInvoice}` : ''}${a.paid_ref ? `, ref. ${a.paid_ref}` : ''}.${left > 0 ? '' : ' Repaid in full.'}`
    return {
      id: a.id, number: a.number, personId: a.person_id, ...(x.withWho ? { who: whoOf(a.person_id) } : {}),
      amount: usd(amount), value: amount, over: employee ? `${a.installments} pay period${a.installments === 1 ? '' : 's'}` : repaidOverText(a.installments), st, left: usd(left), leftValue: left, info, reason: a.reason,
      schedule: sched.map(s => ({ label: s.label, amount: `-${usd(s.amount)}`, taken: employee ? (s.n <= deducted.length ? 'Taken off the pay' : null) : mine.find(t => t.installment === s.n)?.invoiceNumber ?? null })),
      preview,
      askedAt: a.asked_at, decidedAt: a.decided_at, lastDue: sched.at(-1)?.end ?? null,
    }
  })
}

export interface RecordData {
  /** The contractors and US employees an advance can be recorded for, with how they submit. An employee's is paid on its own, never with an invoice. */
  people: { value: string; label: string; cadence: Cadence; employee: boolean }[]
  /** Who may have approved it: the reimbursement approvers, Super Admins and Admins, Finance. */
  approvers: { value: string; label: string }[]
  defaultApprover: string | null
  /** Each person's period rules, for the live schedule. */
  rules: Record<string, CadenceRules>
  /** Each contractor's invoices an advance can be paid with: waiting or approved, not paid yet. */
  invoices: Record<string, { value: string; label: string }[]>
}

export interface AdvancesPage {
  me: string
  contractor: boolean
  /** A US employee (owner, December 2026): theirs comes off their pay, not an invoice. */
  employee: boolean
  rows: AdvanceView[]
  /** "Left to repay: $X" under the list. */
  leftTotal: string
  everyone: AdvanceView[] | null
  today: string
  /** The viewer's own period rules and cadence, for the form's live schedule. */
  rules: CadenceRules | null
  cadence: Cadence
  /** "Dave Sharpe": who decides the viewer's advances. */
  deciders: string
  /** Finance and Super Admins: record an advance for someone. */
  record: RecordData | null
}

/** The page for this viewer; null for a login linked to nobody. */
export async function loadAdvancesPage(v: Pick<Access, 'personId' | 'can'>, zone: string, now = new Date()): Promise<AdvancesPage | null> {
  if (!v.personId) return null
  const me = v.personId
  const [dir, settings] = await Promise.all([loadDirectory(), loadRouteSettings()])
  const seesAll = seesAllMoney(v, settings)
  const loaded = await allRows<AdvRow>((a, b) => {
    const q = c().from('advances').select(ADV_COLS)
    return (seesAll ? q : q.eq('person_id', me)).order('asked_at', { ascending: false }).order('id', { ascending: false }).range(a, b)
  }, 'Advances could not be read')
  const today = localDate(now, zone)
  const routes = await loadRoutes()
  const contractors = [...routes.values()].filter(r => r.isContractor && dir.people.get(r.personId)?.active).map(r => r.personId)
  // US employees too (owner, December 2026): every active one who is not a contractor.
  const employees = new Set([...routes.values()].filter(r => !r.isContractor).map(r => r.personId))
  const staff = [...routes.values()].filter(r => dir.people.get(r.personId)?.active && (r.isContractor || employees.has(r.personId))).map(r => r.personId)
  const people = [...new Set([me, ...loaded.map(a => a.person_id), ...(seesAll ? staff : [])])]
  const invIds = [...new Set(loaded.map(a => a.paid_with_invoice_id).filter((x): x is number => x != null))]
  const [rules, taken, invs] = await Promise.all([
    loadRepayRules(people),
    loadTaken(loaded.map(a => a.id)),
    invIds.length ? c().from('invoices').select('id, number').in('id', invIds).then(r => rowsOf(r, 'Invoices could not be read')) : Promise.resolve([] as { id: number; number: string }[]),
  ])
  const invoiceNumbers = new Map(invs.map(i => [i.id, i.number]))
  const build = (rows: AdvRow[], withWho: boolean) => buildAdvanceViews({ rows, taken, rules, dir, settings, invoiceNumbers, me, today, withWho, employees })
  const own = build(loaded.filter(a => a.person_id === me), false)
  const myRules = rules.get(me) ?? null
  let record: RecordData | null = null
  if (seesAll && (isFinance(v, settings) || v.can(MONEY_KEY))) {
    const { data: admins, error } = await c().from('people').select('id, full_name').eq('status', 'active').in('access_level', ['admin', 'super_admin']).order('full_name')
    if (error) throw new Error(`Approvers could not be read: ${error.message}`)
    const approverIds = [...new Set([...settings.reimbursementApprovers, ...(admins ?? []).map(p => p.id as string), ...settings.finance])]
    const { data: open, error: iErr } = contractors.length
      ? await c().from('invoices').select('id, number, person_id, total, state, period_start, period_end').in('state', ['waiting', 'approved']).in('person_id', contractors).order('period_start', { ascending: false })
      : { data: [], error: null }
    if (iErr) throw new Error(`Invoices could not be read: ${iErr.message}`)
    const invoices: RecordData['invoices'] = {}
    for (const i of open ?? []) (invoices[i.person_id] ??= []).push({ value: String(i.id), label: `${i.number} · ${periodLabel({ start: i.period_start, end: i.period_end }).full} · ${usd(Number(i.total))}${i.state === 'waiting' ? ', waiting for approval' : ''}` })
    record = {
      people: staff.filter(id => id !== me).map(id => ({ value: id, label: dir.nameOf(id), cadence: cadenceOn(today, rules.get(id)!).cadence, employee: employees.has(id) })).sort((a, b) => a.label.localeCompare(b.label)),
      approvers: approverIds.map(id => ({ value: id, label: dir.nameOf(id) })).sort((a, b) => a.label.localeCompare(b.label)),
      defaultApprover: settings.reimbursementApprovers[0] ?? null,
      rules: Object.fromEntries(staff.map(id => [id, rules.get(id)!])),
      invoices,
    }
  }
  return {
    me,
    contractor: !!routes.get(me)?.isContractor,
    employee: employees.has(me),
    rows: own,
    leftTotal: usd(own.filter(r => r.st.label !== 'Declined' && r.st.label !== 'Waiting').reduce((n, r) => n + Math.round(r.leftValue * 100), 0) / 100),
    everyone: seesAll ? build(loaded, true) : null,
    today,
    rules: myRules,
    cadence: myRules ? cadenceOn(today, myRules).cadence : 'monthly',
    deciders: orList(reimbursementApprovers(me, settings).map(id => dir.nameOf(id))),
    record,
  }
}

// ── To pay (Finance) ────────────────────────────────────────────────────────

export interface AdvanceToPay {
  id: number
  number: string
  personId: string
  who: string
  amount: number
  /** "Dave Sharpe, Dec 2, 2026" */
  approved: string
  approvedOn: string | null
  over: string
}

/** Approved advances not paid yet and not paid with an invoice: what Finance pays on its own. */
export async function loadAdvancesToPay(): Promise<AdvanceToPay[]> {
  const { data, error } = await c().from('advances').select(ADV_COLS).eq('state', 'approved').is('paid_with_invoice_id', null).order('decided_at')
  if (error) throw new Error(`Advances could not be read: ${error.message}`)
  const dir = await loadDirectory()
  return ((data ?? []) as AdvRow[]).map(a => ({
    id: a.id, number: a.number, personId: a.person_id, who: dir.nameOf(a.person_id), amount: Number(a.amount),
    approved: `${dir.nameOf(a.decided_by)}${a.decided_at ? `, ${dateLabel(a.decided_at.slice(0, 10))}` : ''}`,
    approvedOn: a.decided_at ? a.decided_at.slice(0, 10) : null, over: repaidOverText(a.installments),
  }))
}

/** The advances paid together with each of these invoices, not paid yet: the "+ $100.00" on its To pay row. */
export async function loadAdvancesWithInvoices(invoiceIds: readonly number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>()
  if (!invoiceIds.length) return out
  const { data, error } = await c().from('advances').select('paid_with_invoice_id, amount').eq('state', 'approved').in('paid_with_invoice_id', [...invoiceIds])
  if (error) throw new Error(`Advances could not be read: ${error.message}`)
  for (const a of data ?? []) if (a.paid_with_invoice_id != null) out.set(a.paid_with_invoice_id, Math.round(((out.get(a.paid_with_invoice_id) ?? 0) + Number(a.amount)) * 100) / 100)
  return out
}

/** A person's advances for their Payments tab. Money: call it after seesMoney. */
export async function loadPersonAdvances(personId: string, today: string): Promise<AdvanceView[]> {
  const { data, error } = await c().from('advances').select(ADV_COLS).eq('person_id', personId).order('asked_at', { ascending: false })
  if (error) throw new Error(`Advances could not be read: ${error.message}`)
  const rows = (data ?? []) as AdvRow[]
  if (!rows.length) return []
  const invIds = [...new Set(rows.map(a => a.paid_with_invoice_id).filter((x): x is number => x != null))]
  const [dir, settings, rules, taken, invs] = await Promise.all([
    loadDirectory(), loadRouteSettings(), loadRepayRules([personId]), loadTaken(rows.map(a => a.id)),
    invIds.length ? c().from('invoices').select('id, number').in('id', invIds).then(r => rowsOf(r, 'Invoices could not be read')) : Promise.resolve([] as { id: number; number: string }[]),
  ])
  const route = (await loadRoutes([personId])).get(personId)
  return buildAdvanceViews({ rows, taken, rules, dir, settings, invoiceNumbers: new Map(invs.map(i => [i.id, i.number])), me: '', today, withWho: false, employees: new Set(route && !route.isContractor ? [personId] : []) })
}

/** "$33.33" an installment would be, for the toasts: the first one of a plan. */
export const firstInstallment = (amount: number, n: number): number => splitInstallments(amount, n)[0] ?? amount

/** "-$100.00 advance ADV-2026-001 (1 of 1)": how an installment on an invoice is said under its amount. Pure. */
export const installmentNote = (amount: number, description: string): string => `-${usd(Math.abs(amount))} ${description.replace(/^Less advance /, 'advance ')}`

/** "+$100.00 bonus BON-2026-001": a bonus on an invoice, under its amount in To pay. Pure. */
export const bonusNote = (amount: number, description: string): string => `+${usd(Math.abs(amount))} bonus ${(/^Bonus (\S+?):/.exec(description)?.[1]) ?? description}`

/**
 * The advance installments each of these invoices carries, as notes for
 * Invoices > To pay and Home (owner, December 2026): the invoice total is
 * already net of them, and Finance pays that total with one Mark paid.
 */
export async function installmentNotes(invoiceIds: readonly number[]): Promise<Map<number, string[]>> {
  const out = new Map<number, string[]>()
  if (!invoiceIds.length) return out
  for (let i = 0; i < invoiceIds.length; i += 200) {
    // Bonuses too (December 2026): "+$100.00 bonus BON-2026-001".
    const { data, error } = await c().from('invoice_lines').select('invoice_id, kind, description, amount').in('kind', ['advance', 'bonus']).in('invoice_id', invoiceIds.slice(i, i + 200)).order('sort')
    if (error) throw new Error(`The advances on invoices could not be read: ${error.message}`)
    for (const l of data ?? []) (out.get(l.invoice_id) ?? out.set(l.invoice_id, []).get(l.invoice_id)!).push(l.kind === 'bonus' ? bonusNote(Number(l.amount), l.description) : installmentNote(Number(l.amount), l.description))
  }
  return out
}

/**
 * The advance installments each of these employees' pay takes off in a range
 * (the payroll summary, an employee's timesheet review): "Advance deduction
 * ADV-2026-003 (1 of 4): -$75.00", one a pay period. Money: call it after the
 * caller's check that the viewer sees these people's money.
 */
export async function loadDeductions(personIds: readonly string[], range: { from: string; to: string }): Promise<Map<string, Deduction[]>> {
  const out = new Map<string, Deduction[]>()
  if (!personIds.length) return out
  const rows = await allRows<AdvRow>((a, b) => c().from('advances').select(ADV_COLS).eq('state', 'paid').in('person_id', [...personIds]).order('id').range(a, b), 'Advances could not be read')
  if (!rows.length) return out
  const rules = await loadRepayRules(rows.map(r => r.person_id))
  for (const id of new Set(rows.map(r => r.person_id))) {
    const list = payrollDeductions(rows.filter(r => r.person_id === id).map(repaying), rules.get(id)!, range)
    if (list.length) out.set(id, list)
  }
  return out
}
