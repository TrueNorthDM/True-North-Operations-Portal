/**
 * What the advance actions share (owner and Finance, December 2026): its
 * number, the bell line after it is paid, and an advance paid together with
 * an invoice going paid when that invoice is marked paid. Not a "use server"
 * file: the actions that call these check who may.
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { advanceSchedule } from './advance-rules'
import { loadRepayRules } from './advances-data'
import { announceAdvancePaid } from './clocky-notify'
import { dateLabel } from './format'
import { loadRoutes } from './pay-terms'

/** ADV-2026-001, under the settings row's lock (next_document_number), as invoices and receipts get theirs. Null when it could not be given. */
export async function nextAdvanceNumber(): Promise<string | null> {
  const { data, error } = await createAdminClient().rpc('next_document_number', { p_kind: 'advance' })
  if (error || !data) { console.error('[advance] number:', error?.message); return null }
  return data as string
}

/** "December 2026 invoice": the first one an advance paid on this day comes off. Null when it cannot be read. */
export async function firstInvoiceOf(personId: string, amount: number, installments: number, paidOn: string): Promise<string | null> {
  try {
    const [rules, route] = await Promise.all([loadRepayRules([personId]).then(m => m.get(personId)), loadRoutes([personId]).then(m => m.get(personId))])
    // An employee's comes off their pay (owner, December 2026).
    return rules ? advanceSchedule(amount, installments, paidOn, rules, route && !route.isContractor ? 'pay' : 'invoice')[0]?.label ?? null : null
  } catch (e) {
    console.error('[advance] schedule:', e instanceof Error ? e.message : e)
    return null
  }
}

/** Tells the person their advance was paid, with the first invoice it comes off. */
export async function tellAdvancePaid(a: { id: number; person_id: string; number: string; amount: number; installments: number }, paidOn: string, ref: string | null): Promise<void> {
  const first = await firstInvoiceOf(a.person_id, Number(a.amount), a.installments, paidOn)
  await announceAdvancePaid({ id: a.id, personId: a.person_id, number: a.number, paidOn: dateLabel(paidOn), ref, first })
}

/**
 * An invoice marked paid: the advances paid together with it (recorded "With
 * an invoice") go paid on the same day with the same reference, and their
 * people hear it. A failure is logged, never undoes the invoice's payment:
 * the advance stays in To pay, where Finance sees it.
 */
export async function settleAdvancesPaidWith(invoiceId: number, paidOn: string, ref: string | null, by: string): Promise<void> {
  const c = createAdminClient()
  const { data, error } = await c.from('advances').update({ state: 'paid', paid_on: paidOn, paid_ref: ref, paid_by: by, updated_at: new Date().toISOString() })
    .eq('paid_with_invoice_id', invoiceId).eq('state', 'approved').select('id, person_id, number, amount, installments')
  if (error) { console.error('[advance] paid with invoice:', error.message); return }
  for (const a of data ?? []) await tellAdvancePaid(a, paidOn, ref)
}
