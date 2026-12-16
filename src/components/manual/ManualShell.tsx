// The System manual's frame (owner, 4 November 2026; mockup "System Manual
// Guides"): the title, the two tabs (Guides, Behind the portal), the tab's
// drawer on the left (groups with a rule between them, pages A to Z, a guide's
// steps under it) and Previous and Next under the page. On a phone the drawer
// folds into "All guides" above the page. The tabs, the drawer and the search
// (owner, 6 December 2026) are ManualSearch's ManualFrame.

import Link from 'next/link'
import type { ReactNode } from 'react'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { PAGE_TITLE } from '@/lib/ui/type'
import { GuideVideosProvider } from './GuideVideos'
import { ManualFrame, type FramePinned } from './ManualSearch'
import { TAB_LABEL, drawerFor, pageHref, readingOrder, type ManualPage, type ManualTab, type ManualViewer } from '@/lib/manual/registry'

function NextPrev({ tab, page, viewer }: { tab: ManualTab; page: ManualPage; viewer: ManualViewer }) {
  const order = readingOrder(tab, viewer)
  const i = order.findIndex(p => p.slug === page.slug)
  const prev = i > 0 ? order[i - 1] : null
  const next = i >= 0 && i < order.length - 1 ? order[i + 1] : null
  if (!prev && !next) return null
  const CARD = 'flex-[1_1_220px] flex flex-col gap-0.5 rounded-[12px] border border-[var(--panel-border)] bg-white px-4 py-3 hover:border-tn-teal transition-colors'
  return (
    <div className="flex flex-wrap gap-3 border-t border-[var(--panel-border)] pt-5 mt-4">
      {prev ? <Link href={pageHref(prev)} className={CARD}><span className="text-[12px] text-muted">Previous</span><span className="font-(family-name:--font-display) font-extrabold text-[14.5px] text-tn-ink">{prev.title}</span></Link> : <span className="flex-[1_1_220px]" />}
      {next && <Link href={pageHref(next)} className={`${CARD} items-end text-right`}><span className="text-[12px] text-muted">Next</span><span className="font-(family-name:--font-display) font-extrabold text-[14.5px] text-tn-ink">{next.title}</span></Link>}
    </div>
  )
}

export function ManualShell({ tab, page, viewer, pinned, children }: { tab: ManualTab; page: ManualPage; viewer: ManualViewer; pinned?: FramePinned | null; children: ReactNode }) {
  const tabs: ManualTab[] = ['guides', 'behind']
  const first = (t: ManualTab) => readingOrder(t, viewer)[0]
  return (
    <div className="flex flex-col gap-5">
      <div>
        <Breadcrumb self="/manual" />
        <h1 className={PAGE_TITLE}>System manual</h1>
        <p className="mt-1.5 text-muted">Step-by-step guides to every part of the portal, and how it works behind the scenes.</p>
      </div>
      <ManualFrame tab={tab} page={{ slug: page.slug, group: page.group, title: page.title }} pinned={tab === 'guides' ? pinned : null}
        tabs={tabs.map(t => ({ key: t, label: TAB_LABEL[t], href: pageHref(first(t)), on: t === tab }))}
        drawer={drawerFor(tab, viewer).map(g => ({ group: g.group, pages: g.pages.map(p => ({ slug: p.slug, title: p.title, href: pageHref(p), children: p.children.map(c => ({ slug: c.slug, title: c.title, href: pageHref(c), children: [] })) })) }))}>
        <GuideVideosProvider videos={page.videos ?? []} title={page.title} slug={page.tab === 'guides' ? page.slug : undefined}>{children}</GuideVideosProvider>
        <NextPrev tab={tab} page={page} viewer={viewer} />
      </ManualFrame>
    </div>
  )
}
