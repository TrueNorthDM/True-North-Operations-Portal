// People > History: how things came to be at True North, told with dates.
// Everyone signed in can read it, like Organization. The first tab is the
// portal's own story (components/history/PortalHistory.tsx, content in
// lib/history/portal.ts); other histories, True North's first, join as tabs.

import { PageHelp } from '@/components/manual/PageHelp'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { PortalHistory } from '@/components/history/PortalHistory'
import { TAB, TAB_LIST, tabClass } from '@/lib/ui/tabs'
import { PAGE_TITLE } from '@/lib/ui/type'

export const metadata = { title: 'History' }

export default function HistoryPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div>
          <Breadcrumb self="/history" />
          <h1 className={PAGE_TITLE}>History<PageHelp /></h1>
          <p className="text-[14px] text-muted mt-1 m-0">How things came to be at True North, told with dates. The portal&apos;s story comes first; more histories will join it here.</p>
        </div>
        <nav aria-label="Histories" className={TAB_LIST}>
          <span aria-current="page" className={tabClass(true)}>The portal</span>
          <span aria-disabled="true" className={`${TAB} border-transparent text-[#b3bcc8] cursor-default`}>True North <span className="text-[11px] ml-1">later</span></span>
        </nav>
      </div>
      <PortalHistory />
    </div>
  )
}
