'use client'

/**
 * The card a time off, reimbursement or extra hours row opens on Approvals
 * (Clocky part 2, Approvals.dc.html 7C, 9C, 10D): who asked and when, the
 * facts, the receipt (reimbursements), the team calendar (time off), the
 * allowance (extra hours), what approving does by itself, and Approve or Deny
 * with a reason. Read only for whoever does not decide it.
 *
 * A reimbursement with several receipts (migration 122) lists them, each with
 * Approve or Decline (and its reason); "Decline all" takes one reason for all.
 * A receipt opens in the file window over the card, never a new tab (owner,
 * 10 November 2026).
 */

import { useState } from 'react'
import { FileViewer, receiptFile, type ViewFile } from '@/components/ui/FileViewer'
import { BTN, BTN_ICON } from '@/lib/ui/buttons'
import type { RequestCard as Card, ReportItem } from '@/lib/timeclock/request-cards'
import { totalsText } from '@/lib/timeclock/reimbursement-reports'
import { MEAL_OVER_FLAG } from '@/lib/timeclock/reimbursement-rules'
import { CloseButton, FieldLabel, Icon, Modal, TEXTAREA_WARN } from '../entries/ui'
import { SEG_BOX, SEG_OFF, SEG_ON, SEG_OPT } from '@/lib/ui/segmented'
import { PILL, pillClass } from '@/components/ui/Pill'
import { Segmented } from '@/components/ui/Segmented'
import { YearTiles } from './TimeOffYear'

const TYPE: Record<Card['kind'], { bg: string; fg: string }> = {
  off: { bg: '#eef1fb', fg: '#3b4fa8' }, 'off-cancel': { bg: '#eef1fb', fg: '#3b4fa8' }, rmb: { bg: '#fbf3e4', fg: '#8a5a12' }, 'rmb-report': { bg: '#fbf3e4', fg: '#8a5a12' }, xh: { bg: '#f0edfb', fg: '#5847c9' }, adv: { bg: '#e9f5ee', fg: '#0d7a4f' },
}

export type ItemDecision = { id: number; decision: 'approve' | 'deny'; note?: string }

export function RequestCard({ card, who, initials, team, asked, busy, denyFirst, onClose, onApprove, onDeny, onDecideItems }: {
  card: Card
  who: string
  initials: string
  team: { name: string; color: string | null } | null
  asked: string
  busy: boolean
  denyFirst: boolean
  onClose: () => void
  onApprove: () => void
  onDeny: (reason: string) => void
  /** A request with several receipts: each one's decision. */
  onDecideItems?: (d: ItemDecision[]) => void
}) {
  const [deny, setDeny] = useState(denyFirst)
  // Each receipt still waiting: approve unless it is switched to deny, with its reason.
  const waiting = (card.items ?? []).filter(i => i.state === 'pending')
  const [picks, setPicks] = useState<Record<number, { deny: boolean; note: string }>>({})
  const pick = (id: number) => picks[id] ?? { deny: false, note: '' }
  const setPick = (id: number, p: Partial<{ deny: boolean; note: string }>) => setPicks(x => ({ ...x, [id]: { ...pick(id), ...p } }))
  const toDeny = waiting.filter(i => pick(i.id).deny)
  const toApprove = waiting.filter(i => !pick(i.id).deny)
  const itemsReady = toDeny.every(i => pick(i.id).note.trim())
  const report = !!card.items
  const [reason, setReason] = useState('')
  const [viewing, setViewing] = useState<{ files: ViewFile[]; at: number } | null>(null)
  const t = TYPE[card.kind]
  // Every receipt of the request, in order, so the window steps from one to the next.
  const itemFiles = (card.items ?? []).flatMap(i => (i.receipt ? [{ id: i.id, file: receiptFile(i.receipt, i.purpose, `${i.date} · ${i.category} · ${i.amount}`) }] : []))
  const openItem = (id: number) => setViewing({ files: itemFiles.map(f => f.file), at: Math.max(0, itemFiles.findIndex(f => f.id === id)) })
  return (
    <Modal label={card.type} width={card.width - 44} onClose={onClose} gap={16}>
      <div className="flex items-center justify-between gap-2.5">
        {/* On a phone the title goes under the type when they do not fit side by side; the type stays one line. */}
        <div className="flex items-center gap-x-2.5 gap-y-1.5 flex-wrap min-w-0">
          <span className={PILL} style={{ background: t.bg, color: t.fg }}>{card.type}</span>
          <span className="font-(family-name:--font-display) font-extrabold text-[18px] text-tn-ink tabular-nums lining-nums">{card.title}</span>
        </div>
        <CloseButton onClick={onClose} />
      </div>
      <div className="flex items-center gap-[11px]">
        <span className="flex-none w-9 h-9 rounded-full bg-tn-primary text-[#ffffff] text-[12px] font-bold flex items-center justify-center">{initials}</span>
        <div className="flex flex-col gap-0.5">
          <span className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink">{who}</span>
          <span className="flex items-center gap-1.5 text-[12px] text-muted"><span className="w-2 h-2 rounded-full" style={{ background: team?.color ?? 'var(--faint)' }} />{team?.name ?? 'No team'} · {asked}</span>
        </div>
      </div>
      {card.items && (
        <div className="flex flex-col gap-1.5">
          {card.items.map(it => <ItemRow key={it.id} it={it} canDecide={card.canDecide} pick={pick(it.id)} onPick={p => setPick(it.id, p)} disabled={deny} onOpen={() => openItem(it.id)} />)}
        </div>
      )}
      <div className={`grid gap-[18px] items-start ${card.twoCols ? 'grid-cols-1 md:grid-cols-[minmax(0,.9fr)_minmax(0,1fr)]' : 'grid-cols-1'}`}>
        {card.receipt && (
          <div className="flex flex-col gap-2">
            <div className="h-[160px] md:h-[300px] rounded-[12px] bg-subtle border border-dashed border-[#cbd2da] flex flex-col items-center justify-center gap-2 text-center p-4 box-border">
              <Icon d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6M9 16h3" size={34} color="#8593a4" width={1.6} />
              <span className="font-(family-name:--font-display) font-extrabold text-[13px] text-tn-ink break-all">{card.receipt.file}</span>
              <span className="text-[12px] text-muted">{card.receipt.sub}</span>
            </div>
            <button type="button" onClick={() => setViewing({ files: [receiptFile(card.receipt!, card.title, card.receipt!.sub)], at: 0 })} className="self-start inline-flex items-center gap-1.5 text-[12.5px] font-bold text-tn-teal hover:text-tn-ink">
              <Icon d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" size={13} width={2.2} />Open the receipt full size
            </button>
          </div>
        )}
        <div className="flex flex-col gap-2.5 min-w-0">
          {card.facts.map(f => (
            <div key={f.k} className="flex flex-col gap-[3px] pb-[9px] border-b border-[var(--row-rule)]">
              <span className="font-(family-name:--font-display) font-extrabold text-[10px] tracking-[.08em] uppercase text-muted">{f.k}</span>
              <span className="text-[13.5px] text-tn-ink font-semibold leading-[1.45] tabular-nums lining-nums [text-wrap:pretty]">{f.v}</span>
            </div>
          ))}
          {card.allow && <div className="border border-[#f0e2a8] bg-[var(--warn-bg)] rounded-[11px] px-[13px] py-[11px] text-[12.5px] text-[#8a6d1a] leading-[1.5] font-semibold tabular-nums lining-nums">{card.allow}</div>}
        </div>
      </div>
      {card.year && <YearTiles count={card.year} who={who} />}
      {card.cal && <WhoIsOut cal={card.cal} />}
      <div className="text-[12.5px] text-[#5b6b82] leading-[1.55] bg-subtle rounded-[11px] px-[13px] py-[11px] [text-wrap:pretty]">{card.after}</div>
      {card.canDecide && (
        <>
          {deny && (
            <label className="flex flex-col gap-[5px]">
              <FieldLabel warn>{report && waiting.length > 1 ? 'Reason for all (required)' : 'Reason (required)'}</FieldLabel>
              <textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} placeholder="Tell them why" className={TEXTAREA_WARN} autoFocus />
            </label>
          )}
          <div className="flex justify-end gap-2">
            {!deny ? (
              <>
                <button type="button" disabled={busy} onClick={() => setDeny(true)} className={BTN.whiteDanger}>{card.denyLabel}</button>
                <button type="button" disabled={busy || (report && !itemsReady)}
                  onClick={() => (report && onDecideItems ? onDecideItems(waiting.map(i => (pick(i.id).deny ? { id: i.id, decision: 'deny', note: pick(i.id).note.trim() } : { id: i.id, decision: 'approve' }))) : onApprove())}
                  className={`${BTN.navy} disabled:opacity-45 disabled:cursor-not-allowed`}>
                  <Icon d="M5 12l5 5 9-10" size={14} color={BTN_ICON.navy} width={3} />
                  {report && toDeny.length
                    ? (toApprove.length ? `Approve ${toApprove.length}, decline ${toDeny.length} (${totalsText(toApprove.map(i => i.value))})` : `Decline ${toDeny.length}`)
                    : card.approveLabel}
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => { setDeny(false); setReason('') }} className={BTN.white}>Cancel</button>
                <button type="button" disabled={!reason.trim() || busy}
                  onClick={() => (report && onDecideItems ? onDecideItems(waiting.map(i => ({ id: i.id, decision: 'deny', note: reason.trim() }))) : onDeny(reason.trim()))} className={`${BTN.danger} disabled:opacity-45 disabled:cursor-not-allowed`}>{card.denyLabel}</button>
              </>
            )}
          </div>
        </>
      )}
      {card.roText && <div className="text-[12.5px] text-[#5b6b82] bg-[var(--chip-neutral-bg)] rounded-[10px] px-3 py-2.5">{card.roText}</div>}
      {viewing && <FileViewer files={viewing.files} start={viewing.at} onClose={() => setViewing(null)} />}
    </Modal>
  )
}

const CAL_HEAD = 'font-(family-name:--font-display) font-extrabold text-[10.5px] tracking-[.08em] uppercase text-muted'
const CELL: Record<'req' | 'out' | 'ask' | 'hol', (color: string) => React.CSSProperties> = {
  req: color => ({ background: color, border: '2px solid #012358' }),
  out: color => ({ background: color }),
  // Asked, not approved yet: the same colour as an outline, not filled.
  ask: color => ({ background: 'transparent', border: `2px dashed ${color}` }),
  hol: () => ({ background: '#e4e7ec' }),
}

/**
 * Who is out around the request (owner, 17 November 2026): the request, the
 * person's team, the other teams and the company holidays. It opens on the
 * team; the switch shows everyone. Only that someone is out, never the type.
 */
function WhoIsOut({ cal }: { cal: NonNullable<Card['cal']> }) {
  const others = cal.rows.filter(r => r.group === 'others')
  const [all, setAll] = useState(false)
  const cols = { gridTemplateColumns: `var(--cal-name) repeat(${cal.days.length},minmax(0,1fr))` }
  const groups: { key: string; label: string | null; rows: typeof cal.rows }[] = [
    { key: 'req', label: null, rows: cal.rows.filter(r => !r.group || r.group === 'req') },
    { key: 'team', label: cal.team ? `${cal.team}, ${cal.rows.filter(r => r.group === 'team').length || 'nobody'} else out` : null, rows: cal.rows.filter(r => r.group === 'team') },
    ...(all ? [{ key: 'others', label: `Other teams, ${others.length || 'nobody'} out`, rows: others }] : []),
    { key: 'hol', label: cal.rows.some(r => r.group === 'hol') ? 'Company holidays' : null, rows: cal.rows.filter(r => r.group === 'hol') },
  ]
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2.5 flex-wrap">
        <span className={`${CAL_HEAD} flex-1`}>{cal.label}</span>
        {cal.team && <Segmented label="Whose time off" options={[{ key: 'team', label: cal.team }, { key: 'all', label: others.length ? `Everyone (${others.length} more)` : 'Everyone' }] as const} value={all ? 'all' : 'team'} onChange={k => setAll(k === 'all')} />}
      </div>
      {/* The names column is 180px in the window; on a phone it gives the days room. */}
      <div className="border border-[var(--panel-border)] rounded-[12px] overflow-hidden [--cal-name:104px] md:[--cal-name:180px]">
        <div className="grid bg-subtle border-b border-[var(--panel-border)]" style={cols}>
          <div />
          {cal.days.map(d => <div key={d} className={`px-1 py-2 ${CAL_HEAD} !tracking-[.06em] text-center`}>{d}</div>)}
        </div>
        {groups.map(g => (
          <div key={g.key}>
            {g.label && <div className={`px-3 py-[6px] bg-subtle border-b border-[var(--row-rule)] ${CAL_HEAD}`}>{g.label}</div>}
            {g.rows.map((r, n) => (
              <div key={`${r.name}-${n}`} className="grid items-center border-b border-[var(--row-rule)]" style={cols}>
                <div className="px-3 py-[7px] flex flex-col gap-px min-w-0"><span className="font-(family-name:--font-display) font-bold text-[13px] text-tn-ink truncate">{r.name}</span><span className="text-[11.5px] text-muted truncate">{r.sub}</span></div>
                {r.cells.map((c, i) => (
                  <div key={i} className="px-[3px] py-2">
                    <div className="h-[22px] rounded-[6px] box-border" title={c === 'ask' ? 'Asked, not approved yet' : undefined} style={c ? CELL[c](r.color) : undefined} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted">
        <span><span className="inline-block w-3 h-2.5 rounded-[3px] align-[-1px] mr-1.5" style={{ background: '#1E7D7F' }} />Same team</span>
        {all && <span><span className="inline-block w-3 h-2.5 rounded-[3px] align-[-1px] mr-1.5" style={{ background: '#85B7EB' }} />Other teams</span>}
        <span><span className="inline-block w-3 h-2.5 rounded-[3px] align-[-1px] mr-1.5 box-border" style={{ border: '2px dashed #1E7D7F' }} />Asked, not approved yet</span>
        <span><span className="inline-block w-3 h-2.5 rounded-[3px] align-[-1px] mr-1.5" style={{ background: '#e4e7ec' }} />Holiday</span>
      </div>
    </div>
  )
}

const RECEIPT = 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6'
const DONE: Record<string, { label: string; tone: 'green' | 'red' }> = {
  approved: { label: 'Approved', tone: 'green' }, on_invoice: { label: 'On invoice', tone: 'green' },
  paid: { label: 'Paid', tone: 'green' }, denied: { label: 'Denied', tone: 'red' },
}

/** One receipt of the request: open it, see it, and (while waiting) approve or decline it. */
function ItemRow({ it, canDecide, pick, onPick, disabled, onOpen }: { it: ReportItem; canDecide: boolean; pick: { deny: boolean; note: string }; onPick: (p: Partial<{ deny: boolean; note: string }>) => void; disabled: boolean; onOpen: () => void }) {
  const waiting = it.state === 'pending'
  const done = DONE[it.state]
  return (
    <div className="border border-[var(--panel-border)] rounded-[12px] px-2.5 py-2 flex flex-col gap-2">
      <div className="flex items-center gap-2.5 flex-wrap">
        {it.receipt ? (
          <button type="button" onClick={onOpen} title={`Open ${it.receipt.file}`} aria-label={`Open the receipt ${it.receipt.file}`}
            className="w-11 h-11 flex-none rounded-[8px] bg-subtle border border-[var(--panel-border)] flex items-center justify-center text-muted hover:border-tn-teal hover:text-tn-teal">
            <Icon d={RECEIPT} size={18} width={1.7} />
          </button>
        ) : (
          // A Mileage line may come without a receipt: the miles and the rate are in what it was for.
          <span title="No receipt: mileage" className="w-11 h-11 flex-none rounded-[8px] bg-[#f8f7f3] border border-dashed border-[#cbd2da] flex items-center justify-center text-[10px] font-bold text-muted">mi</span>
        )}
        <div className="flex-1 min-w-[150px] flex flex-col gap-0.5">
          <span className="text-[13px] font-semibold text-tn-ink leading-[1.35]">{it.purpose}</span>
          <span className="text-[12px] text-muted leading-[1.35]">{it.date} · {it.category}{it.client ? ` · ${it.client}` : ''}</span>
          {it.over && <span className={`${pillClass('amber')} self-start`}>{MEAL_OVER_FLAG}</span>}
        </div>
        <span className="font-(family-name:--font-display) font-extrabold text-[13.5px] text-tn-ink whitespace-nowrap tabular-nums lining-nums">{it.amount}</span>
        {waiting && canDecide ? (
          <div className={SEG_BOX} role="group" aria-label={`Decide ${it.purpose}`}>
            {([[false, 'Approve'], [true, 'Decline']] as const).map(([d, label]) => (
              <button key={label} type="button" disabled={disabled} aria-pressed={pick.deny === d} onClick={() => onPick({ deny: d })}
                className={`${SEG_OPT} ${pick.deny === d ? (d ? 'bg-[#c8323d] text-[#ffffff]' : SEG_ON) : SEG_OFF}`}>{label}</button>
            ))}
          </div>
        ) : done ? (
          <span className={pillClass(done.tone)}>{done.label}</span>
        ) : null}
      </div>
      {waiting && canDecide && pick.deny && !disabled && (
        <textarea value={pick.note} onChange={e => onPick({ note: e.target.value })} rows={1} placeholder="Why this receipt is declined (required)" aria-label={`Reason for ${it.purpose}`} className={TEXTAREA_WARN} autoFocus />
      )}
      {it.state === 'denied' && it.note && <span className="text-[12px] text-[#c8323d]">&quot;{it.note}&quot;</span>}
    </div>
  )
}
