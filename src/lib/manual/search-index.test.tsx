import { describe, it, expect, vi, beforeAll } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

// The pictures are real screens: their routers and server actions never run here.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {}, back: () => {}, prefetch: () => {} }),
  usePathname: () => '/manual',
  useSearchParams: () => new URLSearchParams(),
}))

import { ManualContent } from '@/components/manual/ManualContent'
import { PAGES } from './registry'
import { chunksOf, type IndexChunk } from './search'

beforeAll(() => {
  globalThis.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } } as unknown as typeof IntersectionObserver
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as unknown as typeof window.matchMedia
})

const FILE = join(process.cwd(), 'src/lib/manual/search-index.json')

/**
 * The manual's search index (owner, 6 December 2026) is made from the pages
 * themselves. When a page changes, the index must follow: run this test
 * locally and it writes the new search-index.json (commit it with the page).
 * In CI a stale index fails here, with that instruction.
 */
describe('the System manual search index', () => {
  it('holds the text of every page, as the pages read now', () => {
    const chunks: IndexChunk[] = []
    for (const p of PAGES) {
      const { container } = render(<ManualContent slug={p.slug} superOnly={[]} />)
      chunks.push(...chunksOf(container, p.slug))
      cleanup()
    }
    expect(new Set(chunks.map(c => c.slug)).size).toBe(PAGES.length)
    const next = JSON.stringify(chunks)
    const now = existsSync(FILE) ? readFileSync(FILE, 'utf8') : ''
    if (now === next) return
    if (process.env.CI) throw new Error('src/lib/manual/search-index.json is out of date: the manual changed. Run "node node_modules/vitest/vitest.mjs run src/lib/manual/search-index.test.tsx" locally and commit the file it writes.')
    writeFileSync(FILE, next)
    console.warn('[manual search] search-index.json written again: commit it with the manual change.')
  }, 120_000)
})
