/**
 * Tickets (owner, 3 December 2026): every fix and change to the portal, with
 * the day it came up, the day it was done and about how long it took. A
 * simpler version of Clinica Sentido's Operations module (no triage, no
 * sprints, nobody sends one from their profile).
 *
 * The rules here are pure: labels, the TN-NNN code, the time it took, what a
 * ticket needs before it is saved, and the page's counters. The data is
 * data.ts; the writes are app/(app)/tickets/actions.ts.
 */

export type TicketType = 'bug' | 'change' | 'feature'
export type TicketState = 'open' | 'progress' | 'done' | 'wont'
export type PillColor = 'green' | 'amber' | 'red' | 'blue' | 'gray'

export const TYPES: readonly { key: TicketType; label: string; tone: PillColor }[] = [
  { key: 'bug', label: 'Bug', tone: 'red' },
  { key: 'change', label: 'Change', tone: 'blue' },
  { key: 'feature', label: 'New feature', tone: 'green' },
]
export const STATES: readonly { key: TicketState; label: string; tone: PillColor }[] = [
  { key: 'open', label: 'Open', tone: 'gray' },
  { key: 'progress', label: 'In progress', tone: 'amber' },
  { key: 'done', label: 'Done', tone: 'green' },
  { key: 'wont', label: "Won't do", tone: 'gray' },
]

/** The parts of the portal a ticket can be about, as the rail names them. */
export const AREAS = [
  'Whole portal', 'Home', 'Agenda', 'My Work', 'North Time', 'Requests', 'People', 'Human Resources',
  'Tools', 'Chat', 'Emails', 'System manual', 'Tickets', 'Notifications', 'Admin', 'Sign-in',
] as const

export const typeOf = (k: string) => TYPES.find(t => t.key === k) ?? TYPES[1]
export const stateOf = (k: string) => STATES.find(s => s.key === k) ?? STATES[0]
/** Done and Won't do are settled: they carry the day it happened and sit on the Done tab. */
export const settled = (s: string): boolean => s === 'done' || s === 'wont'

/** TN-001, TN-028, TN-1000. */
export const ticketCode = (n: number): string => `TN-${n >= 1000 ? n : String(n).padStart(3, '0')}`

/** 90 -> "1h 30m"; 25 -> "0h 25m"; null -> "". */
export function durationLabel(minutes: number | null | undefined): string {
  if (minutes == null) return ''
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
}

/**
 * The hours and minutes typed in the two boxes, as minutes. Both empty: null
 * (not recorded). Anything that is not a whole number, or minutes past 59, is
 * refused with undefined.
 */
export function minutesOf(hours: string, mins: string): number | null | undefined {
  const h = hours.trim(), m = mins.trim()
  if (!h && !m) return null
  if ((h && !/^\d{1,4}$/.test(h)) || (m && !/^\d{1,2}$/.test(m))) return undefined
  const mm = m ? Number(m) : 0
  if (mm > 59) return undefined
  const total = (h ? Number(h) : 0) * 60 + mm
  return total < 100000 ? total : undefined
}

export interface TicketInput {
  title: string
  description: string
  type: string
  area: string
  reportedBy: string
  /** Who resolves it: one of the ticket team (the server checks), or '' for nobody yet. */
  assignedTo: string
  openedOn: string
  state: string
  doneOn: string
  hours: string
  minutes: string
  commit: string
  notes: string
}

export interface TicketFields {
  title: string
  description: string | null
  type: TicketType
  area: string
  reportedBy: string | null
  assignedTo: string | null
  openedOn: string
  state: TicketState
  doneOn: string | null
  minutes: number | null
  commit: string | null
  notes: string | null
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
const text = (s: unknown, max: number): string => String(s ?? '').replace(/\r\n/g, '\n').trim().slice(0, max)

/**
 * What a ticket needs before it is saved, the same in the window and on the
 * server: a title, a type, an area, the day it came up (not after today), and,
 * once settled, the day it was settled (not before it came up, not after
 * today). A ticket left open forgets any done day and time typed before.
 */
export function checkTicket(input: TicketInput, today: string): TicketFields | { error: string } {
  const title = text(input.title, 200)
  if (!title) return { error: 'Give the ticket a title.' }
  if (!TYPES.some(t => t.key === input.type)) return { error: 'Pick the type.' }
  if (!(AREAS as readonly string[]).includes(input.area)) return { error: 'Pick the area of the portal.' }
  const openedOn = String(input.openedOn ?? '')
  if (!DAY.test(openedOn)) return { error: 'Pick the day it came up.' }
  if (openedOn > today) return { error: 'The day it came up cannot be after today.' }
  const state = (STATES.some(s => s.key === input.state) ? input.state : 'open') as TicketState
  let doneOn: string | null = null
  let minutes: number | null = null
  if (settled(state)) {
    doneOn = String(input.doneOn ?? '')
    if (!DAY.test(doneOn)) return { error: state === 'done' ? 'Pick the day it was done.' : 'Pick the day it was closed.' }
    if (doneOn < openedOn) return { error: 'It cannot be done before the day it came up.' }
    if (doneOn > today) return { error: 'The day it was done cannot be after today.' }
    const m = minutesOf(String(input.hours ?? ''), String(input.minutes ?? ''))
    if (m === undefined) return { error: 'Write the time it took as hours and minutes, like 1 and 30.' }
    minutes = m
  }
  return {
    title,
    description: text(input.description, 5000) || null,
    type: input.type as TicketType,
    area: input.area,
    reportedBy: String(input.reportedBy ?? '') || null,
    assignedTo: String(input.assignedTo ?? '') || null,
    openedOn,
    state,
    doneOn,
    minutes,
    commit: settled(state) ? text(input.commit, 60) || null : null,
    notes: text(input.notes, 5000) || null,
  }
}

/** What changed, for the ticket's log: "State: Open to Done", "Title". Empty when nothing did. */
export function changesOf(before: TicketFields, after: TicketFields, nameOf: (id: string | null) => string): string[] {
  const out: string[] = []
  if (before.state !== after.state) out.push(`${stateOf(before.state).label} to ${stateOf(after.state).label}`)
  const same = (a: unknown, b: unknown) => (a ?? null) === (b ?? null)
  const fields: [keyof TicketFields, string][] = [
    ['title', 'title'], ['description', 'what happened'], ['type', 'type'], ['area', 'area'], ['openedOn', 'opened on'],
    ['doneOn', 'done on'], ['minutes', 'time it took'], ['commit', 'commit'], ['notes', 'notes'],
  ]
  // The done day and the time change with the state; the state line says enough.
  const quiet = before.state !== after.state ? new Set<keyof TicketFields>(['doneOn', 'minutes', 'commit']) : new Set<keyof TicketFields>()
  const words = fields.filter(([k]) => !quiet.has(k) && !same(before[k], after[k])).map(([, w]) => w)
  if (!same(before.reportedBy, after.reportedBy)) words.push(after.reportedBy ? `reported by ${nameOf(after.reportedBy)}` : 'reported by')
  if (!same(before.assignedTo, after.assignedTo)) words.push(after.assignedTo ? `assigned to ${nameOf(after.assignedTo)}` : 'assigned to nobody')
  if (words.length) out.push(`Changed ${words.join(', ')}`)
  return out
}

/** The counters at the top of the page, for the month holding today. */
export interface TicketCounts {
  open: number
  progress: number
  /** The day the oldest open ticket came up, or null. */
  oldestOpen: string | null
  doneThisMonth: number
  /** "2 bugs, 1 change" of the month's done ones. */
  doneMix: string
  minutesThisMonth: number
}

export function countTickets(rows: readonly { type: string; state: string; openedOn: string; doneOn: string | null; minutes: number | null }[], today: string): TicketCounts {
  const month = today.slice(0, 7)
  const open = rows.filter(r => r.state === 'open')
  const done = rows.filter(r => r.state === 'done' && r.doneOn?.slice(0, 7) === month)
  const mix = TYPES.map(t => {
    const n = done.filter(r => r.type === t.key).length
    if (!n) return ''
    const word = t.key === 'bug' ? 'bug' : t.key === 'change' ? 'change' : 'new feature'
    return `${n} ${word}${n === 1 ? '' : 's'}`
  }).filter(Boolean)
  return {
    open: open.length,
    progress: rows.filter(r => r.state === 'progress').length,
    oldestOpen: open.map(r => r.openedOn).sort()[0] ?? null,
    doneThisMonth: done.length,
    doneMix: mix.join(', '),
    minutesThisMonth: rows.filter(r => settled(r.state) && r.doneOn?.slice(0, 7) === month).reduce((n, r) => n + (r.minutes ?? 0), 0),
  }
}

/** Days between two ISO days (b after a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000)
}

/** How long an open ticket has waited: "Today", "1 day", "18 days". */
export function waitingLabel(openedOn: string, today: string): string {
  const d = Math.max(0, daysBetween(openedOn, today))
  return d === 0 ? 'Today' : `${d} day${d === 1 ? '' : 's'}`
}

/**
 * Time by person (owner, 3 December 2026: who resolves what, and how much time
 * each one spends): the settled tickets' minutes and count per assignee, most
 * time first; tickets with no one assigned under null. Pure.
 */
export function timeByPerson(rows: readonly { assignedTo: string | null; state: string; minutes: number | null }[]): { personId: string | null; minutes: number; tickets: number }[] {
  const by = new Map<string | null, { minutes: number; tickets: number }>()
  for (const r of rows) {
    if (!settled(r.state)) continue
    const t = by.get(r.assignedTo) ?? { minutes: 0, tickets: 0 }
    t.minutes += r.minutes ?? 0
    t.tickets += 1
    by.set(r.assignedTo, t)
  }
  return [...by.entries()].map(([personId, t]) => ({ personId, ...t })).sort((a, b) => b.minutes - a.minutes || b.tickets - a.tickets)
}
