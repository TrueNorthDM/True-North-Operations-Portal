'use client'

/**
 * Invoices, Clocky part 2 (Invoices.dc.html 6E):
 *
 *   My invoices   a contractor's own, a PDF button per row
 *   Invoices      Super Admins and Finance: the totals strip, the
 *                 filters (state, person, period), Export CSV, and the Paid
 *                 column saying where each one is; Finance alone gets Mark paid
 *   none          an employee: the line saying why there is nothing here
 *
 * A row opens its invoice (6F). PDF opens the preview window first, as every
 * PDF in the portal does; Mark paid opens the 6G dialog.
 */

import { PageHelp } from '@/components/manual/PageHelp'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useUrlState } from '@/lib/ui/url-state'
import { Segmented } from '@/components/ui/Segmented'
import { FIELD_LABEL } from '@/lib/ui/type'
import { PAID_KEY, PAID_OPTIONS_ALL, type PaidOrAll } from '@/lib/timeclock/approval-filters'
import { useSpan } from '../approvals/SpanPicker'
import { failText } from '@/lib/ui/action-error'
import { useRouter } from 'next/navigation'
import { withViewAs } from '@/components/ViewAsKeeper'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { BTN, BTN_ICON } from '@/lib/ui/buttons'
import type { InvoiceList, InvoiceListRow, InvoiceStateKey } from '@/lib/timeclock/invoices-view'
import type { InvoiceDocView } from '@/lib/timeclock/invoice-doc'
import type { Result } from '@/lib/timeclock/clocky-types'
import { LabeledSelect, Toast, type ToastState } from '../entries/ui'
import { InvoicePdfModal } from './InvoicePdfModal'
import { MarkPaidDialog, STATE_PILL, type PayTarget } from './InvoiceParts'
import { ExportCsvButton, LIST_HEAD, ListStrip, PersonCell, RowMarkPaid, StatePill, StateSwitch, downloadCsv } from './ListParts'
import { PAGE_TITLE } from '@/lib/ui/type'
import { DriveCell, type RetryDrive } from './DriveParts'

export interface InvoicesApi {
  getInvoiceDoc(i: { id: number }): Promise<Result<{ doc: InvoiceDocView }>>
  markInvoicePaid(i: { id: number; paidOn: string; ref?: string; note?: string }): Promise<Result<{ toast: string }>>
  /** Try again on a failed Drive copy (Super Admins). */
  retryDriveCopy?: RetryDrive
  /** Finance marks an advance paid on its own (December 2026). */
  markAdvancePaid?: (i: { id: number; paidOn: string; ref?: string; note?: string }) => Promise<Result<{ toast: string }>>
}

export type StFilter = 'all' | 'wait' | 'appr' | 'paid' | 'draft'
const SEG: [StFilter, string][] = [['all', 'All'], ['wait', 'Waiting'], ['appr', 'Approved'], ['paid', 'Paid'], ['draft', 'Draft']]
const ALL_PERIODS = 'All periods'
const EVERYONE = 'Everyone'
const EYE = 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'

/** "Waiting" counts what the strip counts: waiting for the hours or for the invoice approver. */
const matches = (st: InvoiceStateKey, f: StFilter) => f === 'all' || st === f || (f === 'wait' && st === 'hrs')

export function InvoicesList({ data, api, initial, extra }: {
  data: InvoiceList
  api: InvoicesApi
  /** The design checks open a frame's state. */
  initial?: { pay?: number; pdf?: InvoiceDocView; st?: StFilter }
  /** Under the title: the invoice form's new senders waiting to be linked to a person (migration 147). */
  extra?: ReactNode
}) {
  const router = useRouter()
  const mine = data.mode === 'mine'
  const [st, setSt] = useState<StFilter>(initial?.st ?? 'all')
  const [person, setPerson] = useState(EVERYONE)
  // Opened on a state (Home's "Invoices to pay" opens on Approved): every period, as the cards count them all.
  const [period, setPeriod] = useState(initial?.st && initial.st !== 'all' ? ALL_PERIODS : data.defaultPeriod)
  // How the contractor is paid comes first, then the period (Tina and the owner, 9 December 2026).
  // Opened on a state (Home's cards) or by a design check, every invoice shows, as before.
  const required = data.mode === 'all' && !initial
  const [paid, setPaidRaw] = useUrlState<'' | PaidOrAll>('paid', '', ['', '2w', 'mo', 'all'])
  // "See all" (owner, 10 December 2026): both schedules, over the period picked.
  const all = paid === 'all'
  const span = useSpan(data.today ?? '')
  const cadence = paid === 'mo' ? 'monthly' : 'biweekly'
  const paidPeriods = data.periods.filter(p => data.rows.some(r => r.period === p && r.cadence === cadence))
  const setPaid = (v: PaidOrAll) => {
    setPaidRaw(v)
    const c = v === 'mo' ? 'monthly' : 'biweekly'
    setPeriod(data.periods.find(p => data.rows.some(r => r.period === p && r.cadence === c)) ?? ALL_PERIODS)
    try { localStorage.setItem(PAID_KEY, v) } catch { /* only a convenience */ }
  }
  useEffect(() => {
    if (!required || paid) return
    try { const v = localStorage.getItem(PAID_KEY); if (v === '2w' || v === 'mo' || v === 'all') setPaidRaw(v) } catch { /* none kept */ }
  }, [required, paid, setPaidRaw])
  // A period of the other schedule does not stay picked: the latest of this one instead.
  const periodShown = required && paid && period !== ALL_PERIODS && !paidPeriods.includes(period) ? (paidPeriods[0] ?? ALL_PERIODS) : period
  const [pdf, setPdf] = useState<InvoiceDocView | null>(initial?.pdf ?? null)
  const [pay, setPay] = useState<PayTarget | null>(() => {
    const r = initial?.pay ? data.rows.find(x => x.id === initial.pay) : null
    return r ? payTarget(r) : null
  })
  const [payAdv, setPayAdv] = useState<PayTarget | null>(null)
  const [busy, setBusy] = useState<number | null>(null)
  const [toast, setToast] = useState<ToastState | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const say = (t: ToastState) => {
    if (timer.current) clearTimeout(timer.current)
    setToast(t)
    timer.current = setTimeout(() => setToast(null), 4200)
  }

  const inSpan = (r: InvoiceListRow) => !span.range || (!!r.start && r.start >= span.range.start && r.start <= span.range.end)
  const shown0 = mine ? data.rows : data.rows.filter(r =>
    (!required || (!!paid && (all ? inSpan(r) : r.cadence === cadence))) && (all || periodShown === ALL_PERIODS || r.period === periodShown) && (person === EVERYONE || r.who === person) && matches(r.st, st))
  const shown = all ? [...shown0].sort((a, b) => (b.start ?? '').localeCompare(a.start ?? '')) : shown0
  const sum = (rows: InvoiceListRow[]) => rows.reduce((n, r) => n + r.amount, 0)
  const wait = data.rows.filter(r => r.st === 'wait' || r.st === 'hrs')
  const appr = data.rows.filter(r => r.st === 'appr')
  const paidIn = data.rows.filter(r => r.st === 'paid' && r.paidOn?.startsWith(data.paidMonth.ym))
  const strip: { k: StFilter; label: string; val: string; sub: string; fg: string; period: string }[] = [
    { k: 'wait', label: 'Waiting for approval', val: String(wait.length), sub: money(sum(wait)), fg: '#8a6d1a', period: ALL_PERIODS },
    { k: 'appr', label: 'Approved, not paid', val: String(appr.length), sub: money(sum(appr)), fg: '#1E7D7F', period: ALL_PERIODS },
    { k: 'paid', label: `Paid in ${data.paidMonth.label}`, val: money(sum(paidIn)), sub: `${paidIn.length} invoice${paidIn.length === 1 ? '' : 's'}`, fg: '#0d7a4f', period: data.paidPeriod },
  ]

  const openPdf = async (r: InvoiceListRow) => {
    setBusy(r.id)
    try {
      const res = await api.getInvoiceDoc({ id: r.id })
      if (res.ok) setPdf(res.doc)
      else say({ text: res.error, error: true })
    } catch (e) {
      say({ text: failText(e), error: true })
    } finally {
      setBusy(null)
    }
  }

  const exportCsv = () => {
    const head = ['Number', 'Person', 'Team', 'Period', 'Pays as', 'Total', 'State', 'Paid']
    const lines = [head, ...shown.map(r => [r.number, r.who, r.team, r.period, r.pays, r.amount.toFixed(2), STATE_PILL[r.st].label, r.csvWhere ?? r.where])]
    const name = `invoices-${period.toLowerCase().replace(/\s+/g, '-')}.csv`
    downloadCsv(name, lines)
    say({ text: `Exported ${shown.length} invoice${shown.length === 1 ? '' : 's'} to ${name}` })
  }

  // The Drive column (owner, 31 October 2026) on the everyone list. Literal classes, so Tailwind sees them.
  const drive = !mine && !!data.drive
  const retry = data.drive?.retry ? api.retryDriveCopy : undefined
  const cols = mine
    ? 'grid-cols-[150px_160px_130px_140px_190px_minmax(160px,1fr)_60px]'
    : drive ? 'grid-cols-[150px_minmax(200px,1.3fr)_140px_130px_120px_180px_minmax(150px,1fr)_150px_120px]'
      : 'grid-cols-[150px_minmax(200px,1.3fr)_140px_130px_120px_180px_minmax(150px,1fr)_120px]'
  const heads: [string, boolean?][] = mine
    ? [['Number'], ['Period'], ['Pays as'], ['Total', true], ['State'], ['Paid'], ['']]
    : [['Number'], ['Person'], ['Period'], ['Pays as'], ['Total', true], ['State'], ['Paid'], ...(drive ? [['Drive']] as [string][] : []), ['']]
  const title = mine || data.mode === 'none' ? 'My invoices' : 'Invoices'
  const sub = mine ? 'You make and send your own invoice after each timesheet: your own PDF, or one you build here. Finance pays it and marks it paid.'
    : data.mode === 'none' ? ''
      : data.finance ? 'Every contractor invoice. You are Finance: you mark approved invoices paid, after paying them outside Rippling.'
        : 'Every contractor invoice. Made when a timesheet is submitted, approved with the hours (one or two steps), paid by Finance outside Rippling.'

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] auto-rows-max content-start gap-4 leading-[normal]">
      <div>
        <Breadcrumb parents={['/clocky-hours']} now="Invoices" />
        <h1 className={`${PAGE_TITLE} mt-1.5`}>{title}<PageHelp /></h1>
        {sub && <p className="m-0 mt-1 text-[13.5px] text-muted [text-wrap:pretty]">{sub}</p>}
      </div>

      {extra}

      {data.mode === 'none' && (
        <div className="max-w-[640px] bg-white border border-[var(--panel-border)] rounded-[14px] px-5 py-[18px] text-[13.5px] leading-[1.55] text-foreground">
          Employees get no invoice. Finance takes your approved hours and PTO to payroll in Rippling, so Invoices is not in your North Time menu.
        </div>
      )}

      {data.mode === 'all' && (
        <>
          <ListStrip cards={strip} active={st} onPick={c => { setSt(c.k); setPeriod(c.period) }} />
          <div className="flex flex-wrap gap-2.5 items-end">
            {required && (
              <div className="flex flex-col gap-[5px]">
                <span className={FIELD_LABEL}>Paid {!paid && <span className="text-[#c8323d] normal-case tracking-normal font-semibold">(pick one first)</span>}</span>
                <Segmented label="How they are paid" options={PAID_OPTIONS_ALL} value={paid || null} onChange={setPaid} />
              </div>
            )}
            <StateSwitch options={SEG} value={st} onChange={setSt} />
            <div className="w-[220px]">
              <LabeledSelect label="Person" value={person} onChange={setPerson} search
                options={[EVERYONE, ...data.people].map(p => ({ value: p, label: p }))} />
            </div>
            {!all && <div className="w-[190px]">
              <LabeledSelect label={paid === 'mo' ? 'Month' : paid === '2w' ? 'Pay period' : 'Period'} value={periodShown} onChange={setPeriod}
                options={[...(required ? paidPeriods : data.periods), ALL_PERIODS].map(p => ({ value: p, label: p }))} />
            </div>}
            <ExportCsvButton onClick={exportCsv} />
          </div>
          {all && span.picker}
          {all && span.range && <p className="m-0 text-[13px] text-muted"><strong className="text-tn-ink">{shown.length} {shown.length === 1 ? 'invoice' : 'invoices'}</strong> for periods from {span.range.label} · {money(sum(shown))} · paid every 2 weeks and monthly</p>}
        </>
      )}

      {data.finance && !!data.advances?.length && (st === 'all' || st === 'appr') && (
        <div className="bg-white border border-[var(--panel-border)] rounded-[14px] overflow-hidden">
          <div className="px-[18px] py-3 border-b border-[var(--row-rule)] flex items-baseline justify-between gap-3 flex-wrap">
            <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">Advances to pay</span>
            <span className="text-[12.5px] text-muted">Paid ahead of an invoice; each comes off the person&apos;s next invoices by itself.</span>
          </div>
          {data.advances.map(a => (
            <div key={a.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-[18px] py-3 border-b border-[var(--row-rule)] text-[13px] tabular-nums lining-nums">
              <span className="font-(family-name:--font-display) font-extrabold text-tn-ink w-[130px]">{a.number}</span>
              <span className="flex-[1_1_200px] min-w-0"><span className="text-tn-ink font-semibold">{a.who}</span><span className="block text-[12px] text-muted">Approved by {a.approved} · repaid over {a.over}</span></span>
              <span className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink">{money(a.amount)}</span>
              {api.markAdvancePaid && <RowMarkPaid onClick={() => setPayAdv({ id: a.id, number: a.number, who: a.who, line: `Advance · approved by ${a.approved}`, total: money(a.amount) })} />}
            </div>
          ))}
        </div>
      )}

      {data.mode !== 'none' && shown.length > 0 && (
        <>
          <div className="bg-white border border-[var(--panel-border)] rounded-[14px] overflow-auto">
            <div className={drive ? 'min-w-[1010px]' : 'min-w-[860px]'}>
              <div className={`grid ${cols} bg-subtle border-b border-[var(--panel-border)]`}>
                {heads.map(([label, right], i) => <div key={i} className={`${LIST_HEAD} ${right ? 'text-right' : ''}`}>{label}</div>)}
              </div>
              {shown.map(r => (
                <div key={r.id} role="link" tabIndex={0} aria-label={`Open ${r.number}`}
                  onClick={() => router.push(withViewAs(`/clocky-hours/invoices/${r.id}`))}
                  onKeyDown={e => { if (e.key === 'Enter') router.push(withViewAs(`/clocky-hours/invoices/${r.id}`)) }}
                  className={`grid ${cols} items-center border-b border-[var(--row-rule)] text-[13px] cursor-pointer tabular-nums lining-nums hover:bg-[#f8f7f3]`}>
                  <div className="px-3.5 py-[11px] font-(family-name:--font-display) font-extrabold text-tn-ink whitespace-nowrap">{r.number}</div>
                  {!mine && <PersonCell initials={r.initials} who={r.who} team={r.team} teamColor={r.teamColor} />}
                  <div className="px-3.5 py-[11px] text-foreground whitespace-nowrap">{r.period}</div>
                  <div className="px-3.5 py-[11px] text-[#5b6b82] whitespace-nowrap">{r.pays}</div>
                  <div className="px-3.5 py-[11px] text-right">
                    <div className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink whitespace-nowrap">{r.total}{r.withAdvance && <span className="text-tn-teal"> {r.withAdvance.text}</span>}</div>
                    {/* Advance installments it carries (December 2026): the total is already net of them. */}
                    {r.advanceNotes?.map(n => <div key={n} className="text-[11.5px] text-muted leading-[1.35]">includes {n}</div>)}
                    {r.withAdvance && <div className="text-[11.5px] text-muted leading-[1.35]">advance paid with it</div>}
                  </div>
                  <div className="px-3.5 py-[11px]"><StatePill st={r.st} /></div>
                  <div className="px-3.5 py-[11px] text-foreground whitespace-nowrap overflow-hidden text-ellipsis">{r.where}</div>
                  {drive && <div className="px-3.5 py-[11px]"><DriveCell show={r.drive} retry={retry} say={t => { say(t); if (!t.error) router.refresh() }} /></div>}
                  <div className="px-3.5 py-2 flex justify-end">
                    {r.canPay ? <RowMarkPaid onClick={() => setPay(payTarget(r))} /> : (
                      <button type="button" disabled={busy === r.id} onClick={e => { e.stopPropagation(); void openPdf(r) }} aria-label={`Preview ${r.number}.pdf`}
                        className={`${BTN.smallWhite} disabled:opacity-60`}>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={EYE} /></svg>PDF
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="text-[12px] text-muted leading-[1.5]">
            {data.finance ? 'Mark paid only after the money left. Paid once: the action goes away after that.' : `Only Finance${data.financeNames ? ` (${data.financeNames})` : ''} marks invoices paid. Totals use each person's rate from Rates & Costs.`}
          </div>
        </>
      )}

      {data.mode !== 'none' && shown.length === 0 && (
        <div className="bg-white border border-[var(--panel-border)] rounded-[14px] px-5 py-11 text-center text-[13.5px] text-muted">
          {required && !paid ? 'Pick how they are paid to see the invoices: every 2 weeks or monthly.' : data.rows.length ? 'No invoices match these filters.' : mine ? 'No invoices yet. Send your first one after you submit your timesheet.' : 'No invoices yet. Contractors send them after they submit their timesheets.'}
        </div>
      )}

      {pdf && <InvoicePdfModal invoice={pdf} onClose={() => setPdf(null)} onDownloaded={name => say({ text: `Downloaded ${name}` })} />}
      {pay && (
        <MarkPaidDialog target={pay} onClose={() => setPay(null)} save={api.markInvoicePaid}
          onSaved={t => { setPay(null); say({ text: t }); router.refresh() }} />
      )}
      {payAdv && api.markAdvancePaid && (
        <MarkPaidDialog target={payAdv} onClose={() => setPayAdv(null)} save={api.markAdvancePaid} refPlaceholder="e.g. ACH-20261203"
          note={`${payAdv.who} sees "Paid" with this date and reference. Its installments then come off their next invoices by themselves.`}
          onSaved={t => { setPayAdv(null); say({ text: t }); router.refresh() }} />
      )}
      <Toast toast={toast} />
    </div>
  )
}

const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

function payTarget(r: InvoiceListRow): PayTarget {
  // An advance paid together with it (December 2026): one Mark paid pays both.
  return { id: r.id, number: r.number, who: r.who, line: `${r.period} · ${r.where.replace(/^Approved/, 'approved')}${r.withAdvance ? `, with an advance of ${r.withAdvance.text.replace(/^\+ /, '')}` : ''}`, total: r.withAdvance ? `${r.total} ${r.withAdvance.text}` : r.total }
}
