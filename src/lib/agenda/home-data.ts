/**
 * Home's two agendas, read on the server once: the Agenda's own items from
 * today to a month ahead (loadAgendaItems, so the same people and events the
 * viewer sees on /agenda), in the viewer's zone, with the Directory's photos.
 * The banner's My agenda takes the viewer's own things and holidays
 * (my-agenda.ts); the Team Agenda card takes the rest (home.ts).
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { loadDirectory } from '@/lib/timeclock/clocky-context'
import { localDate, localMinutes } from '@/lib/timeclock/format'
import { addDays } from '@/lib/timeclock/periods'
import { loadAgendaItems, type AgendaViewer } from './data'
import { countryOf } from './holidays'
import { homeAgenda, type HomeAgenda } from './home'
import { myAgenda, type MyAgenda } from './my-agenda'

export interface HomeAgendas { team: HomeAgenda; mine: MyAgenda }

/** The country the viewer lives in, from their address (as the Agenda decides national holidays). */
async function countryOfPerson(personId: string): Promise<string | null> {
  const { data, error } = await createAdminClient().from('people').select('address').eq('id', personId).maybeSingle()
  if (error) throw new Error(error.message)
  return countryOf((data?.address ?? null) as { country?: string } | null)
}

/** 'unavailable' when a read fails (each card says so, never empty). */
export async function loadHomeAgendas(v: AgendaViewer, now = new Date()): Promise<HomeAgendas | 'unavailable'> {
  try {
    const today = localDate(now, v.zone)
    const [items, dir, country] = await Promise.all([loadAgendaItems(v, today, addDays(today, 31)), loadDirectory(), countryOfPerson(v.id)])
    return {
      team: homeAgenda(items, today, localMinutes(now, v.zone) / 60, id => dir.people.get(id)?.avatarUrl ?? null, v.id),
      mine: myAgenda(items, today, v.id, country),
    }
  } catch (e) {
    console.error('[home] agenda:', (e as Error).message)
    return 'unavailable'
  }
}
