'use client'

/** Tickets on the live page: the screen over app/(app)/tickets/actions.ts. */

import { addTicket, removeTicket, saveTicket, saveTicketTeam } from '@/app/(app)/tickets/actions'
import type { TicketsPage } from '@/lib/tickets/data'
import { TicketsView } from './TicketsView'

export function TicketsLive({ data }: { data: TicketsPage }) {
  return <TicketsView data={data} api={{ addTicket, saveTicket, removeTicket, saveTicketTeam }} />
}
