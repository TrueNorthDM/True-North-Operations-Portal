// The page the Approvals PDF route renders headless (Tina, 22 December 2026): the rows that were
// on screen, by their keys and in their order, as one sheet with the totals at the end.

import Image from 'next/image'
import { notFound } from 'next/navigation'
import { requireSurface } from '@/lib/access/resolve'
import { dateLabel, localDate } from '@/lib/timeclock/format'
import { loadDirectory } from '@/lib/timeclock/clocky-context'
import { exportLine, exportTotals, rowsByKeys } from '@/lib/timeclock/approvals-export'
import { getQueue } from '../actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Approvals' }

const TAB: Record<string, string> = { wait: 'Waiting for you', others: 'With others', done: 'Decided' }
const TH = 'font-(family-name:--font-display) font-extrabold text-[8.5px] tracking-[.08em] uppercase text-muted text-left px-1.5 py-1.5'
const TD = 'align-top px-1.5 py-[7px] text-[10.5px] leading-[1.35] text-foreground'

export default async function ApprovalsPrintPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const access = await requireSurface('clocky-approvals')
  const sp = await searchParams
  const r = await getQueue()
  if (!r.ok) notFound()
  const tab = sp.tab && TAB[sp.tab] ? sp.tab : 'done'
  const all = [...r.data.wait, ...r.data.others, ...r.data.done]
  const rows = rowsByKeys(all, (sp.keys ?? '').split(',').filter(Boolean).slice(0, 400))
  const totals = exportTotals(rows)
  const zone = (await loadDirectory()).zoneOf(access.personId!)
  const made = dateLabel(localDate(new Date(), zone))
  const scope = (sp.scope ?? '').slice(0, 300)
  return (
    <div data-sheet className="print-doc w-[860px] flex-none min-h-[600px] box-border bg-white px-10 py-9 flex flex-col gap-4 leading-[normal]" data-file={`approvals-${tab}.pdf`}>
      <div className="flex justify-between items-end gap-4 border-b-2 border-tn-primary pb-3">
        <div>
          <div className="font-(family-name:--font-display) font-black text-[22px] text-tn-ink" data-doc-title>Approvals: {TAB[tab]}</div>
          <div className="text-[11.5px] text-foreground mt-[3px]">{scope}</div>
          <div className="text-[10.5px] text-muted mt-[2px]">Made {made}</div>
        </div>
        <div className="flex items-end gap-2">
          <Image src="/logos/true-north.png" alt="True North Digital Marketing" width={1352} height={705} className="h-[28px] w-auto" />
          <span className="text-[10.5px] text-muted pb-0.5">Operations Portal</span>
        </div>
      </div>
      <table className="w-full border-collapse">
        <thead><tr className="border-b border-[var(--panel-border)]">
          {['Person', 'Type', 'What', 'Details', 'Reason', 'Asked', 'Result', 'Decided by'].map(h => <th key={h} className={TH}>{h}</th>)}
        </tr></thead>
        <tbody>
          {rows.map(row => {
            const l = exportLine(row)
            return (
              <tr key={row.key} className="border-b border-[var(--row-rule)]" data-keep>
                <td className={`${TD} whitespace-nowrap`}><b className="text-tn-ink">{l.person}</b>{l.team && <div className="text-[9.5px] text-muted">{l.team}</div>}</td>
                <td className={TD}>{l.type}</td>
                <td className={TD}>{l.what}</td>
                <td className={TD}>{l.details}</td>
                <td className={TD}>{l.reason}</td>
                <td className={`${TD} whitespace-nowrap`}>{l.asked}</td>
                <td className={`${TD} font-bold ${l.result === 'Approved' ? 'text-[#0d7a4f]' : l.result === 'Declined' ? 'text-[#b42318]' : 'text-tn-ink'}`}>{l.result}</td>
                <td className={TD}>{l.by}</td>
              </tr>
            )
          })}
          {rows.length === 0 && <tr><td colSpan={8} className={`${TD} text-muted py-6 text-center`}>Nothing to show: the list changed since it was opened. Close this and open the PDF again.</td></tr>}
        </tbody>
      </table>
      {rows.length > 0 && (
        <div className="border-t-2 border-tn-primary pt-2.5 flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-tn-ink" data-keep>
          <span className="font-(family-name:--font-display) font-extrabold">{rows.length} in all</span>
          <span>{totals.results.map(([k, n]) => `${k}: ${n}`).join(' · ')}</span>
          <span className="text-muted">{totals.types.map(([k, n]) => `${k}: ${n}`).join(' · ')}</span>
        </div>
      )}
    </div>
  )
}
