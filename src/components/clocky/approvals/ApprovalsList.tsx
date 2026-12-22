'use client'

/**
 * Approvals, Clocky part 2 (Approvals.dc.html, frames AP, AP-3, AP-2, AP-L,
 * AP-D): one queue, five kinds, three tabs, a filter by kind.
 *
 *   Waiting for you   timesheets open their page (Review); time corrections,
 *                     time off, reimbursements and extra hours are decided here
 *                     (Deny asks the reason in their card, Approve is direct;
 *                     the row opens the card)
 *   With others       read only: "With Wendy Cacka", "Yours, with Dave Sharpe"
 *   Decided           the pill and who, when, why
 *
 * Rows sit on one 4-column grid (person, request, note, actions 250px) so the
 * columns line up across rows.
 */

import { PageHelp } from '@/components/manual/PageHelp'
import { Fragment, useEffect, useRef, useState } from 'react'
import { failText } from '@/lib/ui/action-error'
import { useRouter } from 'next/navigation'
import { BTN, BTN_ICON } from '@/lib/ui/buttons'
import { withViewAs } from '@/components/ViewAsKeeper'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { formatDuration } from '@/lib/timeclock/rounding'
import type { ApprovalRow, HistoryData } from '@/lib/timeclock/clocky-types'
import type { QueueData, QueueRow, QueueType } from '@/lib/timeclock/approval-queue'
import type { DecideBody } from '../entries/api'
import type { Result } from '@/lib/timeclock/clocky-types'
import { CorrectionReview } from '../entries/Dialogs'
import { RequestCard, type ItemDecision } from './RequestCard'
import { RMB_CHANGED } from '@/lib/timeclock/reimbursement-reports'
import { HistoryDrawer } from '../entries/HistoryDrawer'
import { Toast, type ToastState } from '../entries/ui'
import { Tabs } from '@/components/ui/Tabs'
import { FIELD_LABEL, PAGE_TITLE } from '@/lib/ui/type'
import { PILL, pillClass } from '@/components/ui/Pill'
import { useUrlState } from '@/lib/ui/url-state'
import { Segmented } from '@/components/ui/Segmented'
import { inGroup, inPeriod, PAID_KEY, PAID_OPTIONS_ALL, periodOfPaid, WHO_OPTIONS, type Paid, type PaidOrAll, type Who } from '@/lib/timeclock/approval-filters'
import { useSpan } from './SpanPicker'
import { addDays } from '@/lib/timeclock/periods'
import { approvalsCsv } from '@/lib/timeclock/approvals-export'
import { PdfPreview } from '@/components/ui/PdfPreview'

const STEP_BTN = 'w-8 h-8 rounded-[9px] flex items-center justify-center text-tn-ink hover:bg-white disabled:opacity-35 disabled:hover:bg-transparent disabled:cursor-default'
/** Every day of the last 400, for the period kept in the address (`at`): a day from further back is ignored. */
function periodDays(today?: string): string[] {
  if (!today) return []
  return Array.from({ length: 400 }, (_, i) => addDays(today, -i))
}
function Chevron({ d }: { d: string }) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
}

export interface QueueApi {
  getQueue(): Promise<Result<{ data: QueueData }>>
  getEntryHistory(i: { id: number }): Promise<Result<{ data: HistoryData }>>
  decideCorrection(i: DecideBody): Promise<Result<{ entryId?: number; toast: string }>>
  decideTimeOff(i: DecideBody): Promise<Result>
  decideTimeOffCancel(i: DecideBody): Promise<Result<{ toast: string }>>
  /** `version`: what the card showed (request-cards.ts); a request changed since is refused. */
  decideReimbursement(i: DecideBody & { version?: string }): Promise<Result<{ toast: string }>>
  decideReimbursementReport(i: { reportId: number; decisions: ItemDecision[]; version?: string }): Promise<Result<{ toast: string }>>
  decideExtraHours(i: DecideBody): Promise<Result<{ toast: string }>>
  /** Advances (December 2026): decided by the Reimbursements list. */
  decideAdvance(i: DecideBody): Promise<Result<{ toast: string }>>
}

type Tab = 'wait' | 'others' | 'done'
type Filter = 'all' | QueueType

/** The kinds as the chips and the pills name them, with the pill colours. */
const TYPES: Record<QueueType, { label: string; bg: string; fg: string }> = {
  ts: { label: 'Timesheet', bg: '#e8effa', fg: '#1e40af' },
  off: { label: 'Time off', bg: '#eef1fb', fg: '#3b4fa8' },
  rmb: { label: 'Reimbursement', bg: '#fbf3e4', fg: '#8a5a12' },
  xh: { label: 'Extra hours', bg: '#f0edfb', fg: '#5847c9' },
  cor: { label: 'Added time', bg: '#eaf4f4', fg: '#1E7D7F' },
  adv: { label: 'Advance', bg: '#e9f5ee', fg: '#0d7a4f' },
}
const FILTERS: [Filter, string][] = [['all', 'All'], ['ts', 'Timesheet'], ['off', 'Time off'], ['rmb', 'Reimbursement'], ['xh', 'Extra hours'], ['adv', 'Advance'], ['cor', 'Added time']]
const ROW_GRID = 'grid grid-cols-[minmax(170px,.9fr)_minmax(0,1.5fr)_minmax(0,1.1fr)_250px] gap-x-[22px] gap-y-3 items-center px-[18px] py-4'
const BTN_WHITE = BTN.smallWhite
const EYE = 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'
const DOWN = 'M12 3v12M7 10l5 5 5-5M5 21h14'
/** The most rows a PDF carries: its address lists them. */
const PDF_ROWS = 400

/** "Tue, Oct 13, 2026 · 4:00 PM to 5:00 PM": the day, and the rest. */
const split = (when: string) => { const i = when.indexOf(' · '); return i < 0 ? [when, ''] : [when.slice(0, i), when.slice(i + 3)] }

export function ApprovalsList({ initialData, api, initial }: {
  initialData: QueueData
  api: QueueApi
  /** The design checks open a frame's state. */
  initial?: { tab?: Tab; filter?: Filter; request?: string }
}) {
  const router = useRouter()
  const [data, setData] = useState(initialData)
  // The tab and the kind stay in the address, so Back returns to them (Tina, 8 December 2026).
  const [tab, setTab] = useUrlState<Tab>('tab', initial?.tab ?? 'wait', ['wait', 'others', 'done'])
  const [filter, setFilter] = useUrlState<Filter>('type', initial?.filter ?? 'all', ['all', 'ts', 'off', 'rmb', 'xh', 'cor', 'adv'])
  // How the person is paid comes first, then the period, then the type (Tina and the owner, 8-9 December 2026).
  // The design checks and the manual's pictures show every row, as before.
  const required = !initial
  const [paid, setPaidRaw] = useUrlState<'' | PaidOrAll>('paid', '', ['', '2w', 'mo', 'all'])
  const [who, setWho] = useUrlState<Who>('who', 'all', ['all', 'emp', 'con'])
  const [at, setAt] = useUrlState<string>('at', '', ['', ...periodDays(data.today)])
  const setPaid = (v: PaidOrAll) => {
    setPaidRaw(v)
    setAt('')
    try { localStorage.setItem(PAID_KEY, v) } catch { /* only a convenience */ }
  }
  // The choice is remembered for next time, so it is picked once.
  useEffect(() => {
    if (!required || paid) return
    try { const v = localStorage.getItem(PAID_KEY); if (v === '2w' || v === 'mo' || v === 'all') setPaidRaw(v) } catch { /* none kept */ }
  }, [required, paid, setPaidRaw])
  const today = data.today ?? ''
  // "See all" (owner, 10 December 2026): both schedules, over the period picked below.
  const all = paid === 'all'
  const span = useSpan(today)
  const picked = all ? (span.range ? { ...span.range, prev: '', next: '' } : null) : paid && today ? periodOfPaid(paid as Paid, at || today, data.anchors ?? []) : null
  const [card, setCard] = useState<{ row: ApprovalRow; deny: boolean } | null>(null)
  const [req, setReq] = useState<{ row: QueueRow; deny: boolean } | null>(initial?.request ? { row: [...initialData.wait, ...initialData.others, ...initialData.done].find(r => r.key === initial.request)!, deny: false } : null)
  const [drawer, setDrawer] = useState<number | null>(null)
  const [history, setHistory] = useState<{ id: number; data: HistoryData | null; error: string | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<ToastState | null>(null)
  const [pdf, setPdf] = useState<{ url: string; title: string; fallbackName: string } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  useEffect(() => {
    if (drawer === null) return
    let off = false
    api.getEntryHistory({ id: drawer }).then(
      r => { if (!off) setHistory(r.ok ? { id: drawer, data: r.data, error: null } : { id: drawer, data: null, error: r.error }) },
      () => { if (!off) setHistory({ id: drawer, data: null, error: 'The history could not be read. Try again in a moment.' }) },
    )
    return () => { off = true }
  }, [drawer, api])

  const say = (text: string, error = false) => {
    if (timer.current) clearTimeout(timer.current)
    setToast({ text, error })
    timer.current = setTimeout(() => setToast(null), 4200)
  }
  const reload = async () => {
    try { const r = await api.getQueue(); if (r.ok) setData(r.data); else say(r.error, true) } catch { say('The list could not be read again. Reload the page.', true) }
  }

  // Time corrections and time off: decided here, as in part 1.
  const decide = async (r: ApprovalRow, decision: 'approve' | 'deny', note?: string) => {
    setBusy(true)
    try {
      if (r.type === 'correction') {
        const res = await api.decideCorrection({ id: r.id, decision, note })
        if (!res.ok) {
          if (res.overlap) { setCard({ row: { ...r, overlap: res.error }, deny: false }); return }
          return say(res.error, true)
        }
        setCard(null)
        say(res.toast)
      } else {
        const res = await api.decideTimeOff({ id: r.id, decision, note })
        if (!res.ok) return say(res.error, true)
        setCard(null)
        say(decision === 'approve' ? `Time off approved. ${r.name.split(' ')[0]} gets a notification.` : `Time off denied. ${r.name.split(' ')[0]} gets the reason.`)
      }
      void reload()
      router.refresh()
    } catch (e) {
      say(failText(e), true)
    } finally {
      setBusy(false)
    }
  }

  // Time off, reimbursements and extra hours: decided on their card (7C, 9C, 10D).
  const decideRequest = async (r: QueueRow, decision: 'approve' | 'deny', note?: string, items?: ItemDecision[]) => {
    const k = r.request?.kind
    if (!k) return
    setBusy(true)
    try {
      const body = { id: r.id, decision, note }
      // Several receipts: each one's decision, or all of them one way (the row's Approve, the card's Decline all).
      const res = k === 'rmb-report'
        ? await api.decideReimbursementReport({ reportId: r.id, decisions: items ?? (r.request?.items ?? []).filter(i => i.state === 'pending').map(i => ({ id: i.id, decision, note })), version: r.request?.version })
        : k === 'off' ? await api.decideTimeOff(body) : k === 'off-cancel' ? await api.decideTimeOffCancel(body) : k === 'rmb' ? await api.decideReimbursement({ ...body, version: r.request?.version }) : k === 'adv' ? await api.decideAdvance(body) : await api.decideExtraHours(body)
      if (!res.ok) {
        // Changed since it was opened: the list reads it again, so the next look is the request as it is now.
        if (res.error === RMB_CHANGED) { setReq(null); void reload() }
        return say(res.error, true)
      }
      setReq(null)
      const first = r.name.split(' ')[0]
      say('toast' in res && typeof res.toast === 'string' ? res.toast : decision === 'approve' ? `Time off approved. ${first} gets a notification.` : `Time off denied. ${first} gets the reason.`)
      void reload()
      router.refresh()
    } catch (e) {
      say(failText(e), true)
    } finally {
      setBusy(false)
    }
  }

  const inScope = (r: QueueRow) => !required || (!!paid && !!picked && inPeriod(r, paid, who, picked))
  const tabList = (t: Tab) => (t === 'wait' ? data.wait : t === 'others' ? data.others : data.done).filter(inScope)
  const list = tabList(tab)
  // See all: newest first, in months (owner, 10 December 2026).
  const shown0 = list.filter(r => filter === 'all' || r.type === filter)
  const shown = all ? [...shown0].sort((a, b) => (b.day ?? '').localeCompare(a.day ?? '')) : shown0
  const monthOf = (d?: string | null) => d ? new Date(`${d.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : 'No date'
  const perMonth = new Map<string, number>()
  if (all) for (const r of shown) perMonth.set(monthOf(r.day), (perMonth.get(monthOf(r.day)) ?? 0) + 1)
  const TAB_WORDS: Record<Tab, string> = { wait: 'waiting for you', others: 'with others', done: 'decided' }
  const count = (k: Filter) => list.filter(r => k === 'all' || r.type === k).length
  // The same people in other periods: said under the list, so nothing waiting is missed.
  const raw = tab === 'wait' ? data.wait : tab === 'others' ? data.others : data.done
  const elsewhere = required && paid && picked && !all ? raw.filter(r => inGroup(r, paid, who) && !inPeriod(r, paid, who, picked) && (filter === 'all' || r.type === filter)) : []
  const nearest = elsewhere.map(r => r.day ?? '').filter(Boolean).sort((a, b) => Math.abs(Date.parse(a) - Date.parse(today)) - Math.abs(Date.parse(b) - Date.parse(today)))[0] ?? null

  // Download CSV and Preview PDF (Tina, 22 December 2026): exactly the rows on screen, with the filters picked.
  const FILTER_WORDS: Record<Filter, string> = { all: 'all types', ts: 'timesheets', off: 'time off', rmb: 'reimbursements', xh: 'extra hours', cor: 'added time', adv: 'advances' }
  const scopeText = [
    `${shown.length} ${TAB_WORDS[tab]}`,
    FILTER_WORDS[filter],
    all ? (span.range ? `${span.range.label}, paid every 2 weeks and monthly` : null) : picked?.label ?? null,
    who === 'emp' ? 'employees' : who === 'con' ? 'contractors' : 'everyone',
  ].filter(Boolean).join(' · ')
  const fileBase = `approvals-${TAB_WORDS[tab].replace(/\s+/g, '-')}-${today}`
  const downloadCsv = () => {
    const url = URL.createObjectURL(new Blob([approvalsCsv(shown)], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url; a.download = `${fileBase}.csv`; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    say(`Exported ${fileBase}.csv`)
  }
  const previewPdf = () => {
    const q = new URLSearchParams({ keys: shown.slice(0, PDF_ROWS).map(r => r.key).join(','), tab, scope: scopeText })
    setPdf({ url: withViewAs(`/clocky-hours/approvals/pdf?${q}`), title: `Approvals: ${TAB_WORDS[tab]}`, fallbackName: `${fileBase}.pdf` })
  }

  const open = (r: QueueRow) => {
    if (r.request && !(r.done && r.href)) return setReq({ row: r, deny: false })
    if (r.href) return router.push(withViewAs(r.href))
    if (r.card) {
      if (r.card.type === 'correction' && r.card.state === 'approved' && r.card.entryId !== null) return setDrawer(r.card.entryId)
      setCard({ row: r.card, deny: false })
    }
  }
  const openable = (r: QueueRow) => !!r.href || !!r.card || !!r.request

  let dialog = null
  if (card) {
    const m = card.row
    const canDecide = m.canDecide && tab === 'wait'
    {
      const [date, time] = split(m.when)
      dialog = <CorrectionReview key={m.key} who={m.name} goesTo={m.goesTo} state={m.state} date={date} time={`${time} (${formatDuration(m.seconds)})`} job={m.job} reason={m.reason}
        overlap={m.state === 'pending' ? m.overlap : null} canDecide={canDecide} denyFirst={card.deny} busy={busy}
        onClose={() => setCard(null)} onApprove={() => void decide(m, 'approve')} onDeny={note => void decide(m, 'deny', note)} />
    }
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] auto-rows-max content-start gap-4 leading-[normal]">
      <div>
        <Breadcrumb parents={['/clocky-hours']} now="Approvals" />
        <h1 className={`${PAGE_TITLE} mt-1.5`}>Approvals<PageHelp /></h1>
        <p className="m-0 mt-1 text-[13.5px] text-muted [text-wrap:pretty]">{data.subtitle}</p>
      </div>

      <Tabs<Tab> label="Approvals" value={tab} onChange={k => { setTab(k); setFilter('all') }}
        items={[{ key: 'wait', label: 'Waiting for you', count: required && !paid ? null : tabList('wait').length }, { key: 'others', label: 'With others', count: required && !paid ? null : tabList('others').length }, { key: 'done', label: 'Decided', count: required && !paid ? null : tabList('done').length }]} />
      {required && (
        <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <div className="flex flex-col gap-[5px]">
            <span className={FIELD_LABEL}>Paid {!paid && <span className="text-[#c8323d] normal-case tracking-normal font-semibold">(pick one first)</span>}</span>
            <Segmented label="How they are paid" options={PAID_OPTIONS_ALL} value={paid || null} onChange={setPaid} />
          </div>
          {all ? span.picker : <div className={`flex flex-col gap-[5px] ${picked ? '' : 'opacity-40 pointer-events-none'}`} aria-disabled={!picked}>
            <span className={FIELD_LABEL}>{paid === 'mo' ? 'Month' : 'Pay period'}</span>
            <span className="inline-flex items-center gap-1 h-[40px]">
              <button type="button" aria-label="Earlier" title="Earlier" disabled={!picked} onClick={() => picked && setAt(picked.prev)} className={STEP_BTN}><Chevron d="M15 18l-6-6 6-6" /></button>
              <span className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink px-1 whitespace-nowrap">{picked ? picked.label : 'Pick how they are paid'}</span>
              <button type="button" aria-label="Later" title="Later" disabled={!picked || picked.next > today} onClick={() => picked && setAt(picked.next)} className={STEP_BTN}><Chevron d="M9 18l6-6-6-6" /></button>
            </span>
          </div>}
          <div className={`flex flex-col gap-[5px] ${picked ? '' : 'opacity-40 pointer-events-none'}`} aria-disabled={!picked}>
            <span className={FIELD_LABEL}>Type</span>
            <Segmented label="Type" options={WHO_OPTIONS} value={who} onChange={setWho} />
          </div>
        </div>
      )}
      {(!required || paid) && <div className="flex items-center gap-3 flex-wrap">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map(([k, label]) => {
            const on = filter === k
            return (
              <button key={k} type="button" aria-pressed={on} onClick={() => setFilter(k)}
                className={`inline-flex items-center gap-1.5 border rounded-full px-[11px] py-1.5 font-(family-name:--font-display) font-bold text-[12px] cursor-pointer ${on ? 'bg-tn-primary border-tn-primary text-[#ffffff]' : 'bg-white border-slate-200 text-foreground'}`}>
                {label}<span className="text-[11px] tabular-nums lining-nums opacity-80">{count(k)}</span>
              </button>
            )
          })}
        </div>
        {shown.length > 0 && (
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={downloadCsv} className={BTN_WHITE}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={DOWN} /></svg>Download CSV
            </button>
            <button type="button" onClick={previewPdf} className={BTN_WHITE}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={EYE} /></svg>Preview PDF
            </button>
          </div>
        )}
      </div>}
      <PdfPreview request={pdf} onClose={() => setPdf(null)} />
      {all && span.range && (
        <p className="m-0 text-[13px] text-muted"><strong className="text-tn-ink">{shown.length} {TAB_WORDS[tab]}</strong> from {span.range.label} · {who === 'emp' ? 'employees' : who === 'con' ? 'contractors' : 'everyone'}, paid every 2 weeks and monthly</p>
      )}

      {required && !paid ? (
        <div className="bg-white border-[1.5px] border-dashed border-[#e0c25a] rounded-[14px] px-5 py-12 flex flex-col items-center gap-1.5 text-center">
          <div className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">Pick how they are paid to see the list</div>
          <div className="text-[13px] text-muted">Every 2 weeks: the payroll employees and the contractors paid every 2 weeks. Monthly: the contractors paid by the month.</div>
        </div>
      ) : shown.length > 0 ? (
        <>
          <div className="flex flex-col gap-px bg-[var(--row-rule)] border border-[var(--panel-border)] rounded-[14px] overflow-hidden">
            {shown.map((r, i) => {
              const T = TYPES[r.type]
              const canOpen = openable(r)
              const m = monthOf(r.day)
              const head = all && (i === 0 || monthOf(shown[i - 1].day) !== m)
              return (
                <Fragment key={r.key}>
                {head && (
                  <div className="flex justify-between gap-3 flex-wrap bg-[#f7f8fa] px-[18px] py-2 font-(family-name:--font-display) font-extrabold text-[11.5px] tracking-[.08em] uppercase text-muted">
                    <span>{m}</span><span>{perMonth.get(m)} {TAB_WORDS[tab]}</span>
                  </div>
                )}
                <div role={canOpen ? 'button' : undefined} tabIndex={canOpen ? 0 : undefined} aria-label={canOpen ? `${r.name}, ${T.label.toLowerCase()}: open` : undefined}
                  onClick={canOpen ? () => open(r) : undefined}
                  onKeyDown={canOpen ? e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(r) } } : undefined}
                  className={`${ROW_GRID} bg-white hover:bg-[var(--row-hover)] ${canOpen ? 'cursor-pointer focus-visible:outline-2 focus-visible:outline-tn-teal focus-visible:-outline-offset-2' : ''}`}>
                  <div className="flex items-center gap-[11px] min-w-0">
                    <span className="flex-none w-9 h-9 rounded-full bg-tn-primary text-[#ffffff] text-[12px] font-bold flex items-center justify-center">{r.initials}</span>
                    <div className="min-w-0 flex flex-col gap-[3px]">
                      <span className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink leading-[1.25] whitespace-nowrap">{r.name}</span>
                      <span className="flex items-center gap-1.5 text-[12px] text-muted"><span className="w-2 h-2 rounded-full" style={{ background: r.team?.color ?? 'var(--faint)' }} />{r.team?.name ?? 'No team'}</span>
                    </div>
                  </div>
                  <div className="min-w-0 flex flex-col gap-[5px]">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={PILL} style={{ background: T.bg, color: T.fg }}>{T.label}</span>
                      <span className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink tabular-nums lining-nums">{r.main}</span>
                      {all && r.cadence && <span className={PILL} style={{ background: 'var(--bdg-slate-bg)', color: 'var(--bdg-slate-fg)' }}>{r.cadence === 'monthly' ? 'Monthly' : 'Every 2 weeks'}</span>}
                    </div>
                    <span className="text-[13px] text-foreground tabular-nums lining-nums">{r.sub}</span>
                    {/* With others: what is done here, and who it waits on in the next column (owner, 1 December 2026). */}
                    {tab === 'others' && r.waitingOn
                      ? r.progress && <span className="text-[12px] text-[#0d7a4f] font-semibold">{r.progress}</span>
                      : r.flag && <span className={`${pillClass(r.flag.tone)} self-start`}>{r.flag.text}</span>}
                    {tab === 'others' && r.waitingOn && <span className="text-[11.5px] text-muted">{r.asked}</span>}
                  </div>
                  {tab === 'others' && r.waitingOn ? (
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span className="flex-none w-[30px] h-[30px] rounded-full text-[10.5px] font-bold flex items-center justify-center"
                        style={r.waitingOn.self ? { background: 'var(--warn-bg)', color: 'var(--warn-fg)' } : { background: 'var(--role-bg)', color: 'var(--color-tn-ink)' }}>{r.waitingOn.initials}</span>
                      <div className="min-w-0 flex flex-col gap-0.5">
                        <span className="text-[11px] font-(family-name:--font-display) font-extrabold tracking-[.06em] uppercase text-muted">Waiting on</span>
                        <span className="font-(family-name:--font-display) font-extrabold text-[13.5px] text-tn-ink leading-[1.25]">{r.waitingOn.name}</span>
                        <span className="text-[12.5px] font-semibold" style={{ color: r.waitingOn.self ? 'var(--warn-fg)' : 'var(--bdg-blue-fg)' }}>{r.waitingOn.step}</span>
                        {r.waitingOn.since && <span className="text-[11.5px] text-muted [text-wrap:pretty]">{r.waitingOn.since}</span>}
                      </div>
                    </div>
                  ) : (
                    <div className="min-w-0 flex flex-col gap-1">
                      {r.why && <span className="text-[13px] text-foreground leading-normal [text-wrap:pretty]">{r.why}</span>}
                      <span className="text-[11.5px] text-muted">{r.asked}</span>
                    </div>
                  )}
                  <div className="min-w-0 flex items-center justify-end gap-2">
                    {tab === 'wait' && r.request?.canDecide && (
                      <>
                        <button type="button" disabled={busy} onClick={e => { e.stopPropagation(); setReq({ row: r, deny: true }) }}
                          className={BTN.smallWhiteDanger}>{r.request.denyLabel}</button>
                        <button type="button" disabled={busy} onClick={e => { e.stopPropagation(); void decideRequest(r, 'approve') }}
                          className={BTN.smallNavy}>
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.navy} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>{r.request.approveLabel}
                        </button>
                      </>
                    )}
                    {tab === 'wait' && r.type !== 'ts' && r.card && (
                      <>
                        <button type="button" disabled={busy} onClick={e => { e.stopPropagation(); setCard({ row: r.card!, deny: true }) }}
                          className={BTN.smallWhiteDanger}>Decline</button>
                        <button type="button" disabled={busy} onClick={e => { e.stopPropagation(); if (r.card!.overlap) setCard({ row: r.card!, deny: false }); else void decide(r.card!, 'approve') }}
                          className={BTN.smallNavy}>
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.navy} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>Approve
                        </button>
                      </>
                    )}
                    {(tab === 'wait' || tab === 'others') && r.type === 'ts' && r.href && (
                      <button type="button" onClick={e => { e.stopPropagation(); open(r) }} className={BTN_WHITE}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={EYE} /></svg>
                        {tab === 'wait' ? 'Review' : 'Open'}
                      </button>
                    )}
                    {tab === 'others' && !(r.type === 'ts' && r.href) && !r.waitingOn && (
                      <span className="text-[12px] text-[var(--chip-neutral-fg)] bg-[var(--chip-neutral-bg)] rounded-full px-[11px] py-[5px] whitespace-nowrap">{r.own ? `Yours, with ${r.ownerName}` : `With ${r.ownerName}`}</span>
                    )}
                    {tab === 'done' && r.done && (
                      <div className="flex flex-col items-end gap-1 max-w-full text-right">
                        <span className={pillClass(r.done.tone)}>{r.done.label}</span>
                        <span className="text-[11.5px] text-muted leading-[1.4] [text-wrap:pretty]">{r.done.by}</span>
                      </div>
                    )}
                  </div>
                </div>
                </Fragment>
              )
            })}
          </div>
          <p className="m-0 text-[12px] text-muted leading-normal">{data.note}</p>
        </>
      ) : (
        <div className="bg-white border border-[var(--panel-border)] rounded-[14px] px-5 py-12 flex flex-col items-center gap-2 text-center">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#cbd2da" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
          <div className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">{tab === 'wait' ? 'Nothing waiting for you' : tab === 'others' ? 'Nothing with anyone else' : 'Nothing decided yet'}</div>
          <div className="text-[13px] text-muted">New requests also arrive in the bell.</div>
        </div>
      )}
      {elsewhere.length > 0 && (
        <p className="m-0 -mt-1 text-[13px] text-[#8a6d1a] bg-[#fdf8e7] border border-[#f0e2a8] rounded-[10px] px-3 py-2">
          {elsewhere.length} more {tab === 'wait' ? 'waiting for you' : tab === 'others' ? 'with others' : 'decided'} in other {paid === 'mo' ? 'months' : 'pay periods'}.{' '}
          {nearest && <button type="button" onClick={() => setAt(nearest)} className="font-bold text-tn-teal underline cursor-pointer">Go to {periodOfPaid(paid as Paid, nearest, data.anchors ?? []).label}</button>}
        </p>
      )}

      {dialog}
      {req?.row.request && (
        <RequestCard key={req.row.key} card={req.row.request} who={req.row.name} initials={req.row.initials} team={req.row.team} asked={req.row.asked}
          busy={busy} denyFirst={req.deny} onClose={() => setReq(null)}
          onApprove={() => void decideRequest(req.row, 'approve')} onDeny={note => void decideRequest(req.row, 'deny', note)}
          onDecideItems={items => void decideRequest(req.row, 'approve', undefined, items)} />
      )}
      {drawer !== null && (
        <HistoryDrawer history={history?.id === drawer ? history.data : null} error={history?.id === drawer ? history.error : null} onClose={() => setDrawer(null)} />
      )}
      <Toast toast={toast} />
    </div>
  )
}
