'use client'

/**
 * "The portal has been updated. Please reload to continue." (Lana and owner,
 * 10 December 2026; mockup "Entries actions and reload", B): a page opened
 * before a new version went out calls server actions the new build no longer
 * has, so its clicks fail (a job switch that did not switch). The page keeps
 * the build it was opened with (`build`) and shows this bar at the bottom as
 * soon as it knows it is older:
 *
 *   - the server runs another build (/api/version), asked when the tab comes
 *     back into view and every few minutes while it is in view
 *   - or a click already failed for that reason (isStalePage in action-error.ts)
 *
 * It stays until the page is reloaded. Reload uses the auto clock-out's red.
 */

import { useEffect, useState } from 'react'
import { BTN } from '@/lib/ui/buttons'
import { STALE_EVENT } from '@/lib/ui/action-error'
import { setPageBuild } from '@/lib/ui/page-build'

const EVERY_MS = 5 * 60_000
const RELOAD = 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5'

export function UpdateNotice({ build }: { build: string }) {
  const [old, setOld] = useState(false)
  // The loading screen compares with it too (SlowLoadHint).
  setPageBuild(build)
  useEffect(() => {
    if (build === 'unknown') return
    let live = true
    const check = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const r = await fetch('/api/version', { cache: 'no-store' })
        if (!r.ok) return
        const j = (await r.json()) as { id?: string }
        if (live && j.id && j.id !== 'unknown' && j.id !== build) setOld(true)
      } catch { /* offline: ask again later */ }
    }
    const stale = () => setOld(true)
    const t = setInterval(check, EVERY_MS)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    window.addEventListener(STALE_EVENT, stale)
    return () => {
      live = false
      clearInterval(t)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
      window.removeEventListener(STALE_EVENT, stale)
    }
  }, [build])
  if (!old) return null
  return (
    <div role="alert" className="fixed z-[80] bottom-3 left-3 right-3 md:bottom-5 md:left-[88px] md:right-6 flex flex-wrap md:flex-nowrap items-center gap-3.5 rounded-[14px] bg-tn-primary text-[#ffffff] px-3.5 py-3 md:pl-[18px] shadow-[0_18px_40px_-12px_rgba(1,35,88,.55)]">
      <span className="w-[34px] h-[34px] rounded-[10px] bg-[rgba(255,255,255,.12)] text-[#F2C40A] flex items-center justify-center flex-none">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={RELOAD} /></svg>
      </span>
      <span className="flex-1 min-w-[180px] flex flex-col gap-0.5 leading-[1.35]">
        <b className="font-(family-name:--font-display) font-extrabold text-[14.5px]">The portal has been updated.</b>
        <span className="text-[13px] opacity-85">Please reload to continue. Anything you click before that may not save.</span>
      </span>
      <button type="button" onClick={() => window.location.reload()} className={`${BTN.danger} flex-none w-full md:w-auto justify-center`}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={RELOAD} /></svg>
        Reload
      </button>
    </div>
  )
}
