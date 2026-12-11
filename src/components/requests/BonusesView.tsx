'use client'

/**
 * Bonuses (Finance, December 2026): a gift or bonus True North decided to give
 * someone, added to their next invoice or their next pay. Never hours.
 *
 *   Bonuses          each person their own; Finance and Super Admins
 *                    everyone's: the number with what it is for and who
 *                    approved it, the person, the amount, where it goes, and
 *                    the pill (waiting for the invoice, on invoice INV-...,
 *                    on the payroll summary, paid)
 *   Record a bonus   Finance and Super Admins: the person, the amount, what it
 *                    is for, approved by, and where it goes (their next
 *                    invoice or pay period by default, or a later one), with
 *                    the line it makes. Edit and Remove while no invoice
 *                    carries it.
 */

import { PageHelp } from '@/components/manual/PageHelp'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { Tabs } from '@/components/ui/Tabs'
import { pillClass } from '@/components/ui/Pill'
import { useConfirm } from '@/components/ui/useConfirm'
import { BTN, BTN_ICON } from '@/lib/ui/buttons'
import { INPUT as FIELD } from '@/lib/ui/fields'
import { CARD, PAGE_TITLE } from '@/lib/ui/type'
import { CloseButton, FieldLabel, Icon, LabeledSelect, Modal, MODAL_TITLE, Toast, type ToastState } from '@/components/clocky/entries/ui'
import { bonusGoesOn, bonusPeriodChoices, bonusPreview, bonusReason, defaultBonusPeriod } from '@/lib/timeclock/bonus-rules'
import { amountOf } from '@/lib/timeclock/reimbursement-rules'
import type { BonusesPage, BonusView } from '@/lib/timeclock/bonuses-data'
import type { Result } from '@/lib/timeclock/clocky-types'
import { useUrlState } from '@/lib/ui/url-state'

type BonusInput = { personId: string; amount: string; reason: string; approvedBy: string; periodStart: string }
export interface BonusesApi {
  recordBonus(i: BonusInput): Promise<Result<{ toast: string }>>
  editBonus(i: BonusInput & { id: number }): Promise<Result<{ toast: string }>>
  removeBonus(i: { id: number }): Promise<Result<{ toast: string }>>
}

const INPUT = `${FIELD} tabular-nums lining-nums`
const TRY = 'That did not go through. Check your connection and try again.'
const COLS = 'grid grid-cols-[minmax(220px,1.4fr)_minmax(150px,1fr)_110px_minmax(150px,1fr)_170px_120px] gap-x-4 items-center'
type Tab = 'mine' | 'all'

export function BonusesView({ data, api, initial }: { data: BonusesPage; api: BonusesApi; initial?: { record?: boolean; tab?: Tab; draft?: Partial<BonusInput> } }) {
  const router = useRouter()
  const [form, setForm] = useState<{ edit: BonusView | null } | null>(initial?.record && data.record ? { edit: null } : null)
  // In the address, so Back returns to it (Tina, 8 December 2026).
  const [tab, setTab] = useUrlState<Tab>('tab', initial?.tab ?? (data.everyone ? 'all' : 'mine'), ['mine', 'all'])
  const [toast, setToast] = useState<ToastState | null>(null)
  const [confirmUi, confirm] = useConfirm()
  const say = (t: ToastState) => { setToast(t); setTimeout(() => setToast(null), 4200) }
  const all = tab === 'all' && !!data.everyone
  const list = all ? data.everyone! : data.rows
  const remove = async (b: BonusView) => {
    if (!(await confirm({ title: `Remove ${b.number}?`, body: `${b.who.name} no longer gets ${b.amount} (${b.reason}). It stays in the history.`, action: 'Remove', danger: true }))) return
    try {
      const r = await api.removeBonus({ id: b.id })
      say(r.ok ? { text: r.toast } : { text: r.error, error: true })
      if (r.ok) router.refresh()
    } catch { say({ text: TRY, error: true }) }
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] auto-rows-max content-start gap-4 leading-[normal]">
      <div>
        <Breadcrumb parents={['/requests']} now="Bonuses" />
        <div className="flex items-center justify-between gap-3.5 flex-wrap mt-1.5">
          <h1 className={PAGE_TITLE}>Bonuses<PageHelp /></h1>
          {data.record && (
            <button type="button" onClick={() => setForm({ edit: null })} className={BTN.navy}>
              <Icon d="M12 5v14M5 12h14" size={14} color={BTN_ICON.navy} width={3} />Record a bonus
            </button>
          )}
        </div>
        <p className="m-0 mt-1 text-[13.5px] text-muted [text-wrap:pretty]">A gift or bonus from True North, added to the next invoice (contractors) or the next pay (employees). Hours never change.</p>
      </div>

      {data.everyone && (
        <Tabs label="Whose bonuses" value={tab} onChange={setTab} items={[{ key: 'all', label: 'Everyone', count: data.everyone.length }, { key: 'mine', label: 'Yours', count: data.rows.length }]} />
      )}

      <div className={`${CARD} overflow-x-auto`}>
        <div className="min-w-[900px]">
          <div className={`${COLS} px-[18px] py-2.5 bg-subtle border-b border-[var(--panel-border)] font-(family-name:--font-display) font-extrabold text-[10.5px] tracking-[.1em] uppercase text-muted`}>
            <span>Bonus</span><span>Person</span><span className="text-right">Amount</span><span>Goes on</span><span>Status</span><span />
          </div>
          {list.map(b => (
            <div key={b.id} className={`${COLS} px-[18px] py-3 border-b border-[var(--row-rule)] text-[13px] tabular-nums lining-nums`}>
              <span className="flex flex-col gap-0.5 min-w-0">
                <span className="font-(family-name:--font-display) font-extrabold text-tn-ink">{b.number}</span>
                <span className="text-foreground truncate">{b.reason}</span>
                <span className="text-[11.5px] text-muted truncate">Approved by {b.approvedBy}</span>
              </span>
              <span className="text-tn-ink font-semibold truncate">{b.who.name}</span>
              <span className="text-right font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink">{b.amount}</span>
              <span className="text-foreground">{b.goesOn}</span>
              <span><span className={pillClass(b.st.tone)}>{b.st.label}</span></span>
              <span className="flex justify-end gap-1.5">
                {all && b.editable && <button type="button" onClick={() => setForm({ edit: b })} className={BTN.smallWhite}>Edit</button>}
                {all && b.editable && <button type="button" onClick={() => void remove(b)} className={BTN.smallWhiteDanger}>Remove</button>}
              </span>
            </div>
          ))}
          {!list.length && <div className="px-5 py-11 text-center text-[13.5px] text-muted">{all ? 'No bonuses yet.' : 'You have no bonuses.'}</div>}
        </div>
      </div>

      {form && data.record && (
        <RecordBonus data={data} edit={form.edit} draft={initial?.draft} onClose={() => setForm(null)}
          send={async i => {
            const r = form.edit ? await api.editBonus({ ...i, id: form.edit.id }) : await api.recordBonus(i)
            if (r.ok) { setForm(null); say({ text: r.toast }); router.refresh() }
            return r
          }} />
      )}
      {confirmUi}
      <Toast toast={toast} />
    </div>
  )
}

function RecordBonus({ data, edit, draft, onClose, send }: { data: BonusesPage; edit: BonusView | null; draft?: Partial<BonusInput>; onClose: () => void; send: BonusesApi['recordBonus'] }) {
  const rec = data.record!
  const [personId, setPersonId] = useState(edit?.personId ?? draft?.personId ?? rec.people[0]?.value ?? '')
  const [amount, setAmount] = useState(edit ? String(edit.value) : draft?.amount ?? '')
  const [reason, setReason] = useState(edit?.reason ?? draft?.reason ?? '')
  const [approvedBy, setApprovedBy] = useState(draft?.approvedBy ?? rec.defaultApprover ?? rec.approvers[0]?.value ?? '')
  const person = rec.people.find(p => p.value === personId)
  const employee = !!person?.employee
  const rules = rec.rules[personId]
  const first = rules ? defaultBonusPeriod(data.today, rules, employee, rec.lastInvoiced[personId] ?? null) : null
  const choices = first && rules ? bonusPeriodChoices(first, rules) : []
  // An edit keeps its period among the choices, even when it is before the default now.
  const options = edit && !choices.some(c => c.start === edit.periodStart) ? [{ start: edit.periodStart, end: edit.periodEnd }, ...choices] : choices
  const [start, setStart] = useState(edit?.periodStart ?? draft?.periodStart ?? '')
  const period = options.find(c => c.start === start) ?? options[0] ?? null
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const value = amountOf(amount)
  const problem = !person ? 'Pick the person the bonus is for.' : value == null ? 'Write the amount, like 100 or 250.00.' : !bonusReason(reason) ? 'Say what it is for, like "Christmas gift".' : !approvedBy ? 'Pick who approved it.' : !period ? 'Pick where it goes.' : null
  const submit = async () => {
    if (problem || !period) return
    setBusy(true); setError(null)
    try {
      const r = await send({ personId, amount, reason, approvedBy, periodStart: period.start })
      if (!r.ok) setError(r.error)
    } catch { setError(TRY) } finally { setBusy(false) }
  }
  return (
    <Modal label={edit ? `Edit ${edit.number}` : 'Record a bonus'} width={540} onClose={onClose}>
      <div className="flex items-center justify-between gap-2.5">
        <h2 className={MODAL_TITLE}>{edit ? `Edit ${edit.number}` : 'Record a bonus'}</h2>
        <CloseButton onClick={onClose} />
      </div>
      {edit
        ? <div className="text-[13px] text-tn-ink font-semibold">{edit.who.name}</div>
        : <LabeledSelect label="Person" value={personId} search onChange={v => { setPersonId(v); setStart('') }} options={rec.people.map(p => ({ value: p.value, label: `${p.label}${p.employee ? ' (employee)' : ''}` }))} />}
      <div className="grid grid-cols-[150px_minmax(0,1fr)] gap-3">
        <label className="flex flex-col gap-[5px]"><FieldLabel>Amount (USD)</FieldLabel><input value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" placeholder="0.00" className={INPUT} /></label>
        <label className="flex flex-col gap-[5px]"><FieldLabel>What it is for</FieldLabel><input value={reason} onChange={e => setReason(e.target.value)} maxLength={120} placeholder="Christmas gift" className={FIELD} /></label>
      </div>
      <div className="text-[12px] text-muted leading-[1.5]">The person sees what it is for, and so does the invoice line.</div>
      <LabeledSelect label="Approved by" value={approvedBy} search onChange={setApprovedBy} options={rec.approvers} />
      {options.length > 0 && (
        <LabeledSelect label="Goes on" value={period?.start ?? ''} onChange={setStart}
          options={options.map((c, i) => ({ value: c.start, label: `${bonusGoesOn(c, employee)}${i === 0 && !edit ? (employee ? ' (next pay)' : ' (next invoice)') : ''}` }))} />
      )}
      {period && value != null && person && (
        <div className="bg-tn-teal-soft rounded-[10px] px-3 py-2.5 text-[12.5px] text-tn-teal font-semibold tabular-nums lining-nums">
          {bonusPreview(person.label.split(' ')[0], period, employee, value)}
        </div>
      )}
      <div className="text-[12.5px] text-[#5b6b82] bg-subtle rounded-[10px] px-3 py-2.5 leading-[1.5]">
        {employee ? 'It is a line of the Payroll summary for that pay period, for Finance to add to the pay.' : 'It goes on that invoice by itself, as a line from True North the contractor cannot remove; with their own PDF, the send screen tells them to add it.'} The person hears it in the bell.
      </div>
      {error && <p role="alert" className="m-0 text-[12.5px] font-semibold text-[#c8323d]">{error}</p>}
      {!error && amount && problem && <p className="m-0 text-[12.5px] text-muted">{problem}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={BTN.white}>Cancel</button>
        <button type="button" disabled={!!problem || busy} onClick={() => void submit()} className={`${BTN.navy} disabled:opacity-45 disabled:cursor-not-allowed`}>
          <Icon d="M5 12l5 5 9-10" size={14} color={BTN_ICON.navy} width={3} />{busy ? 'Saving…' : edit ? 'Save changes' : 'Record bonus'}
        </button>
      </div>
    </Modal>
  )
}
