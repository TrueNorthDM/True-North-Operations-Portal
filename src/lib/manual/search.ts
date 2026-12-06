/**
 * The System manual's search (owner, 6 December 2026; mockup "Manual search").
 *
 * The index is the text of every manual page, cut at its headings: each guide
 * step, each part and each section of Behind the portal is one entry, with
 * the heading it sits under. search-index.json holds it, made from the pages
 * themselves by search-index.test.tsx (the pictures are left out: they are
 * screens with made-up data). The server hands each viewer only the pages
 * they may open (app/(app)/manual/search-index/route.ts).
 *
 * Everything here is pure, so the tests hold it: the words, the matches, the
 * order and the sentence shown with each result.
 */

/** One entry of the index: a page's slug, the heading it sits under ('' for the text before the first one) and its text. */
export interface IndexChunk { slug: string; h: string; t: string; /** The step's picture: its place among the page's pictures (1 is the first), for the thumbnail (public/manual/thumbs/<slug>-<p>.jpg). */ p?: number }

/** A page as the search shows it. */
export interface IndexPage { slug: string; tab: 'guides' | 'behind'; group: string; title: string; href: string }

export interface SearchIndex { pages: IndexPage[]; chunks: IndexChunk[] }

export interface SearchResult {
  page: IndexPage
  /** The heading the match sits under, or the page title for the text above the first heading. */
  heading: string
  /** The heading to scroll to on the page ('' for the top). */
  at: string
  /** The step's picture, as a small image: public/manual/thumbs/<slug>-<p>.jpg; null when the step has none. */
  thumb: string | null
  snippet: Segment[]
  score: number
}

/** A piece of a sentence, marked when it is one of the words searched. */
export interface Segment { text: string; hit: boolean }

/** Lower case, accents off, so "Ferias" finds "férias" and "VACATION" finds "Vacation". */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/** The words searched: two letters or more each, at most 6. */
export function termsOf(query: string): string[] {
  return [...new Set(fold(query).split(/[^a-z0-9]+/).filter(w => w.length >= 2))].slice(0, 6)
}

const count = (hay: string, w: string) => { let n = 0, i = hay.indexOf(w); while (i >= 0) { n++; i = hay.indexOf(w, i + w.length) } return n }

/**
 * The entries holding every word, best first: a word in the page title or the
 * heading counts most, then how often the words appear; ties keep the
 * manual's reading order (the order of `pages`).
 */
export function search(index: SearchIndex, query: string, limit = 60): SearchResult[] {
  const terms = termsOf(query)
  if (!terms.length) return []
  const pageOf = new Map(index.pages.map((p, i) => [p.slug, { p, i }]))
  const out: (SearchResult & { order: number })[] = []
  index.chunks.forEach((c, ci) => {
    const pg = pageOf.get(c.slug)
    if (!pg) return
    const title = fold(pg.p.title), head = fold(c.h), body = fold(c.t)
    const all = `${title} ${head} ${body}`
    if (!terms.every(w => all.includes(w))) return
    let score = 0
    for (const w of terms) score += (title.includes(w) ? 6 : 0) + (head.includes(w) ? 4 : 0) + Math.min(count(body, w), 5)
    out.push({ page: pg.p, heading: c.h || pg.p.title, at: c.h, thumb: c.p ? thumbOf(c.slug, c.p) : null, snippet: snippetOf(c.t || c.h, terms), score, order: pg.i * 10000 + ci })
  })
  return out.sort((a, b) => b.score - a.score || a.order - b.order).slice(0, limit).map(r => ({ page: r.page, heading: r.heading, at: r.at, thumb: r.thumb, snippet: r.snippet, score: r.score }))
}

/** Where a step's picture is kept as a small image (made by scripts/manual-thumbs.sh from the pages). */
export const thumbOf = (slug: string, p: number) => `/manual/thumbs/${slug}-${p}.jpg`

/** How many entries match on each page, for the drawer's numbers. */
export function countsBySlug(results: readonly SearchResult[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const r of results) m.set(r.page.slug, (m.get(r.page.slug) ?? 0) + 1)
  return m
}

/**
 * The sentence shown with a result: about 200 characters around the first
 * word found, cut at spaces, with each word searched marked.
 */
export function snippetOf(text: string, terms: readonly string[], width = 200): Segment[] {
  const folded = fold(text)
  const firsts = terms.map(w => folded.indexOf(w)).filter(i => i >= 0)
  const first = firsts.length ? Math.min(...firsts) : 0
  let from = Math.max(0, first - Math.floor(width / 3))
  let to = Math.min(text.length, from + width)
  if (from > 0) { const sp = text.indexOf(' ', from); if (sp > 0 && sp < first) from = sp + 1 }
  if (to < text.length) { const sp = text.lastIndexOf(' ', to); if (sp > first) to = sp }
  const piece = text.slice(from, to)
  return marks((from > 0 ? '…' : '') + piece + (to < text.length ? '…' : ''), terms)
}

/** Splits a text into plain and marked pieces, one marked piece for each word searched found in it. */
export function marks(text: string, terms: readonly string[]): Segment[] {
  if (!terms.length) return [{ text, hit: false }]
  const folded = fold(text)
  // fold() keeps the length for the letters the manual uses, so its positions read on the original text.
  const same = folded.length === text.length
  const hits: [number, number][] = []
  for (const w of terms) { let i = folded.indexOf(w); while (i >= 0) { hits.push([i, i + w.length]); i = folded.indexOf(w, i + w.length) } }
  if (!same || !hits.length) return [{ text, hit: false }]
  hits.sort((a, b) => a[0] - b[0])
  const out: Segment[] = []
  let at = 0
  for (const [a, b] of hits) {
    if (a < at) continue
    if (a > at) out.push({ text: text.slice(at, a), hit: false })
    out.push({ text: text.slice(a, b), hit: true })
    at = b
  }
  if (at < text.length) out.push({ text: text.slice(at), hit: false })
  return out
}

/**
 * A rendered page cut into entries at its headings (h2 and h3), for the
 * index. The pictures (figures and anything inert), screen reader only text
 * and drawings are left out. Runs on a DOM: the index test's.
 */
export function chunksOf(root: Element, slug: string): IndexChunk[] {
  const skip = (el: Element | null): boolean => {
    for (let e = el; e && e !== root; e = e.parentElement) {
      if (e.tagName === 'FIGURE' || e.tagName === 'svg' || e.tagName === 'SCRIPT' || e.tagName === 'STYLE' || e.hasAttribute('inert') || e.getAttribute('aria-hidden') === 'true' || e.classList.contains('sr-only')) return true
    }
    return false
  }
  const chunks: { h: string; parts: string[]; p?: number }[] = [{ h: '', parts: [] }]
  let pictures = 0
  const doc = root.ownerDocument
  const walker = doc.createTreeWalker(root, 0x1 | 0x4) // elements and text
  let heading: Element | null = null
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === 1) {
      const el = n as Element
      // A picture (a figure holding an inert screen): the step it sits in keeps its place for the thumbnail.
      if (el.tagName === 'FIGURE' && el.querySelector('[inert]')) {
        pictures++
        const cur = chunks[chunks.length - 1]
        if (cur.p == null) cur.p = pictures
        continue
      }
      if ((el.tagName === 'H2' || el.tagName === 'H3') && !skip(el)) {
        heading = el
        const h = textOf(el, skip)
        if (h) chunks.push({ h, parts: [] })
      }
      continue
    }
    const parent = n.parentElement
    if (!parent || skip(parent) || (heading && heading.contains(n))) continue
    const t = (n.textContent ?? '').trim()
    if (t) chunks[chunks.length - 1].parts.push(t)
  }
  return chunks
    .map(c => ({ slug, h: c.h, t: c.parts.join(' ').replace(/\s+/g, ' ').replace(/ ([,.;:!?)])/g, '$1').trim(), ...(c.p ? { p: c.p } : {}) }))
    // The line above a guide's title ("Requests · 4 minutes") says nothing to search.
    .filter(c => c.h ? true : c.t.length > 60)
}

function textOf(el: Element, skip: (e: Element | null) => boolean): string {
  const parts: string[] = []
  const w = el.ownerDocument.createTreeWalker(el, 0x4)
  for (let n = w.nextNode(); n; n = w.nextNode()) if (!skip(n.parentElement)) parts.push(n.textContent ?? '')
  return parts.join('').replace(/\s+/g, ' ').trim()
}
