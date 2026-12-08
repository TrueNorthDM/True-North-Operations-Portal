/**
 * What an approved time off does by itself, and what its cancellation undoes,
 * in one place: the approval on Approvals and a time off recorded without one
 * (owner, 8 December 2026: the Deputy Director's own time off needs nobody's approval)
 * write exactly the same.
 *
 *   write    one time entry per counted day (weekends and company holidays
 *            left out), and the team calendar through the outbox
 *   take off the time entries again, and the calendar event if it went out
 */

import { enqueue } from '@/lib/integrations/outbox'
import { loadRouteSettings } from './pay-terms'
import { roundSeconds } from './rounding'
import { holidaysBetween, offDays } from './time-off'
import type { db } from './clocky-context'

type Client = ReturnType<typeof db>
export interface OffRow { id: number; person_id: string; jobcode_id: number; start_date: string; end_date: string; hours_per_day: number }

/** The counted days of a time off: weekdays that are not company holidays. */
export const offDaysOf = (r: Pick<OffRow, 'start_date' | 'end_date'>) => offDays(r.start_date, r.end_date, holidaysBetween(r.start_date, r.end_date)).days

/** The time entries and the team calendar for an approved time off. Returns the error, or null. */
export async function writeTimeOff(c: Client, r: OffRow, o: { by: string; at: string; kind: string; who: string }): Promise<unknown> {
  const days = offDaysOf(r)
  if (!days.length) return null
  const seconds = roundSeconds(Number(r.hours_per_day) * 3600)
  const { error } = await c.from('tc_entries').insert(days.map(day => ({
    person_id: r.person_id, jobcode_id: r.jobcode_id, started_at: null, ended_at: null, duration_seconds: seconds,
    entry_date: day, kind: 'absence', state: 'open', notes: `Time off request #${r.id}`, fields: {}, source: 'portal',
    created_by: o.by, updated_at: o.at,
  })))
  if (error) return error
  // What happens by itself after the approval (7D): the team calendar, through the outbox. Payroll is Finance's, from a report (owner, 11 November 2026).
  const payload = { person_id: r.person_id, kind: o.kind, start: r.start_date, end: r.end_date, days, hours_per_day: Number(r.hours_per_day), who: o.who }
  const cal = await enqueue({ kind: 'gcal_upsert', refTable: 'tc_absence_requests', refId: r.id, payload, key: `gcal_upsert:${r.id}` })
  await c.from('tc_absence_requests').update({ entries_written_at: o.at, calendar_state: cal === 'queued' ? 'queued' : 'waiting_connection' }).eq('id', r.id)
  return null
}

/** A cancelled time off comes off the time entries, and off the team calendar if it is on it. */
export async function takeOffTimeOff(c: Client, r: Pick<OffRow, 'id' | 'person_id' | 'start_date' | 'end_date'> & { calendar_event_id: string | null }, kind: string): Promise<void> {
  await c.from('tc_entries').delete().eq('person_id', r.person_id).eq('kind', 'absence').eq('source', 'portal').eq('notes', `Time off request #${r.id}`)
  const payload = { person_id: r.person_id, kind, start: r.start_date, end: r.end_date, event_id: r.calendar_event_id }
  // Only what went out comes back off: the calendar, if it is on it.
  if (r.calendar_event_id) await enqueue({ kind: 'gcal_delete', refTable: 'tc_absence_requests', refId: r.id, payload, key: `gcal_delete:${r.id}` })
  else await c.from('integration_jobs').delete().eq('ref_table', 'tc_absence_requests').eq('ref_id', r.id).eq('kind', 'gcal_upsert').in('state', ['waiting_connection', 'queued', 'failed'])
}

/**
 * Who records their own time off without anyone's approval (owner, 8 December
 * 2026): the Deputy Director, the same person whose timesheets are recorded
 * without approval (Company settings, Invoices, Who approves what). Nobody else.
 */
export async function recordsOwnTimeOff(personId: string): Promise<boolean> {
  const { deputyDirector } = await loadRouteSettings()
  return !!deputyDirector && deputyDirector === personId
}
