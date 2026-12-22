'use client'

/**
 * A person's time off history (Tina, 22 December 2026; mockup "PTO balances and approvals export"):
 * the History link on Time off balances opens it from the right. For Vacation or Sick leave: the
 * Rippling report the balance stands on, each approved time off taken off it with the balance
 * after, the time off Rippling already had, and the reports loaded before.
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CloseButton, useIsClient } from '@/components/clocky/entries/ui'
import { Segmented } from '@/components/ui/Segmented'
import { dateLabel, dayLabel } from '@/lib/timeclock/format'
import { hoursText, type BalanceHistory as History, type PaidKind } from '@/lib/timeclock/time-off-rules'

/** The history with the people named: who loaded each report, who approved each time off. */
export type NamedHistory = Omit<History, 'report' | 'earlier' | 'taken' | 'inRippling'> & {
  report: History['report'] & { by: string | null }
  earlier: (History['earlier'][number] & { by: string | null })[]
  taken: (History['taken'][number] & { by: string | null })[]
  inRippling: (History['inRippling'][number] & { by: string | null })[]
}

const HEAD = 'font-(family-name:--font-display) font-extrabold text-[10.5px] tracking-[.08em] leading-[normal] uppercase text-muted'
const ROW = 'grid grid-cols-[96px_minmax(0,1fr)_76px_84px] gap-3 items-start py-3 border-t border-[var(--row-rule)]'
const KIND: Record<PaidKind, string> = { vacation: 'Vacation', sick: 'Sick leave' }
const short = (iso: string) => dateLabel(iso).replace(/, \d{4}$/, '')
const days = (a: string, b: string) => (a === b ? dayLabel(a) : `${short(a)} to ${short(b)}`)
const hoursOf = (seconds: number) => hoursText(seconds)

export function BalanceHistory({ name, team, history }: { name: string; team: string | null; history: Partial<Record<PaidKind, NamedHistory>> }) {
  const kinds = (['vacation', 'sick'] as const).filter(k => history[k])
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<PaidKind>(kinds[0] ?? 'vacation')
  const close = useRef(() => setOpen(false))
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[aria-modal="true"]')) close.current() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])
  const client = useIsClient()
  if (!kinds.length) return null
  const h = history[kind] ?? history[kinds[0]]!

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="border-0 bg-transparent p-0 cursor-pointer font-bold text-tn-teal hover:underline">History ›</button>
      {open && client && createPortal(
        <div role="dialog" aria-label={`${name}: time off history`}
          className="fixed top-[var(--chrome-top)] right-0 bottom-0 w-[560px] max-w-full bg-white border-l border-[var(--panel-border)] shadow-[-24px_0_50px_-24px_rgba(1,35,88,.35)] z-[60] flex flex-col leading-[normal]">
          <div className="px-[22px] pt-5 pb-3.5 border-b border-[var(--row-rule)] flex flex-col gap-3">
            <div className="flex gap-2.5 items-start">
              <div className="flex-1 min-w-0">
                <div className="font-(family-name:--font-display) font-extrabold text-[11px] uppercase tracking-[.09em] text-tn-teal">Time off history</div>
                <h2 className="m-0 mt-1 font-(family-name:--font-display) font-black text-[22px] text-tn-ink">{name}</h2>
                <div className="text-[12.5px] text-muted mt-1">{team ? `${team} · ` : ''}the Rippling report, then each time off approved after its payroll</div>
              </div>
              <CloseButton onClick={() => setOpen(false)} />
            </div>
            <div className="flex items-end justify-between gap-3 flex-wrap">
              {kinds.length > 1 ? <Segmented label="Kind" value={kind} onChange={setKind} options={kinds.map(k => ({ key: k, label: KIND[k] }))} /> : <span className="font-(family-name:--font-display) font-bold text-[13px] text-tn-ink">{KIND[kinds[0]]}</span>}
              <div className="text-right">
                <div className={HEAD}>Left now</div>
                <div className={`font-(family-name:--font-display) font-black text-[22px] tabular-nums lining-nums ${h.left < 0 ? 'text-[#c8323d]' : 'text-tn-ink'}`}>{hoursOf(h.left)}</div>
              </div>
            </div>
          </div>
          <div className="flex-1 overflow-auto px-[22px] pb-6">
            <div className={`grid grid-cols-[96px_minmax(0,1fr)_76px_84px] gap-3 pt-3 pb-2 ${HEAD}`}><span>Day off</span><span>What</span><span className="text-right">Change</span><span className="text-right">Balance</span></div>
            <div className={ROW}>
              <span className="text-[12.5px] text-muted">{short(h.report.asOf)}</span>
              <span className="flex flex-col gap-0.5"><span className="font-(family-name:--font-display) font-bold text-[13.5px] text-tn-ink">Rippling report</span>
                <span className="text-[12px] text-muted leading-[1.45]">{h.report.hours} h in Rippling, with the payroll through {short(h.report.through)}.{h.report.by ? ` Loaded by ${h.report.by} on ${short(h.report.loadedAt.slice(0, 10))}.` : ''}</span></span>
              <span />
              <span className="font-(family-name:--font-display) font-extrabold text-[13px] text-tn-ink text-right tabular-nums lining-nums">{hoursOf(Math.round(h.report.hours * 3600))}</span>
            </div>
            {h.taken.map(t => (
              <div key={`t${t.first}${t.last}`} className={ROW}>
                <span className="text-[12.5px] text-muted">{days(t.first, t.last)}</span>
                <span className="flex flex-col gap-0.5"><span className="font-(family-name:--font-display) font-bold text-[13.5px] text-tn-ink">{KIND[kind]}, {t.days === 1 ? hoursOf(t.seconds) : `${t.days} days, ${hoursOf(t.seconds)}`}</span>
                  <span className="text-[12px] text-muted leading-[1.45]">{t.decidedOn ? `Approved ${short(t.decidedOn)}${t.by ? ` by ${t.by}` : ''}.` : 'Approved.'} After that payroll, so taken off here.</span></span>
                <span className="font-(family-name:--font-display) font-bold text-[13px] text-[#c8323d] text-right tabular-nums lining-nums">-{hoursOf(t.seconds)}</span>
                <span className={`font-(family-name:--font-display) font-extrabold text-[13px] text-right tabular-nums lining-nums ${t.after < 0 ? 'text-[#c8323d]' : 'text-tn-ink'}`}>{hoursOf(t.after)}</span>
              </div>
            ))}
            {h.inRippling.length > 0 && <div className={`${HEAD} mt-5 pb-1`}>Already in Rippling&apos;s payroll (through {short(h.report.through)})</div>}
            {h.inRippling.map(t => (
              <div key={`r${t.first}${t.last}`} className={ROW}>
                <span className="text-[12.5px] text-muted">{days(t.first, t.last)}</span>
                <span className="flex flex-col gap-0.5"><span className="font-(family-name:--font-display) font-bold text-[13.5px] text-tn-ink">{KIND[kind]}, {t.days === 1 ? hoursOf(t.seconds) : `${t.days} days, ${hoursOf(t.seconds)}`}</span>
                  <span className="text-[12px] text-muted leading-[1.45]">{t.decidedOn ? `Approved ${short(t.decidedOn)}${t.by ? ` by ${t.by}` : ''}.` : 'Approved.'} Rippling took it off.</span></span>
                <span className="font-(family-name:--font-display) font-bold text-[13px] text-foreground text-right">in Rippling</span>
                <span />
              </div>
            ))}
            {h.earlier.length > 0 && <div className={`${HEAD} mt-5 pb-1`}>Earlier reports</div>}
            {h.earlier.map(r => (
              <div key={`e${r.loadedAt}`} className={ROW}>
                <span className="text-[12.5px] text-muted">{short(r.asOf)}</span>
                <span className="flex flex-col gap-0.5"><span className="font-(family-name:--font-display) font-bold text-[13.5px] text-tn-ink">Rippling report</span>
                  <span className="text-[12px] text-muted leading-[1.45]">Payroll through {short(r.through)}.{r.by ? ` Loaded by ${r.by} on ${short(r.loadedAt.slice(0, 10))}.` : ''}</span></span>
                <span />
                <span className="font-(family-name:--font-display) font-extrabold text-[13px] text-foreground text-right tabular-nums lining-nums">{hoursOf(Math.round(r.hours * 3600))}</span>
              </div>
            ))}
            <p className="m-0 mt-4 px-3 py-2.5 bg-subtle rounded-[10px] text-[12px] text-muted leading-[1.5]">
              {h.earlier.length ? 'Each report loaded is kept here.' : 'Reports loaded before December 22, 2026 were replaced by the next one, so only the last is here.'} To fill in the months before, load Rippling&apos;s older reports again, each with its day and its payroll.
            </p>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}

