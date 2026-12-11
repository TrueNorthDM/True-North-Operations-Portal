'use client'

/**
 * A guide of the System manual floating over the page it is about (owner, 11
 * December 2026; mockup "Manual popup", both ways): opened by "Open on the ...
 * page" in a guide (OpenOnPage) or by the info icon beside a page's title
 * (PageHelp). It lives in the portal's layout, so it stays open while the person
 * moves around, until they close it.
 *
 *   computer  a window dragged by its top bar and resized from its corner, the
 *             place and size kept for next time in this browser
 *   phone     a sheet that rises from the bottom, closed by dragging it down,
 *             by the backdrop or by x
 *
 * The guide itself is its own page in a frame (/manual-embed/<slug>), at the
 * part the page is about, with Jump to for the other parts or the guides next
 * to it. Hidden on the manual's own pages.
 */

import Link from 'next/link'
import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from 'react'
import { usePathname } from 'next/navigation'
import { guideTitle, jumpsFor, type HelpTarget } from '@/lib/manual/page-help'

const OPEN_KEY = 'tn-guide-open'
const BOX_KEY = 'tn-guide-box'

// ── Which guide is open: one for the tab, kept across reloads ─────────────────
const listeners = new Set<() => void>()
let open: HelpTarget | null | undefined
const read = (): HelpTarget | null => {
  if (open !== undefined) return open
  try { open = JSON.parse(sessionStorage.getItem(OPEN_KEY) ?? 'null') as HelpTarget | null } catch { open = null }
  if (open && typeof open.slug !== 'string') open = null
  return open ?? null
}
const set = (t: HelpTarget | null) => {
  open = t
  try { if (t) sessionStorage.setItem(OPEN_KEY, JSON.stringify(t)); else sessionStorage.removeItem(OPEN_KEY) } catch { /* this tab only */ }
  listeners.forEach(l => l())
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** Opens a guide floating over the page (or moves the open one to this guide and part). */
export const openGuide = (t: HelpTarget) => set(t)
export const closeGuide = () => set(null)

// ── A phone or a computer ─────────────────────────────────────────────────────
const PHONE = '(max-width: 767px)'
const subscribeMedia = (l: () => void) => { const m = window.matchMedia(PHONE); m.addEventListener('change', l); return () => m.removeEventListener('change', l) }

export function GuideFloat() {
  const t = useSyncExternalStore(subscribe, read, () => null)
  const phone = useSyncExternalStore(subscribeMedia, () => window.matchMedia(PHONE).matches, () => false)
  const path = usePathname()
  if (!t || path?.startsWith('/manual')) return null
  return phone ? <Sheet t={t} /> : <Window t={t} />
}

// ── The bar, Jump to, and the guide ───────────────────────────────────────────

const BOOK = 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 5v16'

function Bar({ t, onPointerDown, phone }: { t: HelpTarget; onPointerDown?: (e: ReactPointerEvent<HTMLDivElement>) => void; phone?: boolean }) {
  const title = guideTitle(t.slug)
  return (
    <div onPointerDown={onPointerDown} className={`flex-none flex items-center gap-2 pl-4 pr-3 py-2.5 bg-tn-primary select-none ${onPointerDown ? 'cursor-move touch-none' : ''}`}>
      {!phone && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#94C4C5" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M5 9h14M5 15h14" /></svg>}
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#F2C40A" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={BOOK} /></svg>
      <span className="flex-1 min-w-0 truncate font-(family-name:--font-display) font-extrabold text-[14px] text-[#ffffff]">Manual · {title}</span>
      {!phone && (
        <Link href={`/manual/guides/${t.slug}${t.part ? `#${t.part}` : ''}`} onClick={closeGuide}
          className="rounded-[8px] px-2.5 py-1 text-[12.5px] font-bold text-[#ffffff] bg-[rgba(255,255,255,.12)] hover:bg-[rgba(255,255,255,.22)] no-underline whitespace-nowrap">
          Open in the manual
        </Link>
      )}
      <button type="button" aria-label="Close the guide" onClick={closeGuide}
        className="w-7 h-7 rounded-[8px] border-0 bg-[rgba(255,255,255,.12)] hover:bg-[rgba(255,255,255,.22)] text-[#ffffff] cursor-pointer flex items-center justify-center">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </div>
  )
}

function Jumps({ t }: { t: HelpTarget }) {
  const jumps = jumpsFor(t.slug)
  if (!jumps.length) return null
  return (
    <div className="flex-none flex items-center gap-1.5 flex-wrap px-4 py-2.5 bg-[#f8f7f3] border-b border-[var(--row-rule)]">
      <span className="font-(family-name:--font-display) font-extrabold text-[10.5px] tracking-[.08em] uppercase text-muted mr-0.5">Jump to</span>
      {jumps.map(j => {
        const on = j.slug === t.slug && (j.part ?? null) === (t.part ?? null)
        return (
          <button key={j.key} type="button" aria-pressed={on} onClick={() => openGuide({ slug: j.slug, ...(j.part ? { part: j.part } : {}) })}
            className={`rounded-full px-[11px] py-1 text-[12.5px] font-bold font-(family-name:--font-display) cursor-pointer border ${on ? 'bg-tn-primary border-tn-primary text-[#ffffff]' : 'bg-white border-[var(--panel-border)] text-tn-ink hover:border-tn-teal'}`}>
            {j.label}
          </button>
        )
      })}
    </div>
  )
}

/** The guide's own page in a frame; a new part scrolls to it. `still`: no pointer for the frame while dragging or resizing. */
function Guide({ t, still }: { t: HelpTarget; still?: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const goTo = () => {
    if (!t.part) return
    try { frame.current?.contentDocument?.getElementById(t.part)?.scrollIntoView({ block: 'start', behavior: 'smooth' }) } catch { /* the frame's own address takes it there */ }
  }
  useEffect(goTo, [t.part])
  return (
    <iframe ref={frame} key={t.slug} src={`/manual-embed/${t.slug}${t.part ? `#${t.part}` : ''}`} title={`Manual: ${guideTitle(t.slug)}`} onLoad={goTo}
      className={`flex-1 min-h-0 w-full border-0 bg-white ${still ? 'pointer-events-none' : ''}`} />
  )
}

// ── On a computer: a window ───────────────────────────────────────────────────

interface Box { x: number; y: number; w: number; h: number }
const readBox = (): Box => {
  const fallback = { x: Math.max(16, window.innerWidth - 500), y: 96, w: 470, h: Math.min(620, window.innerHeight - 120) }
  try {
    const b = JSON.parse(localStorage.getItem(BOX_KEY) ?? 'null') as Box | null
    if (b && [b.x, b.y, b.w, b.h].every(n => Number.isFinite(n))) return fit(b)
  } catch { /* the place it starts in */ }
  return fit(fallback)
}
/** Kept inside the window, never smaller than a readable guide. */
const fit = (b: Box): Box => {
  const w = Math.min(Math.max(320, b.w), window.innerWidth - 16), h = Math.min(Math.max(240, b.h), window.innerHeight - 16)
  return { w, h, x: Math.min(Math.max(0, b.x), window.innerWidth - Math.min(w, 160)), y: Math.min(Math.max(0, b.y), window.innerHeight - 48) }
}

function Window({ t }: { t: HelpTarget }) {
  const [box, setBox] = useState<Box>(readBox)
  const [moving, setMoving] = useState<'move' | 'size' | null>(null)
  const grab = useRef<{ kind: 'move' | 'size'; px: number; py: number; from: Box } | null>(null)
  const keep = (b: Box) => { try { localStorage.setItem(BOX_KEY, JSON.stringify(b)) } catch { /* this time only */ } }
  const down = (kind: 'move' | 'size', e: ReactPointerEvent<HTMLElement>) => {
    if (kind === 'move' && (e.target as HTMLElement).closest('a,button')) return
    grab.current = { kind, px: e.clientX, py: e.clientY, from: box }
    setMoving(kind)
  }
  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const g = grab.current
    if (!g) return
    const dx = e.clientX - g.px, dy = e.clientY - g.py
    setBox(fit(g.kind === 'move' ? { ...g.from, x: g.from.x + dx, y: g.from.y + dy } : { ...g.from, w: g.from.w + dx, h: g.from.h + dy }))
  }
  const up = () => {
    if (!grab.current) return
    grab.current = null
    setMoving(null)
    setBox(b => { keep(b); return b })
  }
  return (
    <div role="dialog" aria-label={`Manual: ${guideTitle(t.slug)}`} style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
      className="fixed z-[55] flex flex-col bg-white border border-tn-ink rounded-[14px] overflow-hidden shadow-[0_18px_50px_-12px_rgba(1,35,88,.35)]">
      <Bar t={t} onPointerDown={e => down('move', e)} />
      <Jumps t={t} />
      <Guide t={t} still={!!moving} />
      {/* While dragging or resizing, a clear layer over the whole screen takes the pointer, the frame's part too. */}
      {moving && <div className={`fixed inset-0 z-[60] ${moving === 'move' ? 'cursor-move' : 'cursor-nwse-resize'}`} onPointerMove={move} onPointerUp={up} onPointerLeave={up} />}
      <span role="separator" aria-label="Drag to make the guide bigger or smaller" onPointerDown={e => down('size', e)}
        className="absolute right-0 bottom-0 w-5 h-5 cursor-nwse-resize touch-none flex items-end justify-end p-1 z-[2]">
        <svg width="12" height="12" viewBox="0 0 14 14" stroke="#8593a4" strokeWidth="1.5" aria-hidden="true"><path d="M13 5L5 13M13 9L9 13" /></svg>
      </span>
    </div>
  )
}

// ── On a phone: a sheet ───────────────────────────────────────────────────────

function Sheet({ t }: { t: HelpTarget }) {
  const [drop, setDrop] = useState(0)
  const start = useRef<number | null>(null)
  return (
    <>
      <div className="fixed inset-0 z-[55] bg-[rgba(1,35,88,.25)]" onClick={closeGuide} aria-hidden="true" />
      <div role="dialog" aria-label={`Manual: ${guideTitle(t.slug)}`} style={{ transform: drop ? `translateY(${drop}px)` : undefined }}
        className="fixed z-[56] inset-x-0 bottom-0 h-[78vh] flex flex-col bg-white rounded-t-[18px] overflow-hidden shadow-[0_-18px_40px_-12px_rgba(1,35,88,.35)]">
        {/* Drag the handle down to close. */}
        <div className="flex-none flex justify-center pt-2 pb-1 bg-tn-primary touch-none"
          onPointerDown={e => { start.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId) }}
          onPointerMove={e => { if (start.current != null) setDrop(Math.max(0, e.clientY - start.current)) }}
          onPointerUp={e => { e.currentTarget.releasePointerCapture(e.pointerId); if (drop > 90) closeGuide(); setDrop(0); start.current = null }}>
          <span className="w-10 h-1 rounded-full bg-[rgba(255,255,255,.4)]" />
        </div>
        <Bar t={t} phone />
        <Jumps t={t} />
        <Guide t={t} still={drop > 0} />
      </div>
    </>
  )
}
