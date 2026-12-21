// North Time > Reports > Payroll summary (owner and Tina, 12 November 2026):
// each US employee's REG and PTO hours for a pay period (or a month, quarter or any days), and the file Tina
// sends to Rippling. Super Admins and Finance only (payroll-summary-data.ts). Each person's timesheet
// (submitted, approved, sent back, not submitted) beside the hours, with a filter (Tina, 21 December 2026).

import { PageHelp } from '@/components/manual/PageHelp'
import { redirect } from 'next/navigation'
import { previewHref } from '@/lib/auth/view-as-server'
import { requireSurface } from '@/lib/access/resolve'
import { canSeePayroll, loadPayroll } from '@/lib/timeclock/payroll-summary-data'
import { inTimesheetFilter, parsePayrollQuery, payrollSearch, timesheetCounts, type PayrollLine, type TimesheetCell } from '@/lib/timeclock/payroll-summary'
import { TimesheetFilter } from '@/components/clocky/reports/TimesheetFilter'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { PayrollFilters } from '@/components/clocky/reports/PayrollFilters'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { BTN } from '@/lib/ui/buttons'
import { Avatar } from '@/components/Avatar'
import { Pill } from '@/components/ui/Pill'
import { CARD, PAGE_TITLE } from '@/lib/ui/type'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Payroll summary' }

/** The Directory's list: label row, hairline rows, one grid for both. */
const GRID = 'minmax(220px,2.2fr) minmax(70px,.7fr) minmax(110px,.9fr) minmax(76px,.7fr) minmax(80px,.8fr) minmax(170px,1.3fr) minmax(190px,1.8fr)'
const HEAD = 'font-(family-name:--font-display) font-extrabold text-[10.5px] tracking-[.08em] leading-[normal] uppercase text-muted'
const NUM = 'font-(family-name:--font-display) font-bold text-sm tabular-nums lining-nums text-right'
const STAT = 'font-(family-name:--font-display) font-extrabold text-[26px] leading-none tabular-nums lining-nums'

/** Hours as TSheets writes them: 80, 67.5, 11.25; a dash for none. */
const h = (n: number) => (n ? String(n) : '-')

function Status({ l }: { l: PayrollLine }) {
  const expected = l.expected
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {l.gap === 0 ? <Pill tone="green" text={`${expected} h`} />
        : l.gap < 0 ? <Pill tone="amber" text={`${-l.gap} h short`} tip={`${-l.gap} hours short of ${expected}`} />
        : <Pill tone="blue" text={`${l.gap} h over`} tip={`${l.gap} hours over ${expected}`} />}
      {l.pending > 0 && <Pill tone="gray" text={`${l.pending} h not approved`} />}
      {l.unpaid > 0 && <Pill tone="gray" text={`${l.unpaid} h unpaid time off`} tip="Unpaid time off is not in the file or the total" />}
    </span>
  )
}

/** Each pay period's timesheet: its state, a link to it, and the day under it (Tina, 21 December 2026). */
const MARK: Record<TimesheetCell['mark'], { tone: 'green' | 'blue' | 'red' | 'amber'; text: string; when: string }> = {
  approved: { tone: 'green', text: 'Approved', when: 'Approved' },
  recorded: { tone: 'green', text: 'Recorded', when: 'Recorded' },
  waiting: { tone: 'blue', text: 'Waiting for approval', when: 'Submitted' },
  back: { tone: 'red', text: 'Sent back to fix', when: 'Sent back' },
  none: { tone: 'amber', text: 'Not submitted', when: '' },
}
const shortDay = (iso: string, zone: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: zone })

function Timesheets({ cells, personId, zone, many }: { cells: TimesheetCell[]; personId: string; zone: string; many: boolean }) {
  return (
    <span className="flex flex-col items-start gap-1.5">
      {cells.map(c => {
        const m = MARK[c.mark]
        // A timesheet opens on its approval page; none yet opens the person's time entries.
        const href = c.submissionId != null ? `/clocky-hours/approvals/timesheet/${c.submissionId}` : `/clocky-hours?person=${personId}`
        const line = [many ? shortDay(`${c.from}T12:00:00Z`, 'UTC') + ' to ' + shortDay(`${c.to}T12:00:00Z`, 'UTC') : null, c.at && m.when ? `${m.when} ${shortDay(c.at, zone)}` : null].filter(Boolean).join(' · ')
        return (
          <span key={c.from} className="flex flex-col items-start gap-0.5">
            <Link href={href} className="no-underline hover:opacity-80"><Pill tone={m.tone} text={`${m.text} \u203a`} /></Link>
            {line && <span className="text-[11.5px] text-muted whitespace-nowrap">{line}</span>}
          </span>
        )
      })}
    </span>
  )
}

export default async function PayrollRoute({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const access = await requireSurface('clocky-reports')
  if (!(await canSeePayroll(access))) redirect(await previewHref('/clocky-hours/reports'))
  const page = await loadPayroll(parsePayrollQuery(await searchParams))
  if (!page) return <p role="alert" className="m-0 text-[13px] font-semibold text-[#c8323d]">The company pay period start is not set (North Time settings).</p>

  const flagged = page.lines.filter(l => l.gap !== 0).length
  const counts = timesheetCounts(page.lines.map(l => page.timesheets[l.personId] ?? []))
  const shown = page.lines.filter(l => inTimesheetFilter(page.timesheets[l.personId] ?? [], page.query.ts))
  const many = Object.values(page.timesheets).some(c => c.length > 1)
  const deducted = Object.values(page.deductions)
  const bonused = Object.values(page.bonuses)
  const sum = (k: 'reg' | 'pto' | 'holiday' | 'pending') => Math.round(page.lines.reduce((n, l) => n + l[k], 0) * 100) / 100
  const stats: { label: string; value: string; tone: string; note?: ReactNode }[] = [
    { label: 'US employees', value: String(page.lines.length), tone: 'text-tn-ink' },
    { label: 'Regular hours', value: String(sum('reg')), tone: 'text-tn-ink' },
    { label: 'Paid time off', value: String(sum('pto')), tone: 'text-tn-teal', note: sum('holiday') ? `Holidays apart: ${sum('holiday')} h` : null },
    {
      label: 'Timesheets approved', value: `${counts.approved} of ${counts.people}`, tone: 'text-tn-ink',
      note: <><b className="text-[var(--bdg-blue-fg)]">{counts.waiting} waiting</b> · <b className="text-[var(--bdg-red-fg)]">{counts.back} sent back</b> · <b className="text-[var(--bdg-orange-fg)]">{counts.none} not submitted</b></>,
    },
    { label: 'To check', value: String(flagged), tone: flagged ? 'text-[var(--bdg-orange-fg)]' : 'text-tn-ink', note: sum('pending') ? `${sum('pending')} h not approved yet` : null },
  ]

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex items-end justify-between gap-3.5 flex-wrap">
        <div>
          <Breadcrumb parents={['/clocky-hours', { href: '/clocky-hours/reports', label: 'Reports' }]} now="Payroll summary" />
          <h1 className={PAGE_TITLE}>Payroll summary<PageHelp /></h1>
          <p className="m-0 mt-1 text-[13.5px] text-muted">The hours each US employee recorded, as they go to Rippling. Nothing is topped up or capped: a row that is not {page.expected} hours is marked to check (less for someone whose week is shorter than 40 hours: the Weekly hours on their Work tab).</p>
        </div>
        {/* The file is always everyone: the timesheet filter is for the screen. */}
        <a href={`/clocky-hours/reports/payroll/csv?${payrollSearch({ ...page.query, ts: undefined })}`} className={BTN.white} download>Download CSV</a>
      </div>

      <PayrollFilters query={page.query} from={page.from} to={page.to} label={page.label} prev={page.prev} next={page.next} />

      <div className="grid grid-cols-5 gap-3.5 max-xl:grid-cols-3 max-md:grid-cols-2">
        {stats.map(s => (
          <div key={s.label} className={`${CARD} px-[22px] py-[18px]`}>
            <div className={HEAD}>{s.label}</div>
            <div className={`${STAT} mt-2.5 ${s.tone}`}>{s.value}</div>
            {s.note && <div className="mt-1.5 text-[12px] text-muted">{s.note}</div>}
          </div>
        ))}
      </div>

      <TimesheetFilter query={page.query} counts={counts} />

      <div className={`${CARD} overflow-x-auto`}>
        <div className="min-w-[860px]">
          <div className="grid gap-3.5 items-center px-[22px] py-[13px] bg-subtle border-b border-slate-200" style={{ gridTemplateColumns: GRID }}>
            <span className={HEAD}>Person</span>
            <span className={`${HEAD} text-right`}>REG</span>
            <span className={`${HEAD} text-right`}>PTO</span>
            <span className={`${HEAD} text-right`}>Holiday</span>
            <span className={`${HEAD} text-right`}>Total</span>
            <span className={HEAD}>Timesheet</span>
            <span className={HEAD}>Check</span>
          </div>
          {shown.map((l, i) => {
            const look = page.looks[l.personId]
            const name = `${l.fname} ${l.lname}`.trim()
            return (
              <div key={l.personId} className={`grid gap-3.5 items-center px-[22px] py-[13px] transition-colors hover:bg-subtle ${i === 0 ? '' : 'border-t border-slate-200'}`} style={{ gridTemplateColumns: GRID }}>
                <span className="inline-flex items-center gap-3 min-w-0">
                  <Avatar name={name} avatarUrl={look?.avatarUrl} size={38} color={look?.color} />
                  <span className="min-w-0">
                    <span className="block font-(family-name:--font-display) font-bold text-sm text-tn-ink truncate">{name}</span>
                    <span className="block text-xs text-muted truncate">{look?.team ?? 'No team'}{l.expected !== page.expected ? ` · ${l.expected} h expected` : ''}</span>
                    {/* Bonuses (December 2026): each its own line, then the total to add to the pay. */}
                    {page.bonuses[l.personId] && (
                      <span className="block mt-1 text-[11.5px] leading-[1.45] tabular-nums lining-nums text-tn-teal">
                        {page.bonuses[l.personId].lines.map(t => <span key={t} className="block">{t}</span>)}
                        {page.bonuses[l.personId].lines.length > 1 && <span className="block font-bold">Bonuses: {page.bonuses[l.personId].total}</span>}
                      </span>
                    )}
                    {/* Advance deductions (December 2026): each installment its own line, then the total to take off the pay. */}
                    {page.deductions[l.personId] && (
                      <span className="block mt-1 text-[11.5px] leading-[1.45] tabular-nums lining-nums text-[var(--bdg-orange-fg)]">
                        {page.deductions[l.personId].lines.map(t => <span key={t} className="block">{t}</span>)}
                        {page.deductions[l.personId].lines.length > 1 && <span className="block font-bold">Deductions: {page.deductions[l.personId].total}</span>}
                      </span>
                    )}
                  </span>
                </span>
                <span className={`${NUM} ${l.reg ? 'text-tn-ink' : 'text-muted'}`}>{h(l.reg)}</span>
                <span className="flex flex-col items-end gap-0.5">
                  <span className={`${NUM} ${l.pto ? 'text-tn-teal' : 'text-muted'}`}>{h(l.pto)}</span>
                  {/* Which paid time off it was (owner, 20 November 2026): payroll enters each type apart. */}
                  {l.ptoTypes.map(t => <span key={t.type} className="text-[11.5px] text-muted tabular-nums lining-nums whitespace-nowrap">{t.type} {t.hours}</span>)}
                </span>
                {/* Company holidays apart from paid time off (Tina, 8 December 2026). */}
                <span className={`${NUM} ${l.holiday ? 'text-tn-teal' : 'text-muted'}`}>{h(l.holiday)}</span>
                <span className={`${NUM} text-tn-ink font-extrabold`}>{h(Math.round((l.reg + l.pto + l.holiday) * 100) / 100)}</span>
                <Timesheets cells={page.timesheets[l.personId] ?? []} personId={l.personId} zone={page.zone} many={many} />
                <Status l={l} />
              </div>
            )
          })}
          {page.lines.length === 0 && <div className="px-[22px] py-[52px] text-center"><p className="text-sm text-muted">No US employees in this period.</p></div>}
          {page.lines.length > 0 && shown.length === 0 && <div className="px-[22px] py-[52px] text-center"><p className="text-sm text-muted">Nobody with a timesheet in that state in this period.</p></div>}
        </div>
      </div>

      {deducted.length > 0 && (
        <p className="m-0 text-[12.5px] text-muted mx-0.5">Advance deductions this period: {deducted.length} {deducted.length === 1 ? 'person' : 'people'}, -${(deducted.reduce((n, d) => n + Math.round(d.amount * 100), 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} in all. Take each off that person&apos;s pay in Rippling; the hours and the file stay as they are.</p>
      )}
      {bonused.length > 0 && (
        <p className="m-0 text-[12.5px] text-muted mx-0.5">Bonuses this period: {bonused.length} {bonused.length === 1 ? 'person' : 'people'}, +${(bonused.reduce((n, b) => n + Math.round(b.amount * 100), 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} in all. Add each to that person&apos;s pay in Rippling; the hours stay as they are.</p>
      )}
      <p className="m-0 text-[12.5px] text-muted mx-0.5">{page.lines.length} people · {page.label}. The CSV keeps Tina&apos;s layout (type, hours, fname, lname) and adds pto_type: one PTO row under the person for each type of paid time off. advance_deduction and advances on the REG row are the advance installments to take off the pay; bonus and bonuses, the bonuses to add to it. Unpaid time off is left out.</p>
    </div>
  )
}
