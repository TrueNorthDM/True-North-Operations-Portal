'use server'

/**
 * Tickets (owner, 3 December 2026): add, change and remove a ticket. Everyone
 * reads them; these writes are for Super Admins and whoever holds "Add and
 * change tickets" (tk-edit), really signed in, never during a View Stage
 * preview. Each change writes a line in the ticket's log. The rules are
 * lib/tickets/rules.ts.
 */

import { revalidatePath } from 'next/cache'
import { writerAccess, type Access } from '@/lib/access/resolve'
import { getViewAs } from '@/lib/auth/view-as-server'
import { db, loadDirectory } from '@/lib/timeclock/clocky-context'
import type { Fail, Result } from '@/lib/timeclock/clocky-types'
import { localDate } from '@/lib/timeclock/format'
import { changesOf, checkTicket, settled, stateOf, ticketCode, type TicketFields, type TicketInput } from '@/lib/tickets/rules'
import { EDIT_KEY, fieldsOf, loadTeam, TICKET_COLS, type TicketRow } from '@/lib/tickets/data'

const NOT_SAVED = 'Not saved. Try again in a moment.'
const ZONE = 'America/New_York'
const fail = (error: string): Fail => ({ ok: false, error })
const isFail = (x: unknown): x is Fail => !!x && typeof x === 'object' && (x as Fail).ok === false
function notSaved(e: unknown): Fail {
  console.error('[tickets]', e instanceof Error ? e.message : (e as { message?: string })?.message ?? e)
  return fail(NOT_SAVED)
}
const refresh = () => revalidatePath('/tickets')

/** Someone who may change tickets, really signed in, and linked to the Directory. */
async function editor(): Promise<(Access & { personId: string }) | Fail> {
  if (await getViewAs()) return fail('View Stage is only a preview. Close it to save.')
  const access = await writerAccess()
  if (!access) return fail('Sign in again to save.')
  if (!access.can('tickets') || !access.can(EDIT_KEY)) return fail('Only Super Admins and the people given "Add and change tickets" change tickets.')
  if (!access.personId) return fail('Your login is not linked to anyone in the Directory.')
  return access as Access & { personId: string }
}

/**
 * The fields checked, with "Reported by" one of the people in the Directory
 * and the assignee one of the ticket team (or who it already was, if they
 * have since left the team).
 */
async function read(input: TicketInput, wasAssigned: string | null = null): Promise<TicketFields | Fail> {
  const f = checkTicket(input, localDate(new Date(), ZONE))
  if ('error' in f) return fail(f.error)
  if (f.reportedBy && !(await loadDirectory()).people.get(f.reportedBy)) return fail('Pick who reported it from the list, or leave it empty.')
  if (f.assignedTo && f.assignedTo !== wasAssigned && !(await loadTeam()).includes(f.assignedTo)) return fail('Assign it to someone on the ticket team, or leave it empty.')
  return f
}

const columns = (f: TicketFields) => ({
  title: f.title, description: f.description, type: f.type, area: f.area, reported_by: f.reportedBy, assigned_to: f.assignedTo, opened_on: f.openedOn,
  state: f.state, done_on: f.doneOn, minutes: f.minutes, commit_ref: f.commit, notes: f.notes,
})

async function logLine(ticketId: number, by: string, what: string) {
  const { error } = await db().from('ticket_log').insert({ ticket_id: ticketId, by_person: by, what })
  // The ticket is saved; a missing log line is said in the server log, not to the person.
  if (error) console.error('[tickets] log:', error.message)
}

/** "New ticket": numbered TN-NNN by the database. */
export async function addTicket(input: TicketInput): Promise<Result<{ toast: string }>> {
  const a = await editor()
  if (isFail(a)) return a
  try {
    const f = await read(input)
    if (isFail(f)) return f
    const { data, error } = await db().from('tickets').insert({ ...columns(f), created_by: a.personId, updated_by: a.personId }).select('id, number').single()
    if (error || !data) return notSaved(error ?? 'no row')
    await logLine(data.id, a.personId, settled(f.state) ? `Opened, ${stateOf(f.state).label}` : 'Opened')
    refresh()
    return { ok: true, toast: `${ticketCode(data.number)} added.` }
  } catch (e) {
    return notSaved(e)
  }
}

/** Change a ticket: any field, the state with its done day and time. Nothing changed: nothing written. */
export async function saveTicket(input: TicketInput & { id: number }): Promise<Result<{ toast: string }>> {
  const a = await editor()
  if (isFail(a)) return a
  try {
    const c = db()
    const { data: row, error: rErr } = await c.from('tickets').select(TICKET_COLS).eq('id', Number(input.id)).maybeSingle()
    if (rErr) return notSaved(rErr)
    if (!row) return fail('That ticket is no longer there. Reload the page.')
    const was = row as TicketRow
    const f = await read(input, was.assigned_to)
    if (isFail(f)) return f
    const dir = await loadDirectory()
    const lines = changesOf(fieldsOf(was), f, id => (id ? dir.people.get(id)?.name ?? 'someone' : ''))
    const code = ticketCode(was.number)
    if (!lines.length) return { ok: true, toast: `${code}: nothing changed.` }
    const { error } = await c.from('tickets').update({ ...columns(f), updated_by: a.personId, updated_at: new Date().toISOString() }).eq('id', was.id)
    if (error) return notSaved(error)
    for (const l of lines) await logLine(was.id, a.personId, l)
    refresh()
    return { ok: true, toast: f.state === was.state ? `${code} saved.` : `${code}: ${stateOf(f.state).label}.` }
  } catch (e) {
    return notSaved(e)
  }
}

/** Remove a ticket still open or in progress, with its log. A settled one stays as history. */
export async function removeTicket(input: { id: number }): Promise<Result<{ toast: string }>> {
  const a = await editor()
  if (isFail(a)) return a
  try {
    const c = db()
    const { data: row, error: rErr } = await c.from('tickets').select('id, number, state').eq('id', Number(input.id)).maybeSingle()
    if (rErr) return notSaved(rErr)
    if (!row) return fail('That ticket is no longer there. Reload the page.')
    if (settled(row.state)) return fail('A ticket that is done or closed stays as history.')
    const { error } = await c.from('tickets').delete().eq('id', row.id).in('state', ['open', 'progress'])
    if (error) return notSaved(error)
    refresh()
    return { ok: true, toast: `${ticketCode(row.number)} removed.` }
  } catch (e) {
    return notSaved(e)
  }
}

/**
 * The ticket team: who a ticket can be assigned to (owner, 3 December 2026).
 * Super Admins choose it; active people in the Directory only. Tickets already
 * assigned to someone taken off the team keep their assignee.
 */
export async function saveTicketTeam(input: { team: string[] }): Promise<Result<{ toast: string }>> {
  if (await getViewAs()) return fail('View Stage is only a preview. Close it to save.')
  const a = await writerAccess()
  if (!a) return fail('Sign in again to save.')
  if (!a.isSuperAdmin) return fail('Only Super Admins choose the ticket team.')
  try {
    const dir = await loadDirectory()
    const ids = [...new Set((input?.team ?? []).map(String))]
    if (!ids.every(id => dir.people.get(id))) return fail('Pick people from the Directory.')
    const { error } = await db().from('ticket_settings').update({ team: ids, updated_by: a.personId, updated_at: new Date().toISOString() }).eq('singleton_id', 1)
    if (error) return notSaved(error)
    refresh()
    return { ok: true, toast: 'Ticket team saved.' }
  } catch (e) {
    return notSaved(e)
  }
}
