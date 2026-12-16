/**
 * My agenda, in Home's blue band (owner, 15 December 2026; it took the place
 * of the clock card, which stays in the top bar). Only the viewer's own things,
 * from the Agenda's own items (loadAgendaItems), so Home and /agenda agree:
 *
 *   - the events they organise or are a guest of (AgendaItem.mine)
 *   - their own schedule changes and their own time off (working days only)
 *   - the holidays: the company (US) ones and, for someone who lives
 *     elsewhere, their own country's. A day that is a holiday in both is one
 *     row with both flags ("Company holiday (US) · Holiday in Brazil"); one in
 *     a single country says where it is not ("Holiday in Brazil, not in the
 *     US", "Company holiday (US), not in Brazil"). Someone in the US (or with
 *     no country on their address) sees the US ones only.
 *
 *   Today   all-day rows first (holidays, time off, schedule changes, events),
 *           then the timed ones in time order, past ones kept (the band fades
 *           them, myAgendaNow)
 *   Next    the first MY_NEXT things after today
 *
 * Pure: the band, its loader (home-data.ts), the tests and the manual's
 * pictures all build it from a list of items.
 */

import { untilLabel } from './home'
import { KIND, WD, countryName, dow, flagOf, hourLabel, isMine, look, spanLabel, type AgendaItem, type AgendaKind } from './model'

export interface MyRow {
  /** The Agenda item it opens (a holiday in both countries opens the US one). */
  id: string
  /** Its first day shown: today for Today, its own first day for Next. */
  day: string
  k: AgendaKind
  /** Above the figure: AM / PM for a timed row today, the weekday for Next ("Wed"), empty for all day. */
  top: string
  /** "3:15", "16", or "All day". */
  big: string
  /** Start and end, hours in the viewer's zone; null all day. */
  s: number | null
  e: number | null
  title: string
  sub: string
  /** The kind's icon; empty for a holiday, which shows its flags. */
  d: string
  /** A holiday's flags, the US first. */
  flags: string[]
}
export interface MyAgenda { today: MyRow[]; next: MyRow[] }

// Two (owner, 16 December 2026: the compact My agenda, option A).
export const MY_NEXT = 2

const isWeekend = (iso: string) => dow(iso) % 6 === 0
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** "45 min", "1 hour", "1 hour 30 min", "2 hours". */
export function shortDuration(hours: number): string {
  const m = Math.round(hours * 60)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60), r = m % 60
  return `${h} hour${h === 1 ? '' : 's'}${r ? ` ${r} min` : ''}`
}

/** One row a holiday day, the US and the viewer's own country merged. */
function holidayRows(items: readonly AgendaItem[], home: string | null): { day: string; us?: AgendaItem; own?: AgendaItem }[] {
  const byDay = new Map<string, { day: string; us?: AgendaItem; own?: AgendaItem }>()
  for (const x of items) {
    if (x.k !== 'hol') continue
    const us = !x.country || x.country === 'US'
    if (!us && x.country !== home) continue
    const r = byDay.get(x.a) ?? byDay.set(x.a, { day: x.a }).get(x.a)!
    if (us) r.us ??= x
    else r.own ??= x
  }
  return [...byDay.values()]
}

function holidaySub(us: boolean, own: boolean, home: string | null): string {
  if (!home) return 'Company holiday'
  const name = countryName(home)
  if (us && own) return `Company holiday (US) · Holiday in ${name}`
  if (us) return `Company holiday (US), not in ${name}`
  return `Holiday in ${name}, not in the US`
}

/** What the row says, today or later. */
function rowOf(x: AgendaItem, onToday: boolean, today: string): Omit<MyRow, 'top' | 'big' | 'day' | 's' | 'e' | 'flags'> {
  const base = { id: x.id, k: x.k, d: look(x).d }
  const timed = x.s != null
  if (x.k === 'pto') {
    const sub = onToday ? untilLabel(x.b, today) : spanLabel(x.a, x.b)
    return { ...base, d: KIND.pto.d, title: 'You are out', sub: `${x.type || 'Time off'}, ${sub}` }
  }
  if (x.k === 'chg') {
    const name = x.who?.name
    const title = (name && x.title?.startsWith(`${name}: `) ? x.title.slice(name.length + 2) : x.title) ?? ''
    const sub = timed
      ? (onToday ? 'Schedule change' : `${hourLabel(x.s!)}, schedule change`)
      : onToday ? (x.b > today ? `${cap(untilLabel(x.b, today))}, schedule change` : 'Schedule change')
        : x.a === x.b ? 'Schedule change' : `${spanLabel(x.a, x.b)}, schedule change`
    return { ...base, d: base.d || KIND.chg.d, title, sub }
  }
  // An event: how long and where today, when and how long later.
  const where = x.place?.split(' · ')[0] || x.teams || ''
  const dur = timed ? shortDuration((x.e ?? x.s! + 1) - x.s!) : ''
  const sub = onToday
    ? (timed ? [dur, where].filter(Boolean).join(', ') : where || 'All day')
    : timed ? `${hourLabel(x.s!)}, ${dur}` : x.a === x.b ? 'All day' : `${spanLabel(x.a, x.b)}, all day`
  return { ...base, d: base.d || KIND.event.d, title: x.title ?? '', sub }
}

// All day before timed; among all-day rows, holidays, then time off, schedule changes, events.
const ORDER: Partial<Record<AgendaKind, number>> = { hol: 0, pto: 1, chg: 2, event: 3 }
const byDayThenTime = (p: MyRow, q: MyRow) => p.day.localeCompare(q.day) || ((p.s ?? -1) - (q.s ?? -1)) || ((ORDER[p.k] ?? 9) - (ORDER[q.k] ?? 9))

/**
 * @param meId      the viewer
 * @param myCountry the country they live in (ISO code), from their address; null when unknown
 */
export function myAgenda(items: readonly AgendaItem[], today: string, meId: string, myCountry: string | null): MyAgenda {
  const home = myCountry && myCountry !== 'US' ? myCountry : null
  const own = items.filter(x => isMine(x, meId))
  const todays: MyRow[] = []
  const later: MyRow[] = []

  for (const x of own) {
    if (x.a <= today && x.b >= today && !(x.k === 'pto' && isWeekend(today))) {
      const timed = x.s != null
      const [clock, ap] = timed ? hourLabel(x.s!).split(' ') : ['All day', '']
      todays.push({ ...rowOf(x, true, today), day: today, top: ap, big: clock, s: timed ? x.s! : null, e: timed ? (x.e ?? x.s! + 1) : null, flags: [] })
    } else if (x.a > today) {
      later.push({ ...rowOf(x, false, today), day: x.a, top: WD[dow(x.a)], big: String(Number(x.a.slice(8))), s: x.s ?? null, e: x.s != null ? (x.e ?? x.s + 1) : null, flags: [] })
    }
  }

  for (const h of holidayRows(items, home)) {
    if (h.day < today) continue
    const first = (h.us ?? h.own)!
    // The same name in both countries once ("New Year's Day", whatever the apostrophe), two names joined.
    const same = (a?: string | null, b?: string | null) => (a ?? '').replace(/[\u2018\u2019]/g, "'").trim().toLowerCase() === (b ?? '').replace(/[\u2018\u2019]/g, "'").trim().toLowerCase()
    const title = h.us && h.own && !same(h.us.title, h.own.title) ? `${h.us.title} / ${h.own.title}` : first.title ?? ''
    const flags = [...(h.us ? [flagOf('US')] : []), ...(h.own && home ? [flagOf(home)] : [])]
    const row: MyRow = {
      id: first.id, day: h.day, k: 'hol', s: null, e: null, d: '', flags, title, sub: holidaySub(!!h.us, !!h.own, home),
      top: h.day === today ? '' : WD[dow(h.day)], big: h.day === today ? 'All day' : String(Number(h.day.slice(8))),
    }
    ;(h.day === today ? todays : later).push(row)
  }

  return { today: todays.sort(byDayThenTime), next: later.sort(byDayThenTime).slice(0, MY_NEXT) }
}

/** "in 27 min", "in 1 hour", "in 2 hours 10 min". */
export function inLabel(hours: number): string {
  const m = Math.max(1, Math.round(hours * 60))
  return `in ${shortDuration(m / 60)}`
}

/**
 * Where the band is now (`now`: the hour in the viewer's zone, 20.05 is 8:03
 * PM): the timed rows already over fade, and the first one not over gets a
 * badge, "Now" while it runs, else "in 27 min". All-day rows never fade.
 */
export function myAgendaNow(rows: readonly MyRow[], now: number): { past: Set<string>; badge: { id: string; text: string } | null } {
  const past = new Set<string>()
  let badge: { id: string; text: string } | null = null
  for (const r of rows) {
    if (r.s == null) continue
    if ((r.e ?? r.s + 1) <= now) { past.add(r.id); continue }
    if (!badge) badge = { id: r.id, text: r.s <= now ? 'Now' : inLabel(r.s - now) }
  }
  return { past, badge }
}
