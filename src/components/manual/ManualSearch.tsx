'use client'

/**
 * The System manual's tabs, drawer and page, with its search (owner, 6
 * December 2026; mockup "Manual search", Design/Manual search mockup).
 *
 *   typing     the page gives way to the results: each one where it is
 *              (group, page, step), its title and the sentence with the
 *              words marked. The drawer lights the pages with a match, with
 *              how many; the tabs count theirs.
 *   a result   opens the page at that step (?q=&at=): the page scrolls to it
 *              and flashes it, every match on the page is marked, and a bar
 *              steps through them, goes back to the results or clears.
 *
 * "/" puts the cursor in the search; Esc clears it. The index is fetched the
 * first time it is needed (app/(app)/manual/search-index), with only the
 * pages this viewer may open. The words are marked with the CSS highlight
 * API, so React's page is never touched.
 */

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { tabClass, TAB_LIST } from '@/lib/ui/tabs'
import { INPUT } from '@/lib/ui/fields'
import { BTN, BTN_ICON } from '@/lib/ui/buttons'
import { withViewAs } from '@/components/ViewAsKeeper'
import { Segmented } from '@/components/ui/Segmented'
import { countsBySlug, fold, search, termsOf, type SearchIndex, type Segment } from '@/lib/manual/search'

export interface FrameTab { key: string; label: string; href: string; on: boolean }
export interface FramePage { slug: string; title: string; href: string; children: FramePage[] }
export interface FrameGroup { group: string; pages: FramePage[] }
/** What's new, pinned above the groups (owner, 16 December 2026): `count`, the changes of a night the person has not seen yet. */
export interface FramePinned { slug: string; title: string; href: string; count: number | null }

const GROUP = 'font-(family-name:--font-display) font-extrabold text-[10.5px] uppercase tracking-[.09em] text-muted px-3 pb-1.5'

let cached: Promise<SearchIndex | null> | null = null
const loadIndex = () => (cached ??= fetch('/manual/search-index', { credentials: 'same-origin' }).then(r => (r.ok ? r.json() as Promise<SearchIndex> : null)).catch(() => { cached = null; return null }))

export function ManualFrame({ tabs, tab, drawer, page, pinned, children }: {
  tabs: FrameTab[]; tab: 'guides' | 'behind'; drawer: FrameGroup[]; page: { slug: string; group: string; title: string }; pinned?: FramePinned | null; children: ReactNode
}) {
  const router = useRouter()
  const path = usePathname()
  const params = useSearchParams()
  const urlQ = params.get('q') ?? ''
  const urlAt = params.get('at') ?? ''
  const [q, setQ] = useState(urlQ)
  const [mode, setMode] = useState<'off' | 'results' | 'find'>(urlQ ? 'find' : 'off')
  const [index, setIndex] = useState<SearchIndex | null>(null)
  const [group, setGroup] = useState('all')
  const inputs = useRef<HTMLInputElement[]>([])

  // The address leads: a result opened, or Back and Forward.
  const [seen, setSeen] = useState(`${urlQ}|${urlAt}|${path}`)
  if (seen !== `${urlQ}|${urlAt}|${path}`) { setSeen(`${urlQ}|${urlAt}|${path}`); setQ(urlQ); setMode(urlQ ? 'find' : 'off') }

  const want = q.trim().length >= 2
  useEffect(() => { if (want && !index) void loadIndex().then(i => { if (i) setIndex(i) }) }, [want, index])

  // "/" anywhere on the manual puts the cursor in the search.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      const el = inputs.current.find(x => x && x.offsetParent !== null)
      if (el) { e.preventDefault(); el.focus(); el.select() }
    }
    document.addEventListener('keydown', on)
    return () => document.removeEventListener('keydown', on)
  }, [])

  const results = useMemo(() => (index && want ? search(index, q) : []), [index, q, want])
  const counts = useMemo(() => countsBySlug(results), [results])
  const byTab = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of results) m.set(r.page.tab, (m.get(r.page.tab) ?? 0) + 1)
    return m
  }, [results])
  const active = mode !== 'off' && want

  const type = (v: string) => { setQ(v); setGroup('all'); setMode(v.trim().length >= 2 ? 'results' : 'off') }
  const clear = () => { setQ(''); setMode('off'); if (urlQ) router.replace(withViewAs(path), { scroll: false }) }
  const open = (href: string, at: string) => {
    setMode('find')
    router.push(withViewAs(`${href}?q=${encodeURIComponent(q.trim())}${at ? `&at=${encodeURIComponent(at)}` : ''}`))
  }

  // Grows with what is typed (owner, 6 December 2026): 280px empty, about 8px a letter, up to 560px.
  const width = `${Math.round(Math.min(Math.max(q.length * 8 + 80, 280), 560))}px`
  const box = (i: number) => (
    <label className="relative block flex-none max-w-full transition-[width] duration-150" style={{ width }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="absolute left-3 top-3 text-muted pointer-events-none" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>
      <input ref={el => { if (el) inputs.current[i] = el }} type="search" value={q} onChange={e => type(e.target.value)} onFocus={() => { void loadIndex().then(x => { if (x) setIndex(x) }); if (want && mode === 'find') setMode('results') }}
        onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); clear() } if (e.key === 'Enter' && results[0]) { e.preventDefault(); open(results[0].page.href, results[0].at) } }}
        placeholder="Search the manual" aria-label="Search the manual" className={`${INPUT} w-full pl-9 pr-3`} />
    </label>
  )

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 shadow-[inset_0_-1px_0_var(--panel-border)]">
      <nav aria-label="System manual" className={TAB_LIST.replace(/shadow-\[[^\]]+\]\s*/, '')}>
        {tabs.map(t => (
          <Link key={t.key} href={t.href} aria-current={t.on ? 'page' : undefined} className={tabClass(t.on)}>
            {t.label}{active && <span className={`ml-1.5 inline-flex min-w-5 h-5 px-1.5 rounded-full items-center justify-center text-[11px] font-bold tabular-nums ${t.on ? 'bg-tn-teal text-[#ffffff]' : 'bg-subtle text-muted'}`}>{byTab.get(t.key) ?? 0}</span>}
          </Link>
        ))}
      </nav>
      <div className="pb-2 w-full sm:w-auto flex justify-end">{box(0)}</div>
      </div>
      <div className="lg:hidden flex flex-col gap-3">
        <details className="rounded-[12px] border border-[var(--panel-border)] bg-white">
          <summary className="cursor-pointer list-none flex items-center justify-between px-4 py-3 min-h-[48px]">
            <span className="flex flex-col"><span className="text-[11px] text-muted">{page.group}</span><span className="font-(family-name:--font-display) font-extrabold text-[14.5px] text-tn-ink">{page.title}</span></span>
            <span className="text-[13px] font-bold text-tn-teal">All {tab === 'guides' ? 'guides' : 'pages'}</span>
          </summary>
          <div className="px-1 pb-3"><Drawer drawer={drawer} current={page.slug} counts={active ? counts : null} pinned={pinned} /></div>
        </details>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)] gap-10 items-start">
        <div className="hidden lg:block lg:sticky lg:top-[81px] lg:max-h-[calc(100vh-97px)] lg:overflow-y-auto">
          <Drawer drawer={drawer} current={page.slug} counts={active ? counts : null} pinned={pinned} />
        </div>
        <article className="min-w-0 flex flex-col gap-6">
          {mode === 'results' && want
            ? <Results q={q} index={index} results={results} group={group} setGroup={setGroup} open={open} />
            : <>
              {mode === 'find' && urlQ && <FindBar q={urlQ} at={urlAt} path={path} onBack={() => setMode('results')} onClear={clear} />}
              {children}
            </>}
        </article>
      </div>
    </>
  )
}

function Drawer({ drawer, current, counts, pinned }: { drawer: FrameGroup[]; current: string; counts: Map<string, number> | null; pinned?: FramePinned | null }) {
  return (
    <nav aria-label="Pages" className="flex flex-col gap-0.5">
      {pinned && <Pinned p={pinned} on={pinned.slug === current} />}
      {drawer.map((g, i) => (
        <div key={g.group} className="flex flex-col gap-0.5">
          {i > 0 && <div className="my-2.5 mx-3 border-t border-[var(--panel-border)]" role="separator" />}
          <div className={GROUP}>{g.group}</div>
          {g.pages.map(p => {
            const inside = p.slug === current || p.children.some(c => c.slug === current)
            const showKids = inside || (!!counts && p.children.some(c => counts.has(c.slug)))
            return (
              <div key={p.slug} className="flex flex-col gap-0.5">
                <Item page={p} on={p.slug === current} n={counts ? counts.get(p.slug) ?? 0 : null} />
                {showKids && p.children.map(c => <Item key={c.slug} page={c} on={c.slug === current} sub n={counts ? counts.get(c.slug) ?? 0 : null} />)}
              </div>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

/** What's new, on top: a spark, and the night's changes not seen yet. */
function Pinned({ p, on }: { p: FramePinned; on: boolean }) {
  return (
    <Link href={p.href} aria-current={on ? 'page' : undefined}
      className={`mb-3 text-[13.5px] pl-3 pr-2.5 py-[7px] rounded-lg border-l-2 transition-colors flex items-center gap-2 ${on ? 'border-tn-teal bg-tn-teal-soft text-tn-teal font-bold' : 'border-transparent text-tn-ink font-bold hover:bg-subtle'}`}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#c99a00" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none"><path d="M12 2l2.4 5.6L20 10l-5.6 2.4L12 18l-2.4-5.6L4 10l5.6-2.4z" /></svg>
      <span className="flex-1 min-w-0">{p.title}</span>
      {!!p.count && <span className="flex-none min-w-[22px] h-5 px-1.5 rounded-full bg-[#F2C40A] text-tn-ink text-[11px] font-extrabold tabular-nums flex items-center justify-center" aria-label={`${p.count} new`}>{p.count}</span>}
    </Link>
  )
}

function Item({ page, on, sub = false, n }: { page: FramePage; on: boolean; sub?: boolean; n: number | null }) {
  const hit = n != null && n > 0
  const dim = n === 0 && !on
  const look = on ? 'border-tn-teal bg-tn-teal-soft text-tn-teal font-bold' : hit ? 'border-transparent bg-[#fbf1cf] text-tn-ink font-bold' : 'border-transparent text-muted font-semibold hover:text-tn-ink hover:bg-subtle'
  return (
    <Link href={page.href} aria-current={on ? 'page' : undefined}
      className={`${sub ? 'text-[13px] pl-6' : 'text-[13.5px] pl-3'} pr-2.5 py-[7px] rounded-lg border-l-2 transition-colors flex items-center gap-2 ${look} ${dim ? 'opacity-40' : ''}`}>
      <span className="flex-1 min-w-0">{page.title}</span>
      {hit && <span className="flex-none min-w-[22px] h-5 px-1.5 rounded-full bg-[#F2C40A] text-tn-ink text-[11px] font-extrabold tabular-nums flex items-center justify-center" aria-label={`${n} ${n === 1 ? 'match' : 'matches'}`}>{n}</span>}
    </Link>
  )
}

const Marked = ({ parts }: { parts: Segment[] }) => <>{parts.map((s, i) => (s.hit ? <mark key={i} className="bg-[#fbe58a] text-inherit rounded-[3px] px-0.5">{s.text}</mark> : <span key={i}>{s.text}</span>))}</>

function Results({ q, index, results, group, setGroup, open }: {
  q: string; index: SearchIndex | null; results: ReturnType<typeof search>; group: string; setGroup: (g: string) => void; open: (href: string, at: string) => void
}) {
  if (!index) return <p className="m-0 text-[14px] text-muted">Searching…</p>
  const groups = [...new Map(results.map(r => [r.page.group, 0])).keys()]
  const pagesHit = new Set(results.map(r => r.page.slug)).size
  const shown = group === 'all' ? results : results.filter(r => r.page.group === group)
  return (
    <section aria-label="Search results" className="flex flex-col gap-3">
      <div className="flex items-baseline gap-2.5 flex-wrap">
        <h2 className="m-0 font-(family-name:--font-display) font-extrabold text-[19px] text-tn-ink">{results.length ? `${results.length} ${results.length === 1 ? 'result' : 'results'} for "${q.trim()}"` : `Nothing for "${q.trim()}"`}</h2>
        {results.length > 0 && <span className="text-[12.5px] text-muted">in {pagesHit} {pagesHit === 1 ? 'page' : 'pages'}, lit in the list on the left · Enter opens the first · Esc clears</span>}
      </div>
      {groups.length > 1 && (
        <Segmented label="Show" value={group} onChange={setGroup}
          options={[{ key: 'all', label: `All ${results.length}` }, ...groups.map(g => ({ key: g, label: `${g} ${results.filter(r => r.page.group === g).length}` }))]} />
      )}
      {!results.length && <p className="m-0 text-[14px] text-foreground">Try another word, or a shorter one: a page name, a button, a step.</p>}
      <div className="flex flex-col gap-2.5">
        {shown.map((r, i) => (
          <button key={`${r.page.slug}:${r.at}:${i}`} type="button" onClick={() => open(r.page.href, r.at)}
            className="text-left bg-white border border-[var(--panel-border)] rounded-[14px] px-[18px] py-3.5 flex gap-4 items-start cursor-pointer transition-shadow hover:border-tn-teal hover:shadow-[0_0_0_3px_rgba(30,125,127,.10)]">
            {r.thumb && (
              // The step's picture, small (public/manual/thumbs, made by scripts/manual-thumbs.sh); hidden when it is missing.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={r.thumb} alt="" width={128} height={77} loading="lazy" onError={e => { e.currentTarget.style.display = 'none' }}
                className="hidden sm:block flex-none w-32 h-[77px] object-cover object-top rounded-[9px] border border-[var(--panel-border)] bg-subtle" />
            )}
            <span className="flex-1 min-w-0 flex flex-col gap-1">
              <span className="font-(family-name:--font-display) font-extrabold text-[10.5px] uppercase tracking-[.08em] text-tn-teal">{[r.page.group, r.page.title, r.at && r.at !== r.page.title ? r.at : null].filter(Boolean).join(' › ')}</span>
              <span className="font-(family-name:--font-display) font-extrabold text-[15.5px] text-tn-ink"><Marked parts={markWords(r.heading, q)} /></span>
              <span className="text-[13.5px] leading-[1.55] text-foreground"><Marked parts={r.snippet} /></span>
            </span>
            <span className="flex-none self-center font-(family-name:--font-display) font-extrabold text-[12.5px] text-tn-teal whitespace-nowrap">Open ›</span>
          </button>
        ))}
      </div>
    </section>
  )
}

function markWords(text: string, q: string): Segment[] {
  const terms = termsOf(q)
  const f = fold(text)
  if (f.length !== text.length) return [{ text, hit: false }]
  const out: Segment[] = []
  let at = 0
  const hits: [number, number][] = []
  for (const w of terms) { let i = f.indexOf(w); while (i >= 0) { hits.push([i, i + w.length]); i = f.indexOf(w, i + w.length) } }
  hits.sort((a, b) => a[0] - b[0])
  for (const [a, b] of hits) { if (a < at) continue; if (a > at) out.push({ text: text.slice(at, a), hit: false }); out.push({ text: text.slice(a, b), hit: true }); at = b }
  if (at < text.length) out.push({ text: text.slice(at), hit: false })
  return out.length ? out : [{ text, hit: false }]
}

/**
 * The page opened from a result: every match marked (CSS highlights, the
 * pictures left out as in the index), the step scrolled to and flashed, and
 * a bar to step through the matches.
 */
function FindBar({ q, at, path, onBack, onClear }: { q: string; at: string; path: string; onBack: () => void; onClear: () => void }) {
  const [ranges, setRanges] = useState<Range[]>([])
  const [now, setNow] = useState(0)
  const bar = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const article = bar.current?.closest('article')
    if (!article) return
    const terms = termsOf(q)
    const found: Range[] = []
    const skip = (el: Element | null) => { for (let e = el; e && e !== article; e = e.parentElement) if (e.tagName === 'FIGURE' || e.hasAttribute('inert') || e.getAttribute('aria-hidden') === 'true' || e.classList.contains('sr-only') || e === bar.current) return true; return false }
    const w = document.createTreeWalker(article, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const text = n.textContent ?? ''
      if (!text.trim() || skip(n.parentElement)) continue
      const f = fold(text)
      if (f.length !== text.length) continue
      for (const t of terms) {
        let i = f.indexOf(t)
        while (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + t.length); found.push(r); i = f.indexOf(t, i + t.length) }
      }
    }
    found.sort((a, b) => a.compareBoundaryPoints(Range.START_TO_START, b))
    setRanges(found)
    // The step the result named: scroll to it and flash it.
    let first = 0
    if (at) {
      const heads = [...article.querySelectorAll('h2, h3')].filter(h => !skip(h))
      const want = fold(at).replace(/\s+/g, ' ').trim()
      const head = heads.find(h => fold([...h.childNodes].filter(c => !(c instanceof Element && c.classList.contains('sr-only'))).map(c => c.textContent).join('')).replace(/\s+/g, ' ').trim() === want)
      if (head) {
        const box = (head.closest('section') ?? head) as HTMLElement
        box.scrollIntoView({ block: 'start', behavior: 'smooth' })
        box.animate?.([{ boxShadow: '0 0 0 3px rgba(242,196,10,.95)', backgroundColor: '#fffbeb' }, { boxShadow: '0 0 0 3px rgba(242,196,10,0)', backgroundColor: 'transparent' }], { duration: 2400, easing: 'ease-out' })
        const i = found.findIndex(r => box.contains(r.startContainer))
        if (i >= 0) first = i
      }
    }
    setNow(first)
  }, [q, at, path])

  useEffect(() => {
    const h = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight
    const reg = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights
    if (!h || !reg) return
    reg.set('manual-find', new h(...ranges))
    if (ranges[now]) reg.set('manual-find-now', new h(ranges[now]))
    return () => { reg.delete('manual-find'); reg.delete('manual-find-now') }
  }, [ranges, now])

  const go = (d: number) => {
    if (!ranges.length) return
    const i = (now + d + ranges.length) % ranges.length
    setNow(i)
    ranges[i].startContainer.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }

  return (
    <div ref={bar} className="sticky top-[calc(var(--chrome-top,64px)+8px)] z-[3] flex flex-wrap items-center gap-2.5 bg-white border border-[var(--panel-border)] rounded-[12px] px-3 py-2 text-[13px] shadow-[0_6px_16px_-10px_rgba(1,35,88,.35)]">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>
      <span><b className="text-tn-ink">&ldquo;{q}&rdquo;</b> · {ranges.length} on this page</span>
      {ranges.length > 0 && <span className="text-muted tabular-nums">{now + 1} of {ranges.length}</span>}
      <button type="button" className="w-8 h-8 rounded-lg text-muted hover:bg-subtle hover:text-tn-ink" onClick={() => go(-1)} aria-label="Previous match">‹</button>
      <button type="button" className="w-8 h-8 rounded-lg text-muted hover:bg-subtle hover:text-tn-ink" onClick={() => go(1)} aria-label="Next match">›</button>
      <span className="flex-1" />
      <button type="button" className={BTN.link} onClick={onBack}>Back to the results</button>
      <button type="button" className="w-8 h-8 rounded-lg text-muted hover:bg-subtle hover:text-tn-ink" onClick={onClear} aria-label="Clear the search">✕</button>
    </div>
  )
}
