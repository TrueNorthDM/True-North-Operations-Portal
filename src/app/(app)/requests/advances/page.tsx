// Advances (owner and Finance, December 2026): money paid ahead of an invoice
// or of the pay, taken off the next ones in installments. Contractors and US
// employees ask for their own; Super Admins and Finance also see everyone's and
// record one already agreed. The data is lib/timeclock/advances-data.ts; the
// decisions are on Approvals.

import { requireSurface } from '@/lib/access/resolve'
import { viewerFor } from '@/lib/timeclock/clocky-context'
import { loadAdvancesPage } from '@/lib/timeclock/advances-data'
import { AdvancesLive } from '@/components/requests/RequestsLive'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Advances' }

export default async function AdvancesRoute() {
  const access = await requireSurface('rq-advances')
  const v = await viewerFor(access)
  const data = await loadAdvancesPage(access, v?.zone ?? 'America/New_York')
  if (!data) return <p role="alert" className="m-0 text-[13px] font-semibold text-[#c8323d]">Your login is not linked to anyone in the Directory.</p>
  return <AdvancesLive data={data} />
}
