'use client'

/**
 * Advances (owner and Finance, December 2026): money paid ahead of an invoice
 * or of the pay, then taken off the next ones in installments. Never hours.
 *
 *   Your advances      number, amount, repaid over, the pill, what is left,
 *                      and "Left to repay" under the list; each opens its
 *                      schedule. Super Admins and Finance also see Everyone's
 *   Ask for an advance a contractor or a US employee: the amount, repay over
 *                      (1 to 3 monthly, 1 to 6 every 2 weeks), why; the
 *                      schedule shows as it is typed
 *   Record an advance  Finance and Super Admins: one agreed outside the
 *                      portal, approved already, with who approved it, and
 *                      paid not yet, on its own, or with an invoice
 */

import { PageHelp } from '@/components/manual/PageHelp'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { Tabs } from '@/components/ui/Tabs'
import { Segmented } from '@/components/ui/Segmented'
import { DateField } from '@/components/ui/DateField'
import { pillClass } from '@/components/ui/Pill'
import { BTN, BTN_ICON } from '@/lib/ui/buttons'
import { INPUT as FIELD } from '@/lib/ui/fields'
import { CARD, PAGE_TITLE } from '@/lib/ui/type'
import { CloseButton, FieldLabel, Icon, LabeledSelect, Modal, MODAL_TITLE, TEXTAREA_PLAIN, Toast, type ToastState } from '@/components/clocky/entries/ui'
import { advanceProblem, advanceSchedule, installmentChoices, maxInstallments } from '@/lib/timeclock/advance-rules'
import { amountOf } from '@/lib/timeclock/reimbursement-rules'
import type { AdvancesPage, AdvanceView } from '@/lib/timeclock/advances-data'
import type { Result } from '@/lib/timeclock/clocky-types'
import type { Cadence, CadenceRules } from '@/lib/timeclock/periods'
import { useUrlState } from '@/lib/ui/url-state'

export interface AdvancesApi {
  askAdvance(i: { amount: string; installments: number; reason: string }): Promise<Result<{ toast: string }>>
  recordAdvance(i: { personId: string; amount: string; installments: number; approvedBy: string; reason?: string; paid: 'no' | 'own' | 'invoice'; invoiceId?: number | null; paidOn?: string; ref?: string }): Promise<Result<{ toast: string }>>
}

const INPUT = `${FIELD} tabular-nums lining-nums`
const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const TRY = 'That did not go through. Check your connection and try again.'
type Tab = 'mine' | 'all'

export function AdvancesView({ data, api, initial }: { data: AdvancesPage; api: AdvancesApi; initial?: { ask?: boolean; record?: boolean; tab?: Tab; draft?: { amount: string; installments: string; reason: string } } }) {
  const router = useRouter()
  const [ask, setAsk] = useState(!!initial?.ask)
  const [record, setRecord] = useState(!!initial?.record && !!data.record)
  // In the address, so Back returns to it (Tina, 8 December 2026).
  const [tab, setTab] = useUrlState<Tab>('tab', initial?.tab ?? 'mine', ['mine', 'all'])
  const [open, setOpen] = useState<number | null>(null)
  const [toast, setToast] = useState<ToastState | null>(null)
  const say = (t: ToastState) => { setToast(t); setTimeout(() => setToast(null), 4200) }
  const all = tab === 'all' && !!data.everyone
  const list = all ? data.everyone! : data.rows
  const canAsk = data.contractor || data.employee
  const sub = data.employee
    ? 'Money paid to you ahead of your pay, then taken off your pay in parts, a pay period at a time. Your hours never change.'
    : data.contractor ? 'Money paid to you ahead of your invoice, then taken off your next invoices in parts. Your hours never change.'
      : 'Money paid to a contractor or an employee ahead of their invoice or pay, then taken off in parts.'
  const done = (r: Result<{ toast: string }>, close: () => void) => { if (r.ok) { close(); say({ text: r.toast }); router.refresh() } return r }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] auto-rows-max content-start gap-4 leading-[normal]">
      <div>
        <Breadcrumb parents={['/requests']} now="Advances" />
        <div className="flex items-center justify-between gap-3.5 flex-wrap mt-1.5">
          <h1 className={PAGE_TITLE}>Advances<PageHelp /></h1>
          <span className="flex gap-2 flex-wrap">
            {data.record && (
              <button type="button" onClick={() => setRecord(true)} className={BTN.white}>
                <Icon d="M12 5v14M5 12h14" size={14} color={BTN_ICON.white} width={3} />Record an advance
              </button>
            )}
            {canAsk && (
              <button type="button" onClick={() => setAsk(true)} className={BTN.navy}>
                <Icon d="M12 5v14M5 12h14" size={14} color={BTN_ICON.navy} width={3} />Ask for an advance
              </button>
            )}
          </span>
        </div>
        <p className="m-0 mt-1 text-[13.5px] text-muted [text-wrap:pretty]">{sub}</p>
      </div>

      {data.everyone && (
        <Tabs label="Whose advances" value={tab} onChange={setTab} items={[{ key: 'mine', label: 'Yours', count: data.rows.length }, { key: 'all', label: 'Everyone', count: data.everyone.length }]} />
      )}

      <div className={`${CARD} overflow-hidden`}>
        {list.map(r => <Row key={r.id} r={r} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />)}
        {!list.length && <div className="px-5 py-11 text-center text-[13.5px] text-muted">{all ? 'No advances yet.' : 'You have no advances.'}</div>}
      </div>
      {!all && data.rows.length > 0 && (
        <div className="flex justify-end text-[14px] text-tn-ink tabular-nums lining-nums">
          <span>Left to repay: <b className="font-(family-name:--font-display) font-black text-[18px]">{data.leftTotal}</b></span>
        </div>
      )}

      {ask && data.rules && (
        <AskAdvance draft={initial?.draft} rules={data.rules} cadence={data.cadence} today={data.today} deciders={data.deciders} employee={data.employee}
          onClose={() => setAsk(false)} send={async f => done(await api.askAdvance(f), () => setAsk(false))} />
      )}
      {record && data.record && (
        <RecordAdvance data={data} onClose={() => setRecord(false)} send={async f => done(await api.recordAdvance(f), () => setRecord(false))} />
      )}
      <Toast toast={toast} />
    </div>
  )
}

function Row({ r, open, onToggle }: { r: AdvanceView; open: boolean; onToggle: () => void }) {
  return (
    <div className="border-b border-[var(--row-rule)]">
      <button type="button" onClick={onToggle} aria-expanded={open} className="w-full text-left flex flex-wrap items-center gap-x-5 gap-y-2 px-[18px] py-3.5 cursor-pointer hover:bg-[#f8f7f3] tabular-nums lining-nums">
        <span className="flex-[0_0_150px] flex flex-col gap-0.5">
          <span className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink">{r.number}</span>
          {r.who && <span className="text-[12px] text-muted">{r.who.name}</span>}
        </span>
        <span className="flex-[0_0_110px] font-(family-name:--font-display) font-black text-[16px] text-tn-ink">{r.amount}</span>
        <span className="flex-[0_0_130px] text-[13px] text-foreground">Over {r.over}</span>
        <span className="flex-[1_1_220px] text-[12.5px] text-muted leading-[1.45] min-w-0">{r.info}</span>
        <span className="flex-none ml-auto flex flex-col items-end gap-1">
          <span className={pillClass(r.st.tone)}>{r.st.label}</span>
          <span className="text-[12px] text-muted">Left {r.left}</span>
        </span>
      </button>
      {open && (
        <div className="px-[18px] pb-4 flex flex-col gap-1.5">
          {r.reason && <div className="text-[12.5px] text-foreground">&quot;{r.reason}&quot;</div>}
          {r.schedule.map(s => (
            <div key={s.label} className="flex justify-between gap-3 text-[13px] tabular-nums lining-nums">
              <span>{s.label}{s.taken ? <span className="text-muted"> · {s.taken}</span> : null}</span>
              <b className={s.taken ? 'text-muted' : 'text-tn-ink'}>{s.amount}</b>
            </div>
          ))}
          {r.preview && r.schedule.length > 0 && <div className="text-[12px] text-muted">Not paid yet: this is the schedule if it is paid today.</div>}
        </div>
      )}
    </div>
  )
}

/** The schedule as the form is filled in: each installment, its invoice or pay period, and its amount. */
function Schedule({ amount, n, paidOn, rules, employee, note }: { amount: string; n: number; paidOn: string; rules: CadenceRules | null; employee: boolean; note: string }) {
  const a = amountOf(amount)
  const rows = a && rules ? advanceSchedule(a, n, paidOn, rules, employee ? 'pay' : 'invoice') : []
  if (!rows.length) return null
  return (
    <div className="bg-tn-teal-soft rounded-[10px] px-3 py-2.5 flex flex-col gap-1 text-[12.5px] text-tn-teal tabular-nums lining-nums">
      <span className="font-semibold">{note}</span>
      {rows.map(r => <span key={r.n} className="flex justify-between gap-3"><span>{r.label}</span><b>-{usd(r.amount)}</b></span>)}
    </div>
  )
}

function AskAdvance({ draft, rules, cadence, today, deciders, employee, onClose, send }: {
  draft?: { amount: string; installments: string; reason: string }
  rules: CadenceRules; cadence: Cadence; today: string; deciders: string; employee: boolean
  onClose: () => void; send: AdvancesApi['askAdvance']
}) {
  const [amount, setAmount] = useState(draft?.amount ?? '')
  const [n, setN] = useState(draft?.installments ?? '1')
  const [reason, setReason] = useState(draft?.reason ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const problem = advanceProblem(amountOf(amount), Number(n), cadence) ?? (reason.trim() ? null : 'Say what the advance is for.')
  const submit = async () => {
    if (problem) return
    setBusy(true); setError(null)
    try {
      const r = await send({ amount, installments: Number(n), reason: reason.trim() })
      if (!r.ok) setError(r.error)
    } catch { setError(TRY) } finally { setBusy(false) }
  }
  return (
    <Modal label="Ask for an advance" width={516} onClose={onClose}>
      <div className="flex items-center justify-between gap-2.5">
        <h2 className={MODAL_TITLE}>Ask for an advance</h2>
        <CloseButton onClick={onClose} />
      </div>
      <div className="grid grid-cols-[150px_minmax(0,1fr)] gap-3">
        <label className="flex flex-col gap-[5px]"><FieldLabel>Amount (USD)</FieldLabel><input value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" placeholder="0.00" className={INPUT} /></label>
        <LabeledSelect label="Repay over" value={n} onChange={setN} options={installmentChoices(cadence).map(o => employee ? { ...o, label: o.label.replace('invoice', 'pay period') } : o)} />
      </div>
      <div className="text-[12px] text-muted leading-[1.5]">{cadence === 'biweekly' ? 'You submit every 2 weeks' : 'You submit monthly'}: up to {maxInstallments(cadence)} {employee ? 'pay periods' : 'invoices'}. Equal parts; the cents left over go on the last one.</div>
      <label className="flex flex-col gap-[5px]"><FieldLabel>Why</FieldLabel><textarea value={reason} onChange={e => setReason(e.target.value)} rows={3} placeholder="What the advance is for" className={TEXTAREA_PLAIN} /></label>
      <Schedule amount={amount} n={Number(n)} paidOn={today} rules={rules} employee={employee} note={`If it is paid today, it comes off your ${employee ? 'pay' : 'invoices'}:`} />
      <div className="text-[12.5px] text-[#5b6b82] bg-subtle rounded-[10px] px-3 py-2.5 leading-[1.5]">{deciders ? `${deciders} decides.` : 'Whoever approves reimbursements decides.'} Approved, Finance pays it; then each part comes off {employee ? 'your pay by itself, on the Payroll summary of its pay period' : 'your next invoices by itself, as a line you cannot remove'}.</div>
      {error && <p role="alert" className="m-0 text-[12.5px] font-semibold text-[#c8323d]">{error}</p>}
      {!error && amount && problem && <p className="m-0 text-[12.5px] text-muted">{problem}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={BTN.white}>Cancel</button>
        <button type="button" disabled={!!problem || busy} onClick={() => void submit()} className={`${BTN.navy} disabled:opacity-45 disabled:cursor-not-allowed`}>
          <Icon d="M22 2 11 13M22 2l-7 20-4-9-9-4z" size={14} color={BTN_ICON.navy} width={2.4} />{busy ? 'Sending…' : 'Send request'}
        </button>
      </div>
    </Modal>
  )
}

function RecordAdvance({ data, onClose, send }: { data: AdvancesPage; onClose: () => void; send: AdvancesApi['recordAdvance'] }) {
  const rec = data.record!
  const [personId, setPersonId] = useState(rec.people[0]?.value ?? '')
  const [amount, setAmount] = useState('')
  const [n, setN] = useState('1')
  const [approvedBy, setApprovedBy] = useState(rec.defaultApprover ?? rec.approvers[0]?.value ?? '')
  const [reason, setReason] = useState('')
  const [paid, setPaid] = useState<'no' | 'own' | 'invoice'>('no')
  const [invoiceId, setInvoiceId] = useState('')
  const [paidOn, setPaidOn] = useState(data.today)
  const [ref, setRef] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const person = rec.people.find(p => p.value === personId)
  const cadence = person?.cadence ?? 'monthly'
  const employee = !!person?.employee
  const invoices = rec.invoices[personId] ?? []
  const problem = !person ? 'Pick the person the advance is for.'
    : advanceProblem(amountOf(amount), Number(n), cadence)
      ?? (!approvedBy ? 'Pick who approved it.' : paid === 'invoice' && !invoiceId ? 'Pick the invoice it is paid with.' : paid === 'own' && !paidOn ? 'Pick the day it was paid.' : null)
  const pickPerson = (id: string) => {
    const p = rec.people.find(x => x.value === id)
    setPersonId(id); setInvoiceId('')
    if (p && Number(n) > maxInstallments(p.cadence)) setN('1')
    if (p?.employee && paid === 'invoice') setPaid('no')
  }
  const submit = async () => {
    if (problem) return
    setBusy(true); setError(null)
    try {
      const r = await send({ personId, amount, installments: Number(n), approvedBy, reason: reason.trim(), paid, invoiceId: paid === 'invoice' ? Number(invoiceId) : null, paidOn: paid === 'own' ? paidOn : undefined, ref: paid === 'own' ? ref : undefined })
      if (!r.ok) setError(r.error)
    } catch { setError(TRY) } finally { setBusy(false) }
  }
  const paidOptions = [{ key: 'no' as const, label: 'Not yet' }, { key: 'own' as const, label: 'On its own' }, ...(employee ? [] : [{ key: 'invoice' as const, label: 'With an invoice' }])]
  return (
    <Modal label="Record an advance" width={560} onClose={onClose}>
      <div className="flex items-center justify-between gap-2.5">
        <h2 className={MODAL_TITLE}>Record an advance</h2>
        <CloseButton onClick={onClose} />
      </div>
      <div className="text-[12.5px] text-muted leading-[1.5]">For an advance already agreed outside the portal. It is approved from the start, by who you pick.</div>
      <LabeledSelect label="Person" value={personId} search onChange={pickPerson} options={rec.people.map(p => ({ value: p.value, label: `${p.label}${p.employee ? ' (employee)' : ''}` }))} />
      <div className="grid grid-cols-[150px_minmax(0,1fr)] gap-3">
        <label className="flex flex-col gap-[5px]"><FieldLabel>Amount (USD)</FieldLabel><input value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" placeholder="0.00" className={INPUT} /></label>
        <LabeledSelect label="Repay over" value={n} onChange={setN} options={installmentChoices(cadence).map(o => employee ? { ...o, label: o.label.replace('invoice', 'pay period') } : o)} />
      </div>
      <LabeledSelect label="Approved by" value={approvedBy} search onChange={setApprovedBy} options={rec.approvers} />
      <label className="flex flex-col gap-[5px]"><FieldLabel>Note (optional)</FieldLabel><textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} placeholder="What it is for, as agreed" className={TEXTAREA_PLAIN} /></label>
      <div className="flex flex-col gap-[5px]">
        <FieldLabel>Paid</FieldLabel>
        <Segmented label="Paid" options={paidOptions} value={paid} onChange={setPaid} />
      </div>
      {paid === 'own' && (
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-[5px]"><FieldLabel>Paid on</FieldLabel><DateField value={paidOn} onChange={setPaidOn} max={data.today} ariaLabel="Paid on" /></label>
          <label className="flex flex-col gap-[5px]"><FieldLabel>Reference (optional)</FieldLabel><input value={ref} onChange={e => setRef(e.target.value)} maxLength={120} placeholder="e.g. ACH-20261203" className={INPUT} /></label>
        </div>
      )}
      {paid === 'invoice' && (
        invoices.length
          ? <LabeledSelect label="Invoice" value={invoiceId} onChange={setInvoiceId} placeholder="Choose the invoice" options={invoices} />
          : <div className="text-[12.5px] text-[#8a6d1a] bg-[var(--warn-bg)] rounded-[10px] px-3 py-2.5">{person?.label ?? 'They'} has no invoice waiting or approved to pay it with.</div>
      )}
      <Schedule amount={amount} n={Number(n)} paidOn={paid === 'own' && paidOn ? paidOn : data.today} rules={rec.rules[personId] ?? null} employee={employee}
        note={paid === 'own' ? `It comes off ${employee ? 'their pay' : 'their invoices'}:` : `If it is paid today, it comes off ${employee ? 'their pay' : 'their invoices'}:`} />
      <div className="text-[12.5px] text-[#5b6b82] bg-subtle rounded-[10px] px-3 py-2.5 leading-[1.5]">
        {paid === 'no' ? 'It waits in Invoices, To pay, where Finance marks it paid.' : paid === 'invoice' ? 'That invoice shows the advance beside its amount in To pay; marking the invoice paid pays the advance too.' : 'Paid: its parts come off by themselves from the first period that ends after the day it was paid.'}
      </div>
      {error && <p role="alert" className="m-0 text-[12.5px] font-semibold text-[#c8323d]">{error}</p>}
      {!error && amount && problem && <p className="m-0 text-[12.5px] text-muted">{problem}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={BTN.white}>Cancel</button>
        <button type="button" disabled={!!problem || busy} onClick={() => void submit()} className={`${BTN.navy} disabled:opacity-45 disabled:cursor-not-allowed`}>
          <Icon d="M5 12l5 5 9-10" size={14} color={BTN_ICON.navy} width={3} />{busy ? 'Saving…' : 'Record advance'}
        </button>
      </div>
    </Modal>
  )
}
