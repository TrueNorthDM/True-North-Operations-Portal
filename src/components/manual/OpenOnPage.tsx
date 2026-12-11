'use client'

/**
 * "Open on the Agenda page" beside a guide's title (owner, 11 December 2026;
 * mockup "Manual popup", way 1): takes you to the page the guide is about, with
 * the guide floating over it (GuideFloat). Only on guides that have a page.
 */

import { useRouter } from 'next/navigation'
import { GUIDE_PAGE } from '@/lib/manual/page-help'
import { BTN, BTN_ICON } from '@/lib/ui/buttons'
import { withViewAs } from '@/components/ViewAsKeeper'
import { openGuide } from './GuideFloat'

export function OpenOnPage({ slug }: { slug: string }) {
  const router = useRouter()
  const page = GUIDE_PAGE[slug]
  if (!page) return null
  return (
    <button type="button" className={BTN.smallWhite} onClick={() => { openGuide({ slug }); router.push(withViewAs(page.href)) }}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3h7v7M21 3l-9 9M5 5h5M5 5v14h14v-5" /></svg>
      Open on the {page.name} page
    </button>
  )
}
