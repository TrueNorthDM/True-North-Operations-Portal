'use client'

/**
 * A page that takes too long to arrive (Tina, 15 December 2026: a click on the menu
 * sometimes stays on the grey loading screen). Shown inside PageSkeleton:
 *
 *   - from 4 seconds it asks the server which build it runs (/api/version). When the
 *     portal was updated since this page opened, the old page can no longer finish the
 *     trip, so it reloads on its own, once, and the new version opens the same address.
 *   - from 10 seconds it says so and offers Reload. While the server does not answer
 *     (it restarts for a few seconds after an update) it says that instead, and reloads
 *     on its own as soon as it answers again.
 *
 * One automatic reload a minute at most, so a page that is only slow never loops.
 */

import { useEffect, useState } from 'react'
import { BTN, BTN_ICON } from '@/lib/ui/buttons'
import { pageBuild } from '@/lib/ui/page-build'

const KEY = 'tn-slow-reload'
const RELOAD = 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5'

function reloadOnce(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0)
    if (Date.now() - last < 60_000) return false
    sessionStorage.setItem(KEY, String(Date.now()))
  } catch { /* no storage: still reload once */ }
  window.location.reload()
  return true
}

export function SlowLoadHint() {
  const [show, setShow] = useState<null | 'slow' | 'down'>(null)
  useEffect(() => {
    const start = Date.now()
    let live = true, wasDown = false
    const ask = async () => {
      if (!live) return
      let state: 'old' | 'same' | 'down' = 'down'
      try {
        const ctl = new AbortController()
        const t = setTimeout(() => ctl.abort(), 4000)
        const r = await fetch('/api/version', { cache: 'no-store', signal: ctl.signal })
        clearTimeout(t)
        if (r.ok) {
          const id = ((await r.json()) as { id?: string }).id
          const mine = pageBuild()
          state = id && id !== 'unknown' && mine !== 'unknown' && id !== mine ? 'old' : 'same'
        }
      } catch { state = 'down' }
      if (!live) return
      if (state === 'old' || (state === 'same' && wasDown)) { if (reloadOnce()) return }
      if (state === 'down') wasDown = true
      if (Date.now() - start >= 10_000) setShow(state === 'down' ? 'down' : 'slow')
    }
    const first = setTimeout(() => void ask(), 4000)
    const every = setInterval(() => void ask(), 3000)
    return () => { live = false; clearTimeout(first); clearInterval(every) }
  }, [])
  if (!show) return null
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[var(--panel-border)] bg-white px-4 py-3">
      <span className="flex-1 min-w-[200px] text-[13.5px] text-tn-ink leading-[1.45]">
        {show === 'down'
          ? 'The portal is restarting after an update. It usually takes a few seconds; this page opens by itself when it is back.'
          : 'This is taking longer than usual.'}
      </span>
      <button type="button" onClick={() => window.location.reload()} className={BTN.smallWhite}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={RELOAD} /></svg>
        Reload
      </button>
    </div>
  )
}
