'use client'

/**
 * Inside the floating guide's frame (/manual-embed), a link to another part of
 * the portal opens in the portal itself, not in the little frame (owner, 11
 * December 2026). A link to a place in the same guide (#part) stays here.
 */

import { useEffect } from 'react'
import { withViewAs } from '@/components/ViewAsKeeper'

export function EmbedLinks() {
  useEffect(() => {
    const click = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return
      const url = new URL(a.href, window.location.href)
      if (url.origin === window.location.origin && url.pathname === window.location.pathname) return
      e.preventDefault()
      e.stopPropagation()
      // The portal's window, keeping a View Stage preview (withViewAs).
      const to = url.origin === window.location.origin ? withViewAs(`${url.pathname}${url.search}${url.hash}`) : url.href
      ;(window.top ?? window).location.assign(to)
    }
    document.addEventListener('click', click, true)
    return () => document.removeEventListener('click', click, true)
  }, [])
  return null
}
