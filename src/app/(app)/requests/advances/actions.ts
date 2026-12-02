'use server'

/**
 * Advances (owner and Finance, December 2026): money paid to a contractor
 * ahead of their invoice, then taken off their next invoices in installments
 * (lib/timeclock/advance-rules.ts). Never hours.
 *
 *   Ask for an advance   a contractor, for themselves: the amount, how many
 *                        invoices to repay it over (1 to 3 monthly, 1 to 6
 *                        every 2 weeks) and why. The reimbursement approvers
 *                        decide it on Approvals (approvals/actions.ts).
 *   Record an advance    Finance or a Super Admin, for a contractor, already
 *                        agreed outside the portal: it is approved from the
 *                        start, with who approved it, and paid already (on its
 *                        own, with the day), with an invoice, or not yet.
 *   Mark paid            Finance, for an approved advance paid on its own.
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
import { isFinance, loadInvoiceSettings, loadRequestDeciders, loadRoutes, MONEY_KEY } from '@/lib/timeclock/pay-terms'
import { orList } from '@/lib/timeclock/routing'
import { amountOf } from '@/lib/timeclock/reimbursement-rules'
import { advanceProblem, cadenceOf } from '@/lib/timeclock/advance-rules'
import { loadRepayRules } from '@/lib/timeclock/advances-data'
import { nextAdvanceNumber, tellAdvancePaid } from '@/lib/timeclock/advances-write'
import { announceAdvanceDecided, announceAdvanceReady, announceAdvanceRequested } from '@/lib/timeclock/clocky-notify'
import { usd } from '@/lib/timeclock/invoice-doc'

const NOT_SAVED = 'Not saved. Try again in a moment.'
const fail = (error: string): Fail => ({ ok: false, error })
const isFail = (x: unknown): x is Fail => !!x && typeof x === 'object' && (x as Fail).ok === false
function notSaved(e: unknown): Fail {
  console.error('[advances]', e instanceof Error ? e.message : e)
  return fail(NOT_SAVED)
}
const refresh = () => { revalidatePath('/requests', 'layout'); revalidatePath('/clocky-hours/approvals'); revalidatePath('/clocky-hours/invoices'); revalidatePath('/') }
const DAY = /^\d{4}-\d{2}-\d{2}$/

async function actor(key: string): Promise<Viewer | Fail> {
  if (await getViewAs()) return fail('View Stage is only a preview. Close it to save.')
  const closed = await closedRefusal(fail)
  if (closed) return closed
  const access = await writerAccess()
  if (!access) return fail('Sign in again to save.')
  if (!access.can(key)) return fail('Advances are not open to your access.')
  return (await viewerFor(access)) ?? fail('Your login is not linked to anyone in the Directory.')
}

/** The amount and the installments, checked against the person's cadence; the refusal's words otherwise. */
async function readPlan(personId: string, rawAmount: unknown, rawN: unknown, today: string): Promise<{ amount: number; n: number } | Fail> {
  const amount = amountOf(String(rawAmount ?? ''))
  const n = Number(rawN)
  const rules = (await loadRepayRules([personId])).get(personId)
  if (!rules) return fail(NOT_SAVED)
  const problem = advanceProblem(amount, n, cadenceOf(today, rules))
  return problem ? fail(problem) : { amount: amount!, n }
}

/** A contractor asks for an advance for themselves. */
export async function askAdvance(input: { amount: string; installments: number; reason: string }): Promise<Result<{ toast: string }>> {
  const v = await actor('rq-advances')
  if (isFail(v)) return v
  try {
    // Contractors and US employees alike (owner, December 2026): theirs comes off their invoices, or off their pay.
    const route = (await loadRoutes([v.personId])).get(v.personId)
    if (!route) return fail('Your login is not linked to anyone in the Directory.')
    const plan = await readPlan(v.personId, input.amount, input.installments, localDate(new Date(), v.zone))
    if (isFail(plan)) return plan
    const reason = String(input.reason ?? '').trim().slice(0, 1000)
    if (!reason) return fail('Say what the advance is for.')
    const [dir, deciders] = await Promise.all([loadDirectory(), loadRequestDeciders([v.personId])])
    const who = deciders('adv', v.personId)
    if (!who.length) return fail('Nobody is set up to approve advances yet. Ask a Super Admin.')
    const number = await nextAdvanceNumber()
    if (!number) return fail(NOT_SAVED)
    const { data, error } = await db().from('advances').insert({
      number, person_id: v.personId, amount: plan.amount, installments: plan.n, reason, state: 'pending', asked_by: v.personId,
    }).select('id').single()
    if (error) return notSaved(error)
    await announceAdvanceRequested({ id: data.id, personId: v.personId, number, amount: plan.amount, installments: plan.n })
    refresh()
    return { ok: true, toast: `Sent. ${orList(who.map(id => dir.nameOf(id)))} decides; you hear back in the bell.` }
  } catch (e) {
    return notSaved(e)
  }
}

/**
 * Finance or a Super Admin records an advance already agreed: approved from the
 * start, by the person they pick. Paid: 'no' (it waits in To pay), 'own' (paid
 * on its own, on `paidOn`), or 'invoice' (paid together with one of the
 * person's invoices waiting or approved: it goes paid when that invoice does).
 */
export async function recordAdvance(input: {
  personId: string; amount: string; installments: number; approvedBy: string; reason?: string
  paid: 'no' | 'own' | 'invoice'; invoiceId?: number | null; paidOn?: string; ref?: string
}): Promise<Result<{ toast: string }>> {
  const v = await actor('rq-advances')
  if (isFail(v)) return v
  try {
    const settings = await loadInvoiceSettings()
    if (!isFinance(v, settings) && !v.can(MONEY_KEY)) return fail('Only Finance and Super Admins record an advance.')
    const personId = String(input.personId ?? '')
    const dir = await loadDirectory()
    const route = (await loadRoutes([personId])).get(personId)
    if (!route || !dir.people.get(personId)?.active) return fail('Pick the person the advance is for.')
    const employee = !route.isContractor
    if (personId === v.personId) return fail('Your own advance is asked for, not recorded: someone else approves it.')
    const today = localDate(new Date(), v.zone)
    const plan = await readPlan(personId, input.amount, input.installments, today)
    if (isFail(plan)) return plan
    const approvedBy = String(input.approvedBy ?? '')
    if (!dir.people.get(approvedBy)?.active || approvedBy === personId) return fail('Pick who approved it.')
    const reason = String(input.reason ?? '').trim().slice(0, 1000) || null
    const paid = input.paid === 'own' || input.paid === 'invoice' ? input.paid : 'no'
    const at = new Date().toISOString()
    let paidOn: string | null = null
    let ref: string | null = null
    let invoice: { id: number; number: string } | null = null
    if (paid === 'own') {
      paidOn = String(input.paidOn ?? '').trim()
      if (!DAY.test(paidOn) || Number.isNaN(Date.parse(`${paidOn}T00:00:00Z`))) return fail('Write the day it was paid, like Dec 3, 2026.')
      if (paidOn > today) return fail('Paid on cannot be after today.')
      ref = String(input.ref ?? '').trim().slice(0, 120) || null
    } else if (paid === 'invoice') {
      // An employee sends no invoice: theirs is paid on its own, outside payroll (owner, December 2026).
      if (employee) return fail('An employee sends no invoice: record it paid on its own, or not yet.')
      const { data: inv, error } = await db().from('invoices').select('id, number, person_id, state').eq('id', Number(input.invoiceId)).maybeSingle()
      if (error) return notSaved(error)
      if (!inv || inv.person_id !== personId || (inv.state !== 'waiting' && inv.state !== 'approved')) return fail('Pick one of their invoices not paid yet.')
      invoice = { id: inv.id, number: inv.number }
    }
    const number = await nextAdvanceNumber()
    if (!number) return fail(NOT_SAVED)
    const { data, error } = await db().from('advances').insert({
      number, person_id: personId, amount: plan.amount, installments: plan.n, reason, asked_by: v.personId, asked_at: at,
      recorded: true, decided_by: approvedBy, decided_at: at,
      ...(paidOn ? { state: 'paid', paid_on: paidOn, paid_ref: ref, paid_by: v.personId } : { state: 'approved', paid_with_invoice_id: invoice?.id ?? null }),
    }).select('id, person_id, number, amount, installments').single()
    if (error) return notSaved(error)
    const a = data
    // The person hears it is theirs; Finance hears what waits to be paid; paid already, the person hears that too.
    await announceAdvanceDecided({ id: a.id, personId, deciderId: approvedBy, number, amount: plan.amount, approved: true, note: null, employee })
    if (paid === 'own' && paidOn) await tellAdvancePaid(a, paidOn, ref)
    else await announceAdvanceReady({ id: a.id, personId, number, amount: plan.amount, withInvoice: invoice?.number ?? null, except: v.personId })
    refresh()
    const who = dir.nameOf(personId).split(' ')[0]
    return {
      ok: true,
      toast: paid === 'own' ? `${number} recorded, paid. It comes off ${who}'s next ${employee ? 'pay periods, on the Payroll summary' : 'invoices'} by itself.`
        : paid === 'invoice' ? `${number} recorded. It is paid with ${invoice?.number}: that invoice shows ${usd(plan.amount)} more in To pay.`
          : `${number} recorded. It waits in Invoices, To pay.`,
    }
  } catch (e) {
    return notSaved(e)
  }
}

/** Finance marks an approved advance paid, on its own. Paid once: its installments then come off the next invoices. */
export async function markAdvancePaid(input: { id: number; paidOn: string; ref?: string; note?: string }): Promise<Result<{ toast: string }>> {
  const v = await actor('clocky-invoices')
  if (isFail(v)) return v
  try {
    if (!isFinance(v, await loadInvoiceSettings())) return fail('Only Finance marks advances paid.')
    const paidOn = String(input.paidOn ?? '').trim()
    if (!DAY.test(paidOn) || Number.isNaN(Date.parse(`${paidOn}T00:00:00Z`))) return fail('Write the day it was paid, like Dec 3, 2026.')
    if (paidOn > localDate(new Date(), v.zone)) return fail('Paid on cannot be after today.')
    const ref = String(input.ref ?? '').trim().slice(0, 120) || null
    const note = String(input.note ?? '').trim().slice(0, 1000) || null
    const { data, error } = await db().from('advances').update({ state: 'paid', paid_on: paidOn, paid_ref: ref, paid_note: note, paid_by: v.personId, updated_at: new Date().toISOString() })
      .eq('id', Number(input.id)).eq('state', 'approved').is('paid_with_invoice_id', null).select('id, person_id, number, amount, installments')
    if (error) return notSaved(error)
    const a = data?.[0]
    if (!a) return fail('That advance is not waiting to be paid. It may have been marked paid already.')
    await tellAdvancePaid(a, paidOn, ref)
    refresh()
    return { ok: true, toast: `${a.number} marked paid. ${(await loadDirectory()).nameOf(a.person_id)} sees it in the bell.` }
  } catch (e) {
    return notSaved(e)
  }
}
