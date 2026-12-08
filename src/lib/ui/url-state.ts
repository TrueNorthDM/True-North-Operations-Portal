'use client'

/**
 * A tab or a filter kept in the page's address (Tina, 8 December 2026): the
 * browser's Back comes to the screen as it was left (Approvals on Decided,
 * filtered on Time off), a reload keeps it, and the link can be shared.
 *
 * The address is changed in place (history.replaceState), so a tab click adds
 * no step to Back: Back leaves the page, and coming back to it finds the tab.
 * Next keeps useSearchParams in step with replaceState, so the value follows.
 * The default value is left out of the address, to keep it short.
 */

import { useCallback } from 'react'
import { useSearchParams } from 'next/navigation'

/** One value of the address changed in place, or taken out (null): for a screen whose first tab comes from the server. */
export function setUrlParam(key: string, value: string | null): void {
  if (typeof window === 'undefined') return
  try {
    const u = new URL(window.location.href)
    if (value === null) u.searchParams.delete(key)
    else u.searchParams.set(key, value)
    window.history.replaceState(window.history.state, '', u)
  } catch { /* the address is a convenience */ }
}

export function useUrlState<T extends string>(key: string, fallback: T, allowed: readonly T[]): [T, (v: T) => void] {
  const params = useSearchParams()
  const raw = params?.get(key) ?? null
  const value = raw !== null && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback
  const set = useCallback((v: T) => {
    if (typeof window === 'undefined') return
    try {
      const u = new URL(window.location.href)
      if (v === fallback) u.searchParams.delete(key)
      else u.searchParams.set(key, v)
      window.history.replaceState(window.history.state, '', u)
    } catch { /* the address is a convenience */ }
  }, [key, fallback])
  return [value, set]
}
