/**
 * Tickets (owner, 3 December 2026) as the Tickets page shows them: every
 * ticket with its log, the counters, and whether this viewer may change them
 * (Super Admins always; others with "Add and change tickets", tk-edit).
 *
 * Everyone signed in reads every ticket, so the page guard is the only check
 * on reading; the reads go through the privileged client after it. Not a
 * "use server" file.
 */

import type { Access } from '@/lib/access/resolve'
import { createAdminClient } from '@/lib/supabase/admin'
import { allRows, loadDirectory, isStaff } from '@/lib/timeclock/clocky-context'
import { dateLabel, localDate } from '@/lib/timeclock/format'
import { countTickets, durationLabel, ticketCode, waitingLabel, type TicketCounts, type TicketFields, type TicketState, type TicketType } from './rules'

export const EDIT_KEY = 'tk-edit'
export const TICKET_COLS = 'id, number, title, description, type, area, reported_by, assigned_to, opened_on, state, done_on, minutes, commit_ref, notes'

export type TicketRow = {
  id: number; number: number; title: string; description: string | null; type: string; area: string; reported_by: string | null
  assigned_to: string | null
  opened_on: string; state: string; done_on: string | null; minutes: number | null; commit_ref: string | null; notes: string | null
}

/** A row as its fields (rules.ts), for checking a change against it. */
export const fieldsOf = (r: TicketRow): TicketFields => ({
  title: r.title, description: r.description, type: r.type as TicketType, area: r.area, reportedBy: r.reported_by, assignedTo: r.assigned_to,
  openedOn: r.opened_on, state: r.state as TicketState, doneOn: r.done_on, minutes: r.minutes, commit: r.commit_ref, notes: r.notes,
})

export interface TicketView extends TicketFields {
  id: number
  code: string
  reporter: string | null
  /** Who resolves it, by name, or null. */
  assignee: string | null
  openedLabel: string
  doneLabel: string | null
  took: string
  waiting: string
  log: { when: string; who: string; what: string }[]
}

export interface TicketsPage {
  today: string
  rows: TicketView[]
  counts: TicketCounts
  canEdit: boolean
  /** The next code a new ticket gets (a hint: the database gives the real one). */
  nextCode: string
  /** People for "Reported by": everyone who works here now. */
  people: { value: string; label: string }[]
  /** The ticket team, who a ticket can be assigned to (ticket_settings). */
  team: { value: string; label: string }[]
  /** The viewer, to assign a new ticket to themselves when they are on the team. */
  me: string | null
  /** Super Admins choose the ticket team. */
  canTeam: boolean
}

/** The ticket team's ids, in the order they were added. */
export async function loadTeam(): Promise<string[]> {
  const { data, error } = await createAdminClient().from('ticket_settings').select('team').eq('singleton_id', 1).maybeSingle()
  if (error) throw new Error(`The ticket team could not be read: ${error.message}`)
  return ((data?.team ?? []) as string[]).map(String)
}

const short = (iso: string) => dateLabel(iso).replace(/, \d{4}$/, '')

export async function loadTicketsPage(access: Access, zone: string): Promise<TicketsPage> {
  const today = localDate(new Date(), zone)
  const c = createAdminClient()
  const [rows, log, dir, team] = await Promise.all([
    allRows<TicketRow>((a, b) => c.from('tickets').select(TICKET_COLS).order('number', { ascending: false }).range(a, b), 'The tickets could not be read'),
    allRows<{ ticket_id: number; at: string; by_person: string | null; what: string }>(
      (a, b) => c.from('ticket_log').select('ticket_id, at, by_person, what').order('at').range(a, b), 'The ticket log could not be read'),
    loadDirectory(),
    loadTeam(),
  ])
  const name = (id: string | null) => (id ? dir.people.get(id)?.name ?? null : null)
  const logOf = new Map<number, TicketView['log']>()
  for (const l of log) {
    const list = logOf.get(l.ticket_id) ?? []
    list.push({ when: short(localDate(l.at, zone)), who: name(l.by_person) ?? 'Someone', what: l.what })
    logOf.set(l.ticket_id, list)
  }
  const views: TicketView[] = rows.map(r => ({
    ...fieldsOf(r),
    id: r.id,
    code: ticketCode(r.number),
    reporter: name(r.reported_by),
    assignee: name(r.assigned_to),
    openedLabel: dateLabel(r.opened_on),
    doneLabel: r.done_on ? dateLabel(r.done_on) : null,
    took: durationLabel(r.minutes),
    waiting: waitingLabel(r.opened_on, today),
    log: logOf.get(r.id) ?? [],
  }))
  const top = rows.reduce((n, r) => Math.max(n, r.number), 0)
  return {
    today,
    rows: views,
    counts: countTickets(views, today),
    canEdit: access.can(EDIT_KEY),
    nextCode: ticketCode(top + 1),
    people: [...dir.people.values()].filter(isStaff).map(p => ({ value: p.id, label: p.name })).sort((a, b) => a.label.localeCompare(b.label)),
    team: team.filter(id => dir.people.has(id)).map(id => ({ value: id, label: dir.people.get(id)!.name })),
    me: access.personId,
    canTeam: access.isSuperAdmin,
  }
}
