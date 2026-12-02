// Bonuses (Finance, December 2026): a gift or bonus True North decided to give
// someone, added to their next invoice or their next pay. Each person sees
// their own; Super Admins and Finance see everyone's and record them. The
// data is lib/timeclock/bonuses-data.ts.

import { requireSurface } from '@/lib/access/resolve'
import { viewerFor } from '@/lib/timeclock/clocky-context'
import { loadBonusesPage } from '@/lib/timeclock/bonuses-data'
import { BonusesLive } from '@/components/requests/RequestsLive'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Bonuses' }

export default async function BonusesRoute() {
  const access = await requireSurface('rq-bonuses')
  const v = await viewerFor(access)
  const data = await loadBonusesPage(access, v?.zone ?? 'America/New_York')
  if (!data) return <p role="alert" className="m-0 text-[13px] font-semibold text-[#c8323d]">Your login is not linked to anyone in the Directory.</p>
  return <BonusesLive data={data} />
}
