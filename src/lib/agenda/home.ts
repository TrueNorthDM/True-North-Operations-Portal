/**
 * The Team Agenda card on Home (design_handoff_home, section 4; one Today
 * since 15 December 2026). Pure: the card, its loader (home-data.ts) and the
 * design check build it from the Agenda's own items, so Home and /agenda agree.
 *
 *   Today       who is out (approved time off covering today, working days
 *               only, as the Agenda draws it, with its type), then today's
 *               all-day items ("Today, birthday"), then the timed ones not
 *               over yet ("Today, 30 min")
 *   Coming up   the days after, in date order, until there are 5 events
 *
 * Shown as events: company and team events, schedule changes (owner, 10
 * December 2026), milestones, birthdays, work anniversaries and the company
 * holidays. Other countries' national holidays stay on /agenda (and the
 * viewer's own country's are in My agenda): they would crowd five rows.
 * Time off shows in Today only, never in Coming up.
 *
 * The viewer's own things (their time off, their schedule changes, the events
 * they organise or are a guest of) are left out: My agenda in the banner shows
 * them (owner, 15 December 2026).
 */

import { addDays } from '@/lib/timeclock/periods'
import { WD, dow, hourLabel, isMine, kindSub, look, tileLook, type AgendaItem, type Look } from './model'

export interface HomeOut {
  id: string; personId: string; name: string; avatarUrl: string | null; reason: string; until: string
  /** The PTO tile beside the photo. */
  look: Look
}
export interface HomeEvent {
  id: string
  /** Its first day, so a click opens the Agenda on it (owner, 9 November 2026). */
  day: string
  section: 'today' | 'later'
  /** Above the figure: AM / PM on a timed event today, else the weekday ("Tue"). */
  top: string
  /** "11:00" on a timed event today, else the day of the month ("27"). */
  big: string
  /** The big figure is a time (17px) rather than a day (22px). */
  time: boolean
  title: string
  sub: string
  /** The Agenda's icon for its kind (owner, 29 October 2026: the same tile as the Agenda's List view). */
  look: Look
}
export interface HomeAgenda {
  /** Today, YYYY-MM-DD in the viewer's zone: the Today title ("Today · Tue 15"). */
  day: string
  out: HomeOut[]
  events: HomeEvent[]
}

export const HOME_EVENTS = 5

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const isWeekend = (iso: string) => dow(iso) % 6 === 0
// The Agenda's own order within a day (model.ts SORT), less the kinds left out here.
const ORDER: Partial<Record<AgendaItem['k'], number>> = { hol: 0, chg: 1, event: 2, ms: 3, bday: 4, anni: 5 }
const shown = (x: AgendaItem) => x.k in ORDER && !(x.k === 'hol' && x.country && x.country !== 'US')

/** "today only", "until Wed" within the week, "until Nov 9" past it. */
export function untilLabel(end: string, today: string): string {
  if (end <= today) return 'today only'
  if (end <= addDays(today, 6)) return `until ${WD[dow(end)]}`
  return `until ${MON[Number(end.slice(5, 7)) - 1]} ${Number(end.slice(8))}`
}

/** "Tina Gennette, 3 years", "Saheed Fidimaye", "Veterans Day". */
function titleOf(x: AgendaItem): string {
  const name = x.who?.name ?? 'Someone'
  if (x.k === 'anni') return `${name}, ${x.yrs} ${x.yrs === 1 ? 'year' : 'years'}`
  if (x.k === 'bday') return name
  return x.title ?? ''
}

/**
 * @param now      the hour now in the viewer's zone (10.75 is 10:45 AM): a timed event
 *                 today shows until it ends
 * @param avatarOf the person's photo, from the Directory
 * @param meId     the viewer: their own things are left out (they are in My agenda)
 */
export function homeAgenda(all: readonly AgendaItem[], today: string, now: number, avatarOf: (personId: string) => string | null = () => null, meId: string | null = null): HomeAgenda {
  const items = all.filter(x => !isMine(x, meId))
  // One row a person, even when two approved requests overlap: the one that runs longer.
  const outBy = new Map<string, AgendaItem>()
  if (!isWeekend(today)) {
    for (const x of items) {
      if (x.k !== 'pto' || !x.who || x.a > today || x.b < today) continue
      const had = outBy.get(x.who.id)
      if (!had || x.b > had.b) outBy.set(x.who.id, x)
    }
  }
  const out = [...outBy.values()]
    .sort((p, q) => p.b.localeCompare(q.b) || p.who!.name.localeCompare(q.who!.name))
    .map(x => ({
      id: x.id, personId: x.who!.id, name: x.who!.name, avatarUrl: avatarOf(x.who!.id),
      // The type, as the Agenda shows it to everyone (data.ts); Unavailable when it has none.
      reason: x.type || 'Unavailable', until: untilLabel(x.b, today), look: tileLook(x),
    }))

  const byTime = (p: AgendaItem, q: AgendaItem) => ((p.s ?? -1) - (q.s ?? -1)) || (ORDER[p.k]! - ORDER[q.k]!)
  const todays = items.filter(x => shown(x) && x.a <= today && x.b >= today && (x.s == null || (x.e ?? x.s + 1) > now)).sort(byTime)
  const later = items.filter(x => shown(x) && x.a > today)
    .sort((p, q) => p.a.localeCompare(q.a) || (ORDER[p.k]! - ORDER[q.k]!) || ((p.s ?? -1) - (q.s ?? -1)))

  const events: HomeEvent[] = [
    ...todays.map((x): HomeEvent => {
      // A Schedule change today: until when, or how its hours are made up (owner, 10 December 2026; mockup 7).
      const chg = x.k === 'chg' ? `Today, ${x.s == null && x.b > today ? `${untilLabel(x.b, today)}, ` : ''}schedule change${x.change?.hours === 'pto' ? ', using PTO' : x.change?.hours === 'makeup' ? ', making the hours up' : ''}` : null
      if (x.s == null) return { id: x.id, day: today, section: 'today', top: WD[dow(today)], big: String(Number(today.slice(8))), time: false, title: titleOf(x), sub: chg ?? `Today, ${kindSub(x).replace(/^\w/, c => c.toLowerCase())}`, look: look(x) }
      const [clock, ap] = hourLabel(x.s).split(' ')
      return { id: x.id, day: today, section: 'today', top: ap, big: clock, time: true, title: titleOf(x), sub: chg ?? `Today, ${Math.round(((x.e ?? x.s + 1) - x.s) * 60)} min`, look: look(x) }
    }),
    ...later.map((x): HomeEvent => ({ id: x.id, day: x.a, section: 'later', top: WD[dow(x.a)], big: String(Number(x.a.slice(8))), time: false, title: titleOf(x), sub: kindSub(x), look: look(x) })),
  ].slice(0, HOME_EVENTS)

  return { day: today, out, events }
}
