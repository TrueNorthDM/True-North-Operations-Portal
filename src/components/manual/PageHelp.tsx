'use client'

/**
 * The info icon beside a page's title (owner, 11 December 2026; mockup "Manual
 * popup", way 2): on a page that has a guide in the System manual, it opens that
 * guide floating over the page (GuideFloat). Nothing on a page without one.
 */

import { usePathname } from 'next/navigation'
import { helpFor } from '@/lib/manual/page-help'
import { openGuide } from './GuideFloat'

export function PageHelp({ className = '' }: { className?: string }) {
  const t = helpFor(usePathname())
  if (!t) return null
  return (
    <span className={`group relative inline-flex align-middle ml-2.5 ${className}`}>
      <button type="button" aria-label="How this page works" onClick={() => openGuide(t)}
        className="w-[30px] h-[30px] rounded-full border border-[#cbd2da] bg-white text-tn-teal flex items-center justify-center cursor-pointer shadow-[0_1px_2px_rgba(1,35,88,.06)] hover:border-tn-teal transition-colors">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
      </button>
      <span role="tooltip" className="pointer-events-none absolute left-[40px] top-1/2 -translate-y-1/2 whitespace-nowrap rounded-[8px] bg-tn-primary px-2.5 py-1.5 font-sans font-bold text-[12.5px] leading-normal tracking-normal text-[#ffffff] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity z-30 shadow-[0_8px_20px_-8px_rgba(1,35,88,.5)]">
        How this page works
      </span>
    </span>
  )
}
