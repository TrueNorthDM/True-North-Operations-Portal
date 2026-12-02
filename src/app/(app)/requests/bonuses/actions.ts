'use server'

/**
 * Bonuses (Finance, December 2026): a gift or bonus True North decided to give
 * someone, added to their next invoice (a contractor) or their next pay (a US
 * employee). Never hours. Finance or a Super Admin records it, with who
 * approved it: there is no approval step in the portal. It can be changed or
 * removed while no invoice carries it (and, for an employee, its pay period
 * has not ended); after that it stays as history.
 *
 * Writes are for the person really signed in (writerAccess), never during a
 * View Stage preview, and go through the privileged client.
 */

import { revalidatePath } from 'next/cache'
import { writerAccess } from '@/lib/access/resolve'
import { getViewAs } from '@/lib/auth/view-as-server'
import { db, loadDirectory, viewerFor, type Viewer } from '@/lib/timeclock/clocky-context'
import { closedRefusal } from '@/lib/timeclock/north-time-lock'
import type { Fail, Result } from '@/lib/timeclock/clocky-types'
import { localDate } from '@/lib/timeclock/format'
import { isFinance, loadInvoiceSettings, loadRoutes, MONEY_KEY } from '@/lib/timeclock/pay-terms'
import { amountOf } from '@/lib/timeclock/reimbursement-rules'
import { periodContaining } from '@/lib/timeclock/periods'
import { loadRepayRules } from '@/lib/timeclock/advances-data'
import { loadBonusLines } from '@/lib/timeclock/bonuses-data'
import { bonusBellText, bonusEditable, bonusGoesOn, bonusReason } from '@/lib/timeclock/bonus-rules'
import { announceBonusAdded } from '@/lib/timeclock/clocky-notify'
import { usd } from '@/lib/timeclock/invoice-doc'

const NOT_SAVED = 'Not saved. Try again in a moment.'
const fail = (error: string): Fail => ({ ok: false, error })
const isFail = (x: unknown): x is Fail => !!x && typeof x === 'object' && (x as Fail).ok === false
function notSaved(e: unknown): Fail {
  console.error('[bonuses]', e instanceof Error ? e.message : e)
  return fail(NOT_SAVED)
}
const refresh = () => { revalidatePath('/requests', 'layout'); revalidatePath('/clocky-hours/invoices'); revalidatePath('/') }
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** Finance or a Super Admin, really signed in, with Bonuses open. */
async function recorder(): Promise<Viewer | Fail> {
  if (await getViewAs()) return fail('View Stage is only a preview. Close it to save.')
  const closed = await closedRefusal(fail)
  if (closed) return closed
  const access = await writerAccess()
  if (!access) return fail('Sign in again to save.')
  if (!access.can('rq-bonuses')) return fail('Bonuses are not open to your access.')
  const v = await viewerFor(access)
  if (!v) return fail('Your login is not linked to anyone in the Directory.')
  if (!isFinance(v, await loadInvoiceSettings()) && !v.can(MONEY_KEY)) return fail('Only Finance and Super Admins record bonuses.')
  return v
}

interface BonusInput { personId: string; amount: string; reason: string; approvedBy: string; periodStart: string }

/** The fields checked: the person, the amount, what it is for, who approved it, and one of the person's own periods. */
async function readBonus(v: Viewer, input: BonusInput): Promise<{ personId: string; amount: number; reason: string; approvedBy: string; start: string; end: string; employee: boolean } | Fail> {
  const personId = String(input.personId ?? '')
  const dir = await loadDirectory()
  const route = (await loadRoutes([personId])).get(personId)
  if (!route || !dir.people.get(personId)?.active) return fail('Pick the person the bonus is for.')
  if (personId === v.personId) return fail('A bonus for yourself is recorded by someone else.')
  const amount = amountOf(String(input.amount ?? ''))
  if (amount == null) return fail('Write the amount, like 100 or 250.00.')
  const reason = bonusReason(input.reason)
  if (!reason) return fail('Say what it is for, like "Christmas gift". The person sees it, and so does the invoice.')
  const approvedBy = String(input.approvedBy ?? '')
  if (!dir.people.get(approvedBy)?.active) return fail('Pick who approved it.')
  const start = String(input.periodStart ?? '')
  const rules = (await loadRepayRules([personId])).get(personId)
  if (!rules || !DAY.test(start)) return fail('Pick the invoice or pay period it goes on.')
  // Always one of the person's own periods, worked out here again.
  const p = periodContaining(start, rules)
  if (p.start !== start) return fail('Pick the invoice or pay period it goes on.')
  return { personId, amount, reason, approvedBy, start: p.start, end: p.end, employee: !route.isContractor }
}

/** "Record a bonus": numbered BON-YYYY-NNN, and the person hears it in the bell. */
export async function recordBonus(input: BonusInput): Promise<Result<{ toast: string }>> {
  const v = await recorder()
  if (isFail(v)) return v
  try {
    const b = await readBonus(v, input)
    if (isFail(b)) return b
    if (b.employee && b.end < localDate(new Date(), v.zone)) return fail('That pay period has ended. Pick the next one.')
    const c = db()
    const { data: n, error: nErr } = await c.rpc('next_document_number', { p_kind: 'bonus' })
    if (nErr || !n) return notSaved(nErr ?? 'no number')
    const { data, error } = await c.from('bonuses').insert({
      number: n as string, person_id: b.personId, amount: b.amount, reason: b.reason, approved_by: b.approvedBy, recorded_by: v.personId,
      period_start: b.start, period_end: b.end, updated_by: v.personId,
    }).select('id').single()
    if (error) return notSaved(error)
    await announceBonusAdded({ id: data.id, personId: b.personId, text: bonusBellText(b.reason, b.amount, { start: b.start, end: b.end }, b.employee) })
    refresh()
    const where = bonusGoesOn({ start: b.start, end: b.end }, b.employee)
    return { ok: true, toast: `${n as string} recorded: +${usd(b.amount)} on ${b.employee ? 'the Payroll summary, ' : ''}${where.replace(/^Pay period/, 'pay period')}.` }
  } catch (e) {
    return notSaved(e)
  }
}

/** Whether a bonus may still change: not removed, on no invoice, and (an employee's) its pay period not ended. */
async function changeable(id: number, zone: string): Promise<{ id: number; number: string; person_id: string } | Fail> {
  const c = db()
  const { data: b, error } = await c.from('bonuses').select('id, number, person_id, period_end, removed_at').eq('id', Number(id)).maybeSingle()
  if (error) return notSaved(error)
  if (!b || b.removed_at) return fail('That bonus is no longer there. Reload the page.')
  const [lines, routes] = await Promise.all([loadBonusLines([b.id]), loadRoutes([b.person_id])])
  const employee = !routes.get(b.person_id)?.isContractor
  if (!bonusEditable({ employee, periodEnd: b.period_end, today: localDate(new Date(), zone), onInvoice: lines.length > 0 })) {
    return fail(lines.length ? 'That bonus is on an invoice now: it stays as it is.' : 'That pay period has ended: the bonus stays as it is.')
  }
  return b
}

/** Change a bonus still waiting: the amount, what it is for, who approved it, where it goes. The person hears the new line. */
export async function editBonus(input: BonusInput & { id: number }): Promise<Result<{ toast: string }>> {
  const v = await recorder()
  if (isFail(v)) return v
  try {
    const was = await changeable(input.id, v.zone)
    if (isFail(was)) return was
    const b = await readBonus(v, { ...input, personId: was.person_id })
    if (isFail(b)) return b
    const at = new Date().toISOString()
    const { data, error } = await db().from('bonuses').update({ amount: b.amount, reason: b.reason, approved_by: b.approvedBy, period_start: b.start, period_end: b.end, updated_by: v.personId, updated_at: at })
      .eq('id', was.id).is('removed_at', null).select('id')
    if (error) return notSaved(error)
    if (!data?.length) return fail('That bonus is no longer there. Reload the page.')
    // An invoice sent meanwhile could have taken it: the change is said, never undone, and the invoice keeps its line.
    await announceBonusAdded({ id: was.id, personId: was.person_id, key: `${was.id}:${at}`, text: `Changed: ${bonusBellText(b.reason, b.amount, { start: b.start, end: b.end }, b.employee)}` })
    refresh()
    return { ok: true, toast: `${was.number} changed.` }
  } catch (e) {
    return notSaved(e)
  }
}

/** Remove a bonus still waiting. It stays in the history (removed_at), off every list and invoice. */
export async function removeBonus(input: { id: number }): Promise<Result<{ toast: string }>> {
  const v = await recorder()
  if (isFail(v)) return v
  try {
    const was = await changeable(input.id, v.zone)
    if (isFail(was)) return was
    const { data, error } = await db().from('bonuses').update({ removed_at: new Date().toISOString(), removed_by: v.personId }).eq('id', was.id).is('removed_at', null).select('id')
    if (error) return notSaved(error)
    if (!data?.length) return fail('That bonus is no longer there. Reload the page.')
    refresh()
    return { ok: true, toast: `${was.number} removed. It no longer goes on the invoice or the pay.` }
  } catch (e) {
    return notSaved(e)
  }
}
