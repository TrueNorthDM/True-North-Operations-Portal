// Tickets (owner, 3 December 2026): every fix and change to the portal, with
// the day it came up, the day it was done and about how long it took. Its own
// icon on the rail. Everyone reads it; Super Admins and whoever holds "Add and
// change tickets" (tk-edit) change it. The data is lib/tickets/data.ts.

import { requireSurface } from '@/lib/access/resolve'
import { viewerFor } from '@/lib/timeclock/clocky-context'
import { loadTicketsPage } from '@/lib/tickets/data'
import { TicketsLive } from '@/components/tickets/TicketsLive'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Tickets' }

export default async function TicketsRoute() {
  const access = await requireSurface('tickets')
  const v = await viewerFor(access)
  const data = await loadTicketsPage(access, v?.zone ?? 'America/New_York')
  return <TicketsLive data={data} />
}
