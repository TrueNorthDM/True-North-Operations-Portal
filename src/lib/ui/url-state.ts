'use client'

/**
 * A tab or a filter kept in the page's address (Tina, 8 December 2026): the
 * browser's Back comes to the screen as it was left (Approvals on Decided,
 * filtered on Time off), a reload keeps it, and the link can be shared.
 *
 * The click changes the screen at once (the value is kept here), and the
 * address follows in place (history.replaceState with null, as Next asks: its
 * own state there kept Next from seeing the change, and the tabs stopped
 * switching until a reload, 9 December 2026). A tab click adds no step to Back:
 * Back leaves the page, and coming back to it finds the tab. When the address
 * changes by itself (Back, a link), the value follows it.
 * The default value is left out of the address, to keep it short.
 */

import { useCallback, useState } from 'react'
import { useSearchParams } from 'next/navigation'

/** One value of the address changed in place, or taken out (null): for a screen whose first tab comes from the server. */
export function setUrlParam(key: string, value: string | null): void {
  if (typeof window === 'undefined') return
  try {
    const u = new URL(window.location.href)
    if (value === null) u.searchParams.delete(key)
    else u.searchParams.set(key, value)
    window.history.replaceState(null, '', `${u.pathname}${u.search}${u.hash}`)
  } catch { /* the address is a convenience */ }
}

export function useUrlState<T extends string>(key: string, fallback: T, allowed: readonly T[]): [T, (v: T) => void] {
  const params = useSearchParams()
  const raw = params?.get(key) ?? null
  const fromUrl = raw !== null && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback
  const [value, setValue] = useState<T>(fromUrl)
  // The address changed without a click here (Back, a link): follow it.
  const [seen, setSeen] = useState<T>(fromUrl)
  if (seen !== fromUrl) {
    setSeen(fromUrl)
    setValue(fromUrl)
  }
  const set = useCallback((v: T) => {
    setValue(v)
    setSeen(v)
    setUrlParam(key, v === fallback ? null : v)
  }, [key, fallback])
  return [value, set]
}
