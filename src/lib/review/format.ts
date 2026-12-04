// Dates as the review screens say them (design handoff): "Mon, Nov 30",
// "Nov 27", "Fri, Dec 18, 2026, 9:14 AM". Days are YYYY-MM-DD, instants ISO;
// instants read in Washington time, like the rest of the portal's dates.
// A meeting is the exception: its day and time are said in the viewer's own
// time zone, as the Agenda says them (owner, 4 December 2026), so the callers
// that show a meeting pass that zone.

const ZONE = 'America/New_York'

export const fmtDay = (day: string | null | undefined, year = false) =>
  day ? new Date(`${day.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' }) : ''

export const fmtShort = (day: string | null | undefined) =>
  day ? new Date(`${day.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : ''

/** An instant's day in Washington, YYYY-MM-DD. */
export const dayOf = (iso: string, zone: string = ZONE) => new Date(iso).toLocaleDateString('en-CA', { timeZone: zone })

export const fmtInstantDay = (iso: string | null | undefined, year = false, zone: string = ZONE) => (iso ? fmtDay(dayOf(iso, zone), year) : '')
export const fmtInstantShort = (iso: string | null | undefined, zone: string = ZONE) => (iso ? fmtShort(dayOf(iso, zone)) : '')

export const fmtTime = (iso: string, zone: string = ZONE) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone })

export const fmtWhen = (iso: string | null | undefined, zone: string = ZONE) => (iso ? `${fmtInstantDay(iso, true, zone)}, ${fmtTime(iso, zone)}` : '')

/** "Mar 14, 2022 (4 years)". */
export function hireLabel(day: string | null, today: string): string {
  if (!day) return 'Not set'
  const [y, m, d] = day.split('-').map(Number)
  const [ty, tm, td] = today.split('-').map(Number)
  const years = ty - y - (tm < m || (tm === m && td < d) ? 1 : 0)
  const label = new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
  return years >= 1 ? `${label} (${years} ${years === 1 ? 'year' : 'years'})` : label
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('')
