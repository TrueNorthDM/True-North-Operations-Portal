/**
 * Opening the team calendar's own list (owner, 17 December 2026): office@'s
 * separate calendar ("True North Team Calendar", made in Google Calendar by
 * hand) becomes where time off, Schedule changes, Reminders for everyone and
 * Block time go (lib/agenda/google-events.ts calendarFor). What is already on
 * office@'s primary calendar moves there, keeping its Google id: the Agenda's
 * events through sendToGoogle (which also brings Google up to date), time off
 * with Google's move. Safe to run again: what is already there is left alone.
 * Server only; run by /api/cron/agenda-team-list.
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { accessTokenFor } from './google-app'
import { eventsUrl, onTeamList, sendToGoogle } from './google-events'

export interface TeamListReport { calendar: string; events: { moved: number; failed: number[] }; timeOff: { moved: number; notThere: number; failed: number[] } }

/** A calendar id as Google gives it in the calendar's settings (Integrate calendar). */
export const isCalendarId = (s: string) => /^[a-z0-9._%+-]+@group\.calendar\.google\.com$/i.test(s)

export async function openTeamList(calendar: string): Promise<TeamListReport> {
  if (!isCalendarId(calendar)) throw new Error('That is not a Google calendar id (…@group.calendar.google.com).')
  const c = createAdminClient()
  const { data: team } = await c.from('agenda_accounts').select('id').eq('team_calendar', true).eq('source', 'google').eq('status', 'connected').maybeSingle()
  if (!team) throw new Error('The team calendar (office@) is not connected.')
  const token = await accessTokenFor(team.id as number)
  if (!token) throw new Error('The team calendar (office@) needs to be connected again.')
  // office@ must be able to write on it: a calendar it made, or one shared with it to make changes.
  const probe = await fetch(`${eventsUrl(calendar)}?maxResults=1`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) })
  if (!probe.ok) throw new Error(`office@ cannot open that calendar (Google answered ${probe.status}).`)

  const { error: setErr } = await c.from('agenda_accounts').update({ side_calendar_id: calendar }).eq('id', team.id)
  if (setErr) throw new Error(setErr.message)
  const report: TeamListReport = { calendar, events: { moved: 0, failed: [] }, timeOff: { moved: 0, notThere: 0, failed: [] } }

  // The Agenda's events: one occurrence of a series moves with its series.
  const { data: evs } = await c.from('agenda_events').select('id, type, audience, google_calendar_id')
    .eq('sent_from_account_id', team.id).not('google_event_id', 'is', null).is('series_id', null)
  for (const e of (evs ?? []) as { id: number; type: string | null; audience: string | null; google_calendar_id: string | null }[]) {
    if (!onTeamList(e) || e.google_calendar_id === calendar) continue
    if (await sendToGoogle(e.id)) {
      await c.from('agenda_events').update({ google_calendar_id: calendar }).eq('series_id', e.id)
      report.events.moved++
    } else report.events.failed.push(e.id)
  }

  // Time off: every approved one on the calendar, past ones too, so the list is whole.
  const { data: offs } = await c.from('tc_absence_requests').select('id, calendar_event_id').not('calendar_event_id', 'is', null)
  for (const r of (offs ?? []) as { id: number; calendar_event_id: string }[]) {
    const res = await fetch(`${eventsUrl(null)}/${encodeURIComponent(r.calendar_event_id)}/move?destination=${encodeURIComponent(calendar)}&sendUpdates=none`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000),
    })
    if (res.ok) report.timeOff.moved++
    // Not on the primary calendar: already moved, or deleted in Google.
    else if (res.status === 404 || res.status === 410) report.timeOff.notThere++
    else report.timeOff.failed.push(r.id)
  }
  return report
}
