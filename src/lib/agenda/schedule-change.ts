/**
 * Schedule change (Tina and owner, 10 December 2026; mockup "Schedule change"):
 * a person tells the team their day is different, with no approval, because
 * it was already agreed with their supervisor. It is an Agenda event of the
 * type 'schedule', seen by everyone, on the team calendar (office@) with
 * nobody invited, on Home's Agenda card, and a note in the supervisor's bell.
 * It never changes hours or pay: PTO is still asked for in Time off.
 *
 *   What changes  Traveling (working), Different time zone, Part of a day,
 *                 Away (contractors only: it replaced the Absence type) or Other
 *   When          a day or a few days; Part of a day is at a time (Washington
 *                 DC, as every event); Other may be either
 *   Details       where (traveling), the zone and the hours worked there
 *                 (different time zone), making the hours up or using PTO
 *                 (part of a day)
 *
 * Simplified the next day (Tina, 11 December 2026: "all these choices are going
 * to be confusing"): the drawer asks only for a title in the person's own
 * words, the first and last day, making the hours up or using PTO (optional)
 * and a note. A new one is saved as Other; the reasons above stay for the ones
 * made before, which keep showing their details.
 *
 * Pure: the drawer, the rules, the Agenda's cards, Google and the bell read it.
 */

import { clockLabel, instantOf, localOf, zoneLabel } from './time'

export type ChangeReason = 'travel' | 'zone' | 'partial' | 'away' | 'other'
export type ChangeHours = 'makeup' | 'pto'

export const REASONS: readonly { id: ChangeReason; label: string; contractors?: boolean }[] = [
  { id: 'travel', label: 'Traveling (working)' },
  { id: 'zone', label: 'Different time zone' },
  { id: 'partial', label: 'Part of a day' },
  { id: 'away', label: 'Away', contractors: true },
  { id: 'other', label: 'Other' },
]
export const HOURS: readonly { id: ChangeHours; label: string }[] = [
  { id: 'makeup', label: 'I will make them up' },
  { id: 'pto', label: 'I will use PTO' },
]

/** Away is for contractors (owner, 10 November 2026): an employee asks for time off. */
export const reasonsFor = (contractor: boolean) => REASONS.filter(r => !r.contractors || contractor)
export const reasonLabel = (r: ChangeReason | null | undefined): string => REASONS.find(x => x.id === r)?.label ?? 'Schedule change'
export const isReason = (r: unknown): r is ChangeReason => REASONS.some(x => x.id === r)

/** Which When a reason takes: Part of a day is at a time; the others a day or a few days; Other either. */
export function whensFor(r: ChangeReason): ('time' | 'day' | 'range')[] {
  if (r === 'partial') return ['time']
  if (r === 'other') return ['time', 'day', 'range']
  return ['day', 'range']
}

export interface ScheduleChange {
  reason: ChangeReason
  /** Traveling: where they will be. */
  place: string | null
  /** Different time zone: the zone, and the hours worked there (minutes from midnight in that zone). */
  zone: string | null
  zoneFrom: number | null
  zoneTo: number | null
  /** Part of a day: making the hours up, or PTO (asked for in Time off). */
  hours: ChangeHours | null
}

/** A Schedule change's columns on agenda_events (migration 178). */
export type ChangeCols = { change_reason?: string | null; change_place?: string | null; change_zone?: string | null; change_zone_from?: number | null; change_zone_to?: number | null; change_hours?: string | null }

/** A Schedule change's details, from its row. */
export function changeOf(e: ChangeCols): ScheduleChange {
  return {
    reason: isReason(e.change_reason) ? e.change_reason : 'other', place: e.change_place ?? null, zone: e.change_zone ?? null,
    zoneFrom: e.change_zone_from ?? null, zoneTo: e.change_zone_to ?? null, hours: e.change_hours === 'pto' || e.change_hours === 'makeup' ? e.change_hours : null,
  }
}

/** "Pacific time" for America/Los_Angeles; a zone without a name is its city's ("Lagos time"). */
export function zoneShort(zone: string): string {
  const l = zoneLabel(zone)
  return l.includes(', ') ? l.split(', ')[0].replace(/\s*\(.*\)$/, '') : `${l} time`
}

const hm = (m: number) => { const h = Math.floor(m / 60) % 24, mm = m % 60; return `${(h + 11) % 12 + 1}${mm ? `:${String(mm).padStart(2, '0')}` : ''}` }
const ap = (m: number) => (Math.floor(m / 60) % 24 < 12 ? 'AM' : 'PM')
/** "2 to 5 PM", "11 AM to 2:30 PM". */
export function shortSpan(from: number, to: number): string {
  return ap(from) === ap(to) ? `${hm(from)} to ${hm(to)} ${ap(to)}` : `${hm(from)} ${ap(from)} to ${hm(to)} ${ap(to)}`
}

/** What the title says after the person's name: "Traveling (working)", "On Pacific time", "Out 2 to 5 PM ET". */
export function autoTitle(c: { reason: ChangeReason; zone?: string | null; from?: number; to?: number }): string {
  if (c.reason === 'travel') return 'Traveling (working)'
  if (c.reason === 'zone') return c.zone ? `On ${zoneShort(c.zone)}` : 'Different time zone'
  // Washington time, as every event is set in it; each person's Agenda draws it in their own zone.
  if (c.reason === 'partial') return c.from != null && c.to != null ? `Out ${shortSpan(c.from, c.to)} ET` : 'Out part of the day'
  if (c.reason === 'away') return 'Away'
  return 'Schedule change'
}

const okZone = (z: string) => { try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return true } catch { return false } }
const minutes = (v: unknown) => (v == null || v === '' ? null : Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 1440 ? Number(v) : NaN)

/** The details a schedule change may save, or a sentence saying why not. */
export function checkChange(input: Partial<ScheduleChange> | null | undefined, when: string, contractor: boolean): { ok: true; change: ScheduleChange } | { ok: false; error: string } {
  const reason = input?.reason
  if (!isReason(reason)) return { ok: false, error: 'Pick what changes.' }
  if (reason === 'away' && !contractor) return { ok: false, error: 'Away is for contractors. Ask for time off in Requests.' }
  if (!(whensFor(reason) as string[]).includes(when)) {
    return { ok: false, error: reason === 'partial' ? 'Part of a day is at a time: pick when you are out.' : 'Pick the day or the days.' }
  }
  const place = reason === 'travel' ? String(input?.place ?? '').trim().slice(0, 120) || null : null
  let zone: string | null = null, zoneFrom: number | null = null, zoneTo: number | null = null
  if (reason === 'zone') {
    zone = String(input?.zone ?? '').trim()
    if (!zone || !okZone(zone)) return { ok: false, error: 'Pick the time zone.' }
    zoneFrom = minutes(input?.zoneFrom); zoneTo = minutes(input?.zoneTo)
    if (Number.isNaN(zoneFrom) || Number.isNaN(zoneTo) || (zoneFrom == null) !== (zoneTo == null) || (zoneFrom != null && zoneTo! <= zoneFrom)) {
      return { ok: false, error: 'Your hours there: the end has to be after the start.' }
    }
  }
  // Making the hours up or PTO: on any change, and optional (11 December 2026); a part of a day made before always had one.
  const hours = input?.hours === 'pto' || input?.hours === 'makeup' ? input.hours : reason === 'partial' ? 'makeup' : null
  return { ok: true, change: { reason, place, zone, zoneFrom, zoneTo, hours } }
}

/** The hours worked in another zone, and the same hours in another zone on a day: "12:00 PM to 8:00 PM". */
export function hoursIn(c: Pick<ScheduleChange, 'zone' | 'zoneFrom' | 'zoneTo'>, day: string, viewerZone: string): string | null {
  if (!c.zone || c.zoneFrom == null || c.zoneTo == null) return null
  const a = localOf(instantOf(day, c.zoneFrom, c.zone), viewerZone).minutes, b = localOf(instantOf(day, c.zoneTo, c.zone), viewerZone).minutes
  return `${clockLabel(a)} to ${clockLabel(b)}`
}

/** The card's lines (and Google's description): where, which zone and hours, and the hours of a part of a day. */
export function changeLines(c: ScheduleChange, day: string, viewerZone: string): string[] {
  const out: string[] = []
  if (c.reason === 'travel' && c.place) out.push(`Working from ${c.place}`)
  if (c.reason === 'zone' && c.zone) {
    const there = c.zoneFrom != null && c.zoneTo != null ? `, ${clockLabel(c.zoneFrom)} to ${clockLabel(c.zoneTo)} there` : ''
    const mine = there && viewerZone !== c.zone ? ` (${hoursIn(c, day, viewerZone)} your time)` : ''
    out.push(`On ${zoneLabel(c.zone)}${there}${mine}`)
  }
  if (c.hours) out.push(c.hours === 'pto' ? 'Using PTO for these hours, asked for in Time off' : 'Making the hours up')
  return out
}

const fday = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })

/** "Schedule change", or "Schedule change · Traveling (working)" for one made before with a reason. */
export const changeKind = (r: ChangeReason | null | undefined): string => (r && r !== 'other' ? `Schedule change · ${reasonLabel(r)}` : 'Schedule change')

/**
 * The bell's line to the supervisor, in the person's own words (11 December 2026):
 * "Alyssa Ramos posted a schedule change: only working 1/2 days, Mon, Dec 28 to Wed, Dec 30, making the hours up."
 * The name the title starts with is not said twice.
 */
export function changeSentence(name: string, title: string, c: ScheduleChange, w: { start: string; end: string; from?: number | null; to?: number | null }): string {
  const days = w.from != null && w.to != null ? `${fday(w.start)}, ${clockLabel(w.from)} to ${clockLabel(w.to)} ET` : w.end > w.start ? `${fday(w.start)} to ${fday(w.end)}` : fday(w.start)
  const first = name.split(/\s+/)[0]
  const said = title.trim().replace(new RegExp(`^(${[name, first].map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\s*:\\s*`, 'i'), '') || reasonLabel(c.reason)
  const extra = c.hours === 'pto' ? ', using PTO' : c.hours === 'makeup' ? ', making the hours up' : ''
  return `${name} posted a schedule change: ${said}, ${days}${extra}.`
}
