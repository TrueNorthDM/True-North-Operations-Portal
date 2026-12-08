'use client'

/**
 * "‹ Back to Approvals" before the trail at the top of a page (Tina, 8 December
 * 2026; mockup "Back button", option A): it goes to the portal page you were on
 * before, as you left it (its tab and filters are in its address, url-state.ts).
 *
 *   NavTracker  in the layout, on every page: remembers the page before this one
 *               (path and address, the address following its tab and filters)
 *   BackLink    in the trail (Breadcrumb): names the page it sits on, for when
 *               it becomes the page before, and shows the way back to the one
 *               before; nothing when there is none (a page opened from a link)
 *
 * Kept per browser tab (sessionStorage); without it, nothing shows.
 */

import Link from 'next/link'
import { useEffect, useSyncExternalStore } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { withViewAs } from '@/components/ViewAsKeeper'

interface Spot { path: string; href: string }
interface Trail { cur: Spot | null; prev: Spot | null; names: Record<string, string> }

const KEY = 'tn-back'
const listeners = new Set<() => void>()
let trail: Trail | null = null

function read(): Trail {
  if (trail) return trail
  try { trail = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Trail | null } catch { trail = null }
  if (!trail || typeof trail !== 'object') trail = { cur: null, prev: null, names: {} }
  if (!trail.names) trail.names = {}
  return trail
}
function write(next: Trail) {
  trail = next
  try { sessionStorage.setItem(KEY, JSON.stringify(next)) } catch { /* only for this tab */ }
  listeners.forEach(l => l())
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** The layout's part: every page visited, the one before kept. */
export function NavTracker() {
  const path = usePathname()
  const params = useSearchParams()
  const query = params?.toString() ?? ''
  useEffect(() => {
    if (!path) return
    const t = read()
    const href = `${path}${query ? `?${query}` : ''}`
    if (t.cur?.path === path) {
      // Same page, another tab or filter: the address it will be gone back to.
      if (t.cur.href !== href) write({ ...t, cur: { path, href } })
      return
    }
    write({ ...t, prev: t.cur, cur: { path, href } })
  }, [path, query])
  return null
}

/** The way back, in the trail. `here` is this page's name, as the trail says it. */
export function BackLink({ here }: { here: string }) {
  const path = usePathname()
  const t = useSyncExternalStore(subscribe, read, () => null)
  useEffect(() => {
    if (!path) return
    const cur = read()
    if (cur.names[path] !== here) write({ ...cur, names: { ...cur.names, [path]: here } })
  }, [path, here])
  // Just arrived: the tracker (in the layout) moves the trail after this, so the page left is still `cur`.
  const prev = t?.cur && t.cur.path !== path ? t.cur : t?.prev
  if (!t || !path || !prev || prev.path === path) return null
  const name = t.names[prev.path] ?? (prev.path === '/' ? 'Home' : 'the previous page')
  return (
    <span className="flex items-center gap-1.5 mr-1">
      <Link href={withViewAs(prev.href)} className="inline-flex items-center gap-1 font-bold text-tn-teal hover:underline">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
        Back to {name}
      </Link>
      <span aria-hidden="true" className="w-px h-3.5 bg-[#d9dee6] ml-1" />
    </span>
  )
}
