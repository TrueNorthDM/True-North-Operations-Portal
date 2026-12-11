'use client'

/**
 * Clocky > Reports (Clocky part 2, Reports.dc.html): 12A everyone, 12B a
 * Team Leader's team (hours only), 12C the PDF preview. The filters change
 * the address and the server reads the report again (lib/timeclock/reports-data.ts).
 */

import { PageHelp } from '@/components/manual/PageHelp'
import { DATE_FIELD_CLASS } from '@/lib/ui/fields'
import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { withViewAs } from '@/components/ViewAsKeeper'
import { PdfWindow } from '@/components/clocky/invoices/InvoicePdfModal'
import { FieldLabel, Icon, LabeledSelect, Toast, type ToastState } from '@/components/clocky/entries/ui'
import type { ReportPage } from '@/lib/timeclock/reports-data'
import { reportSearch as search, type ReportQuery, type ReportView, type TimesheetStatus } from '@/lib/timeclock/reports'
import { Pill, type PillColor } from '@/components/ui/Pill'
import { PAID_KEY, PAID_OPTIONS, WHO_OPTIONS } from '@/lib/timeclock/approval-filters'
import { fitOnePage, pagePx, sheetPages } from '@/lib/timeclock/receipt-pages'
import { ReportSheet } from './ReportSheet'
import { DateField } from '@/components/ui/DateField'
import { BTN } from '@/lib/ui/buttons'
import { Segmented } from '@/components/ui/Segmented'
import { PAGE_TITLE, FIELD_LABEL } from '@/lib/ui/type'

const LABEL = FIELD_LABEL
const WHITE_BTN = BTN.white
/** The arrows beside the period. */
const STEP_BTN = 'w-8 h-8 rounded-[9px] flex items-center justify-center text-tn-ink hover:bg-white disabled:opacity-35 disabled:hover:bg-transparent disabled:cursor-default'
const TONE = { ink: 'text-tn-ink', ok: 'text-[#0d7a4f]', bad: 'text-[#c8323d]' } as const
/** The timesheet's pill (Tina, 8 December 2026): not sent waits on the person, sent waits on the approver. */
const TS_PILL: Record<TimesheetStatus, PillColor> = { not_sent: 'amber', waiting: 'blue', approved: 'green', returned: 'red' }
type TsFilter = 'all' | 'not_sent' | 'waiting'
const TS_FILTER = [{ key: 'all', label: 'Everyone' }, { key: 'not_sent', label: 'Not sent' }, { key: 'waiting', label: 'Waiting' }] as const
/** The people columns: one more with the Timesheet column. */
const PERSON_GRID = 'grid-cols-[minmax(180px,1.4fr)_90px_80px_90px_90px_110px] min-w-[640px]'
const PERSON_GRID_TS = 'grid-cols-[minmax(180px,1.4fr)_90px_80px_90px_90px_130px_110px] min-w-[770px]'
/** A whole day the report can read: a typed year passes through 0002 and 0202 before 2026, so those wait. */
const fullDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= '2000-01-01' && !Number.isNaN(Date.parse(d))

export function ReportsView({ page, made, startPdf = false, linked = true, canExport = true, payroll = false }: { page: ReportPage; made: string; startPdf?: boolean; linked?: boolean; canExport?: boolean; payroll?: boolean }) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [pdf, setPdf] = useState(startPdf)
  const [toast, setToast] = useState<ToastState | null>(null)
  const [range, setRange] = useState({ from: page.from, to: page.to })
  // Whose timesheet to show: everyone, only who has not sent it, or who waits for approval (Tina, 8 December 2026).
  const [tsFilter, setTsFilter] = useState<TsFilter>('all')
  // router.replace keeps this component: when the server answers with another
  // period, the From and To boxes follow it (set while rendering, not in an effect).
  const [shown, setShown] = useState({ from: page.from, to: page.to })
  if (shown.from !== page.from || shown.to !== page.to) {
    setShown({ from: page.from, to: page.to })
    setRange({ from: page.from, to: page.to })
  }
  const q = page.query
  const v = page.view
  // Paid picks the period that goes with it: every 2 weeks, the pay period; monthly, the month. Remembered for next time.
  const pickPaid = (v: '2w' | 'mo') => {
    try { localStorage.setItem(PAID_KEY, v) } catch { /* only a convenience */ }
    go({ paid: v, kind: v === '2w' ? 'pp' : 'month', at: undefined, from: undefined, to: undefined })
  }
  const go = (patch: Partial<ReportQuery>) => {
    if (!linked) return
    const next = { ...q, ...patch }
    const s = search(next)
    startTransition(() => router.replace(withViewAs(`/clocky-hours/reports${s ? `?${s}` : ''}`), { scroll: false }))
  }  // The choice made before, on this or another page, picks it again here.
  useEffect(() => {
    if (!page.needsPaid || !linked) return
    try { const v = localStorage.getItem(PAID_KEY); if (v === '2w' || v === 'mo') pickPaid(v) } catch { /* none kept */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.needsPaid, linked])

  // Each date applies as soon as both make a range, not only when the box loses focus.
  const pickDay = (patch: Partial<typeof range>) => {
    const next = { ...range, ...patch }
    setRange(next)
    if (fullDay(next.from) && fullDay(next.to) && next.from <= next.to && (next.from !== page.from || next.to !== page.to)) go({ from: next.from, to: next.to })
  }
  const qs = search(q)
  const csv = async () => {
    try {
      const res = await fetch(withViewAs(`/clocky-hours/reports/csv${qs ? `?${qs}` : ''}`))
      if (!res.ok) throw new Error(await res.text())
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url; a.download = `${page.file}.csv`; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      setToast({ text: `Exported ${page.file}.csv` })
    } catch {
      setToast({ text: 'The CSV could not be made. Try again in a moment.', error: true })
    }
    setTimeout(() => setToast(null), 4200)
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex items-end justify-between gap-3.5 flex-wrap">
        <div>
          <Breadcrumb parents={['/clocky-hours']} now="Reports" />
          <h1 className={PAGE_TITLE}>Reports<PageHelp /></h1>
          <p className="m-0 mt-1 text-[13.5px] text-muted">{page.scopeLine}</p>
        </div>
        {(canExport || payroll) && <div className="flex gap-2">
          {payroll && <Link href={withViewAs('/clocky-hours/reports/payroll')} className={WHITE_BTN}>Payroll summary</Link>}
          {payroll && <Link href={withViewAs('/clocky-hours/reports/balances')} className={WHITE_BTN}>Time off balances</Link>}
          {canExport && <>
          <button type="button" onClick={() => void csv()} className={WHITE_BTN}><Icon d="M12 3v12M7 10l5 5 5-5M5 21h14" size={15} color="#1E9E6A" width={2.2} />CSV</button>
          <button type="button" onClick={() => setPdf(true)} className={WHITE_BTN}><Icon d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" size={15} color="#1E9E6A" width={2.2} />Preview PDF</button>
          </>}
        </div>}
      </div>

      {/* How the people are paid comes first, then the type (Tina and the owner, 9 December 2026). */}
      {page.scope !== 'own' && (
        <div className="flex flex-wrap gap-x-5 gap-y-3 items-end">
          <div className="flex flex-col gap-[5px]">
            <span className={LABEL}>Paid {!q.paid && <span className="text-[#c8323d] normal-case tracking-normal font-semibold">(pick one first)</span>}</span>
            <Segmented label="How they are paid" options={PAID_OPTIONS} value={q.paid ?? null} onChange={pickPaid} />
          </div>
          <div className={`flex flex-col gap-[5px] ${q.paid ? '' : 'opacity-40 pointer-events-none'}`} aria-disabled={!q.paid}>
            <span className={LABEL}>Type</span>
            <Segmented label="Type" options={WHO_OPTIONS} value={q.who ?? 'all'} onChange={k => go({ who: k === 'all' ? undefined : k })} />
          </div>
        </div>
      )}
      {/* On a phone the month goes on its own line under Period, and Team, Person and Client take the full width. */}
      <div className={`flex flex-wrap gap-2.5 items-end ${page.needsPaid ? 'opacity-40 pointer-events-none' : ''}`}>
        <div className="flex flex-col gap-[5px]">
          <span className={LABEL}>Period</span>
          <Segmented label="Period" options={[{ key: 'month', label: 'Month' }, { key: 'pp', label: 'Pay period' }, { key: 'quarter', label: 'Quarter' }, { key: 'custom', label: 'Custom' }] as const} value={q.kind} onChange={k => go({ kind: k, from: undefined, to: undefined, at: undefined })} />
        </div>
        {q.kind === 'custom' ? (
          <div className="flex items-end gap-2">
            <label className="flex flex-col gap-[5px]"><FieldLabel>From</FieldLabel>
              <DateField value={range.from} max={range.to} onChange={v => pickDay({ from: v })} className={DATE_FIELD_CLASS} /></label>
            <label className="flex flex-col gap-[5px]"><FieldLabel>To</FieldLabel>
              <DateField value={range.to} min={range.from} onChange={v => pickDay({ to: v })} className={DATE_FIELD_CLASS} /></label>
          </div>
        ) : (
          <span className="max-md:basis-full inline-flex items-center gap-1 pb-1 max-md:pb-0">
            {/* Earlier and later periods (owner, 8 December 2026). */}
            {page.steps && <button type="button" aria-label="Previous period" title="Previous period" onClick={() => go({ at: page.steps!.prev })} className={STEP_BTN}><Icon d="M15 18l-6-6 6-6" size={16} color="currentColor" width={2.2} /></button>}
            <span className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink px-1 whitespace-nowrap leading-[normal]">{v.label}</span>
            {page.steps && <button type="button" aria-label="Next period" title={page.steps.next ? 'Next period' : 'This is the latest period'} disabled={!page.steps.next} onClick={() => page.steps?.next && go({ at: page.steps.next })} className={STEP_BTN}><Icon d="M9 18l6-6-6-6" size={16} color="currentColor" width={2.2} /></button>}
          </span>
        )}
        {page.scope === 'all' && <div className="w-full md:w-[170px]"><LabeledSelect label="Team" value={q.team} search onChange={t => go({ team: t, person: 'all' })} options={page.options.teams} /></div>}
        {page.scope !== 'own' && <div className="w-full md:w-[190px]"><LabeledSelect label="Person" value={q.person} search onChange={p => go({ person: p })} options={page.options.people} /></div>}
        <div className="w-full md:w-[200px]"><LabeledSelect label="Client" value={q.client} onChange={c => go({ client: c })} options={page.options.clients} /></div>
        <div className="flex flex-col gap-[5px]">
          <span className={LABEL}>Billable</span>
          <Segmented label="Billable" options={[{ key: 'all', label: 'All' }, { key: 'yes', label: 'Billable' }, { key: 'no', label: 'Not billable' }] as const} value={q.bill} onChange={k => go({ bill: k })} />
        </div>
      </div>

      {page.needsPaid ? (
        <div className="bg-white border-[1.5px] border-dashed border-[#e0c25a] rounded-[14px] px-5 py-12 flex flex-col items-center gap-1.5 text-center">
          <div className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">Pick how they are paid to see the report</div>
          <div className="text-[13px] text-muted">Every 2 weeks: the payroll employees and the contractors paid every 2 weeks. Monthly: the contractors paid by the month.</div>
        </div>
      ) : <>
      <div className={`grid grid-cols-2 gap-3 ${v.cards.length > 5 ? 'lg:grid-cols-3 xl:grid-cols-6' : 'lg:grid-cols-5'}`}>
        {v.cards.map(c => {
          const body = (<>
            <span className={LABEL}>{c.label}</span>
            <span className={`font-(family-name:--font-display) font-black text-[24px] tabular-nums lining-nums whitespace-nowrap ${TONE[c.tone]}`}>{c.val}</span>
            <span className="text-[12px] text-muted tabular-nums lining-nums">{c.sub}</span>
          </>)
          const box = 'bg-white border border-[var(--panel-border)] rounded-[14px] px-4 py-3.5 flex flex-col gap-1 min-w-0 leading-[normal]'
          // The timesheets card shows only who has not sent theirs.
          return c.filter
            ? <button key={c.label} type="button" onClick={() => { setTsFilter(c.filter === 'waiting' ? 'waiting' : 'not_sent'); document.getElementById('by-person')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }} className={`${box} text-left cursor-pointer hover:border-tn-teal`} title="Show only who has not sent theirs">{body}</button>
            : <div key={c.label} className={box}>{body}</div>
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-3.5 items-stretch">
        <div className="bg-white border border-[var(--panel-border)] rounded-[14px] px-[18px] py-4 flex flex-col gap-3 leading-[normal]">
          <div className="flex justify-between items-baseline gap-2.5"><span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">Hours by client, by month</span><span className="text-[12px] text-muted">{v.chart.range}</span></div>
          <div className="grid grid-cols-[44px_repeat(4,minmax(0,1fr))] gap-3.5 items-end h-[220px]">
            <div className="h-full flex flex-col justify-between text-[10.5px] text-[#a3aebb] text-right tabular-nums lining-nums">{v.chart.axis.map(a => <span key={a}>{a}</span>)}</div>
            {v.chart.months.map(m => (
              <div key={m.label} className="h-full flex flex-col justify-end items-center gap-1.5">
                <span className="text-[11.5px] font-bold text-tn-ink tabular-nums lining-nums">{m.total}</span>
                <div title={m.tip} className="w-[58%] flex flex-col-reverse rounded-t-[6px] rounded-b-[2px] overflow-hidden" style={{ height: `${m.height}%`, outline: m.ring ? '2px solid #1E7D7F' : '0', outlineOffset: 2 }}>
                  {m.segs.map((g, k) => <span key={k} style={{ height: `${g.share}%`, background: g.color }} />)}
                </div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-[44px_repeat(4,minmax(0,1fr))] gap-3.5 -mt-1.5"><span />{v.chart.months.map(m => <span key={m.label} className="text-center font-(family-name:--font-display) font-extrabold text-[11px] tracking-[.06em] uppercase text-muted">{m.label}</span>)}</div>
          <div className="flex flex-wrap gap-x-3.5 gap-y-1.5">{v.chart.legend.map(l => <span key={l.label} className="flex items-center gap-1.5 text-[12px] text-foreground"><span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: l.color }} />{l.label}</span>)}</div>
        </div>
        <div className="flex flex-col gap-3.5">
          <div className="bg-white border border-[var(--panel-border)] rounded-[14px] px-[18px] py-4 flex flex-col gap-2.5 flex-1 leading-[normal]">
            <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">By team</span>
            {v.byTeam.map(t => (
              <div key={t.team} className="grid grid-cols-[110px_minmax(0,1fr)_70px] gap-2.5 items-center text-[12.5px]">
                <span className="text-tn-ink font-semibold whitespace-nowrap overflow-hidden text-ellipsis">{t.team}</span>
                <span className="h-2.5 rounded-full bg-[#f1f3f6] overflow-hidden flex"><span className="rounded-full" style={{ width: `${t.width}%`, background: t.color }} /></span>
                <span className="text-right text-foreground tabular-nums lining-nums">{t.val}</span>
              </div>
            ))}
            {!v.byTeam.length && <span className="text-[12.5px] text-muted">No hours in this period.</span>}
          </div>
          <div className="bg-white border border-[var(--panel-border)] rounded-[14px] px-[18px] py-4 flex flex-col gap-2.5 leading-[normal]">
            <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">Billable vs not</span>
            <div className="flex h-3.5 rounded-full overflow-hidden bg-[#f1f3f6]"><span style={{ width: `${v.bill.share}%`, background: '#1E9E6A' }} /><span className="flex-1 bg-[#cbd2da]" /></div>
            <div className="flex justify-between text-[12.5px] tabular-nums lining-nums"><span className="text-[#0d7a4f] font-bold">Billable {v.bill.yes}</span><span className="text-[#5b6b82] font-semibold">Not billable {v.bill.no}</span></div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-3.5 items-start">
        <div className="bg-white border border-[var(--panel-border)] rounded-[14px] overflow-hidden leading-[normal]">
          <div id="by-person" className="scroll-mt-[90px] px-4 py-[10px] min-h-[47px] flex items-center justify-between gap-3 flex-wrap border-b border-[var(--panel-border)]">
            <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">By person</span>
            {v.tsColumn && <span className="inline-flex items-center gap-2"><span className="text-[12px] text-muted">Timesheet</span><Segmented label="Timesheet" options={TS_FILTER} value={tsFilter} onChange={setTsFilter} /></span>}
          </div>
          {/* Only the table scrolls sideways; its title stays. */}
          <div className="overflow-x-auto">
          <div className={`grid ${v.tsColumn ? PERSON_GRID_TS : PERSON_GRID} bg-subtle border-b border-[var(--panel-border)]`}>
            {v.personHeads.map((h, k) => <div key={h} className={`px-3 py-[9px] font-(family-name:--font-display) font-extrabold text-[10px] tracking-[.08em] uppercase text-muted whitespace-nowrap ${k ? 'text-right' : 'text-left sticky left-0 z-[1] bg-subtle max-md:w-[170px]'}`}>{h}</div>)}
          </div>
          {v.byPerson.filter(p => tsFilter === 'all' || p.tsStatus === tsFilter).map(p => (
            <div key={p.id} className={`group grid ${v.tsColumn ? PERSON_GRID_TS : PERSON_GRID} items-center border-b border-[var(--row-rule)] text-[12.5px] tabular-nums lining-nums hover:bg-[#f8f7f3]`}>
              {/* The name stays in view when the table scrolls sideways (a phone). */}
              <div className="sticky left-0 z-[1] self-stretch bg-white group-hover:bg-[#f8f7f3] max-md:w-[170px] px-3 py-2 flex items-center gap-[9px] min-w-0">
                <span className="w-[26px] h-[26px] rounded-full bg-tn-primary text-[#ffffff] font-(family-name:--font-display) font-extrabold text-[10px] flex items-center justify-center flex-none">{p.ini}</span>
                <span className="flex flex-col min-w-0">
                  <span className="font-(family-name:--font-display) font-bold text-[13px] text-tn-ink whitespace-nowrap max-md:truncate">{p.name}</span>
                  <span className="flex items-center gap-[5px] text-[11px] text-muted"><span className="w-1.5 h-1.5 rounded-full" style={{ background: p.teamColor }} />{p.team}</span>
                </span>
              </div>
              <div className="px-3 py-2 text-right text-tn-ink font-bold">{p.hours}</div>
              <div className="px-3 py-2 text-right text-foreground">{p.billPct}</div>
              <div className="px-3 py-2 text-right text-muted">{p.allowance}</div>
              <div className="px-3 py-2 text-right" style={{ color: p.overTone === 'bad' ? '#c8323d' : p.overTone === 'warn' ? '#8a6d1a' : '#cbd2da', fontWeight: p.overTone === 'none' ? 400 : 700 }}>{p.over}</div>
              {v.tsColumn && <div className="px-3 py-2 text-right">{p.tsStatus ? <Pill tone={TS_PILL[p.tsStatus]} text={p.timesheet} /> : <span className="text-muted">-</span>}</div>}
              <div className="px-3 py-2 text-right text-tn-ink font-semibold">{p.last}</div>
            </div>
          ))}
          </div>
        </div>
        <div className="bg-white border border-[var(--panel-border)] rounded-[14px] overflow-hidden leading-[normal]">
          <div className="px-4 py-[13px] font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink border-b border-[var(--panel-border)]">By client</div>
          <div className="grid grid-cols-[minmax(0,1fr)_90px_70px] bg-subtle border-b border-[var(--panel-border)] font-(family-name:--font-display) font-extrabold text-[10px] tracking-[.08em] uppercase text-muted">
            <div className="px-3 py-[9px]">Client</div><div className="px-3 py-[9px] text-right">Hours</div><div className="px-3 py-[9px] text-right">People</div>
          </div>
          {v.byClient.map(c => (
            <div key={c.label} className="grid grid-cols-[minmax(0,1fr)_90px_70px] items-center border-b border-[var(--row-rule)] text-[12.5px] tabular-nums lining-nums">
              <div className="px-3 py-[9px] flex items-center gap-2 min-w-0"><span className="w-[9px] h-[9px] rounded-[3px] flex-none" style={{ background: c.color }} /><span className="text-tn-ink font-semibold overflow-hidden text-ellipsis whitespace-nowrap">{c.label}</span></div>
              <div className="px-3 py-[9px] text-right text-tn-ink font-bold">{c.hours}</div>
              <div className="px-3 py-[9px] text-right text-foreground">{c.people}</div>
            </div>
          ))}
        </div>
      </div>
      </>}

      {pdf && canExport && (
        <ReportPdf view={v} scope={page.scopeText} file={page.file} made={made} href={`/clocky-hours/reports/pdf${qs ? `?${qs}` : ''}`} onClose={() => setPdf(false)}
          onDownloaded={() => { setToast({ text: 'Downloaded the report PDF.' }); setTimeout(() => setToast(null), 4200) }} />
      )}
      <Toast toast={toast} />
    </div>
  )
}

/** The report's preview (12C): one landscape page unless its rows run over, measured as the PDF maker measures it. */
function ReportPdf({ view, scope, file, made, href, onClose, onDownloaded }: {
  view: ReportView; scope: string; file: string; made: string; href: string; onClose: () => void; onDownloaded: () => void
}) {
  const sheet = useRef<HTMLDivElement>(null)
  const [pages, setPages] = useState(1)
  useEffect(() => {
    const el = sheet.current
    if (!el) return
    const watch = new ResizeObserver(() => {
      // In the sheet's own pixels: on a phone the window shows it smaller (860px at its zoom).
      const box = el.getBoundingClientRect()
      const k = box.width / 860 || 1
      const keeps = [...el.querySelectorAll('[data-keep]')].map(e => { const r = e.getBoundingClientRect(); return { top: (r.top - box.top) / k, height: r.height / k } })
      // As the PDF maker: a little over one page fits on one, a little smaller.
      const natural = box.height / k
      setPages(fitOnePage(natural, 860, true).fits ? 1 : sheetPages(natural, keeps, pagePx(860, true)).pages)
    })
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return (
    <PdfWindow landscape name={`${file}.pdf`} href={href} onClose={onClose} onDownloaded={onDownloaded}
      pages={`Preview, ${pages} page${pages === 1 ? '' : 's'}, landscape.`}>
      <div ref={sheet}><ReportSheet view={view} scope={scope} file={file} made={made} pages={pages} /></div>
    </PdfWindow>
  )
}
