/**
 * GET /manual/search-index: the System manual's search index (owner, 6
 * December 2026; lib/manual/search.ts), with only the pages this viewer may
 * open: the Admin guides for Admins and Super Admins, How it runs for Super
 * Admins (man-runs), as the pages themselves decide.
 */

import { loadAccess } from '@/lib/access/resolve'
import { PAGES, canRead, readingOrder, pageHref } from '@/lib/manual/registry'
import type { IndexChunk, SearchIndex } from '@/lib/manual/search'
import chunks from '@/lib/manual/search-index.json'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const access = await loadAccess()
  if (!access.can('manual')) return new Response('Not found.', { status: 404 })
  const viewer = { superAdmin: access.can('man-runs'), admin: access.level === 'admin' || access.level === 'super_admin' }
  // Reading order: Guides top to bottom, then Behind the portal.
  const order = [...readingOrder('guides', viewer), ...readingOrder('behind', viewer)]
  const pages = order.filter(p => canRead(p, viewer)).map(p => ({ slug: p.slug, tab: p.tab, group: p.group, title: p.title, href: pageHref(p) }))
  const open = new Set(pages.map(p => p.slug))
  const body: SearchIndex = { pages, chunks: (chunks as IndexChunk[]).filter(c => open.has(c.slug) && PAGES.some(p => p.slug === c.slug)) }
  return Response.json(body, { headers: { 'Cache-Control': 'private, max-age=300' } })
}
