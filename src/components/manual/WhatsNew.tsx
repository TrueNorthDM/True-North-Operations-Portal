'use client'

/**
 * What's new in the System manual (owner, 16 December 2026; mockup "Whats new"):
 * every night's update to the portal, newest first, the newest open. Each change
 * says its kind, what changed in plain words, and where, with Open it and Read
 * the guide. Filters by kind and by area. Opening it clears the dot on the
 * manual's icon (markSeen).
 */

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Segmented } from '@/components/ui/Segmented'
import { Icon } from '@/components/clocky/entries/ui'
import { Select } from '@/components/ui/Select'
import { SELECT_FIELD } from '@/lib/ui/fields'
import { withViewAs } from '@/components/ViewAsKeeper'
import { boldParts, KINDS, type Night, type Note, type NoteKind } from '@/lib/whats-new/notes'

const DISPLAY = 'font-(family-name:--font-display)'
const TAG: Record<NoteKind, string> = {
  new: 'bg-[#e6f6ee] text-[#0d7a4f]',
  improved: 'bg-[rgba(1,35,88,.08)] text-[#1d4a8c]',
  fixed: 'bg-[#fdf8e7] text-[#8a6d1a]',
  behind: 'bg-[rgba(120,135,160,.16)] text-[#5b6b82]',
}
const label = (k: NoteKind) => KINDS.find(x => x.id === k)?.label ?? k
const dayText = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

export function WhatsNew({ nights, markSeen }: { nights: Night[]; markSeen: () => Promise<unknown> }) {
  const router = useRouter()
  // Seen: the dot on the manual's icon and the bell's What's new notes go at once, not on the next
  // full load. The rail and the bell live in the layout, which a move between pages keeps as it was,
  // so it is read again (owner, 17 December 2026).
  // Once a visit: the refresh hands this page a new markSeen, which must not start it again.
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    done.current = true
    void markSeen().then(r => { if ((r as { ok?: boolean } | undefined)?.ok) router.refresh() }).catch(() => { /* the dot stays until next time */ })
  }, [markSeen, router])
  const [kind, setKind] = useState<'all' | NoteKind>('all')
  const [area, setArea] = useState('')
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(nights.slice(0, 1).map(n => n.key)))
  const areas = useMemo(() => [...new Set(nights.flatMap(n => n.notes.map(x => x.area)))].sort(), [nights])
  const keep = (x: Note) => (kind === 'all' || x.kind === kind) && (!area || x.area === area)
  const shown = nights.map(n => ({ ...n, notes: n.notes.filter(keep) })).filter(n => n.notes.length)
  const toggle = (k: string) => setOpen(s => { const t = new Set(s); if (t.has(k)) t.delete(k); else t.add(k); return t })

  return (
    <div className="flex flex-col gap-[18px]">
      <header className="flex flex-col gap-2">
        <div className={`${DISPLAY} font-extrabold text-[11px] uppercase tracking-[.09em] text-tn-teal`}>Portal updates · every night at 10 PM New York</div>
        <h2 className={`m-0 ${DISPLAY} font-black text-[28px] text-tn-ink leading-tight`}>What&apos;s new</h2>
        <div className="text-[15.5px] leading-[1.6] text-foreground">Every night at 10 PM New York time, the portal gets its updates. Here is each one: what changed, and where to find it. The newest are first.</div>
      </header>
      <div className="flex flex-wrap items-center gap-2.5">
        <Segmented label="Kind" value={kind} onChange={k => setKind(k)} options={[{ key: 'all' as const, label: 'All' }, ...KINDS.filter(k => k.id !== 'behind').map(k => ({ key: k.id, label: k.label }))]} />
        <Select value={area} onChange={setArea} ariaLabel="Area" className={`${SELECT_FIELD} font-semibold`}
          options={[{ value: '', label: 'All areas' }, ...areas.map(a => ({ value: a, label: a }))]} />
      </div>
      {!shown.length && <p className="m-0 text-[14px] text-muted">Nothing here with these filters.</p>}
      {shown.map(n => {
        const isOpen = open.has(n.key)
        const count = n.notes.length
        return (
          <section key={n.key} className="bg-white border border-[var(--panel-border)] rounded-[16px] px-[22px] py-[18px]">
            <button type="button" onClick={() => toggle(n.key)} aria-expanded={isOpen}
              className="w-full flex flex-wrap items-center gap-2.5 border-0 bg-transparent p-0 text-left cursor-pointer">
              <Icon d="M6 9l6 6 6-6" size={16} color="var(--muted)" width={2.6} style={{ transform: `rotate(${isOpen ? 0 : -90}deg)` }} />
              <span className={`${DISPLAY} font-black text-[18px] text-tn-ink`}>{n.liveAt ? dayText(n.day) : 'Tonight'}</span>
              <span className="text-[13px] text-muted">
                {n.liveAt ? (n.backfilled ? 'Went live that day' : 'Live at 10:00 PM New York') : 'Goes live at 10 PM New York (you see it early on staging)'} · {count} change{count === 1 ? '' : 's'}
              </span>
            </button>
            {isOpen && <div className="mt-2.5">{n.notes.map(x => <Change key={x.id} n={x} />)}</div>}
          </section>
        )
      })}
    </div>
  )
}

function Change({ n }: { n: Note }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-[150px_minmax(0,1fr)] gap-2 sm:gap-4 py-4 border-t border-[var(--row-rule)]">
      <div className="pt-0.5"><span className={`inline-block ${DISPLAY} font-extrabold text-[10.5px] tracking-[.06em] uppercase rounded-[6px] px-2 py-[3px] whitespace-nowrap ${TAG[n.kind]}`}>{label(n.kind)}</span></div>
      <div className="min-w-0">
        <div className={`${DISPLAY} font-extrabold text-[15.5px] text-tn-ink`}>{n.title}</div>
        <p className="m-0 mt-1 text-[14.5px] leading-[1.6] text-foreground">{boldParts(n.text).map((p, i) => (p.bold ? <b key={i} className="text-tn-ink">{p.text}</b> : <span key={i}>{p.text}</span>))}</p>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 mt-2 text-[13px]">
          <span className="text-muted font-bold">Where:</span>
          <span className="text-tn-ink font-bold">{n.where}</span>
          {n.href && <Link href={withViewAs(n.href)} className="text-tn-teal font-bold hover:underline">Open it ›</Link>}
          {n.guide && <Link href={`/manual/guides/${n.guide}`} className="text-tn-teal font-bold hover:underline">Read the guide ›</Link>}
        </div>
      </div>
    </div>
  )
}
