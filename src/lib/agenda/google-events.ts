/**
 * Events on Google Calendar (owner, 30 October 2026): an event made in the
 * portal on a Google-connected account (the drawer's Send from, or the host's
 * account for a booking) is created, changed and deleted on that account's
 * primary calendar. Google sends the invitations and the cancellations, and
 * makes the Meet link for an online event. The portal keeps the event either
 * way: when Google refuses, calendar_state says 'failed'. Server only.
 *
 * The team calendar's own list (owner, 17 December 2026): on the team account
 * (office@), time off, Schedule changes, Reminders for everyone and Block time
 * go on a separate calendar of its own (agenda_accounts.side_calendar_id,
 * "True North Team Calendar"), which anyone can subscribe to without seeing
 * office@'s meetings. agenda_events.google_calendar_id says which calendar a
 * copy is on (null: the account's primary).
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { accessTokenFor } from './google-app'
import { DC, localOf } from './time'
import { isZoomLink, withZoomLine } from './zoom-oauth'
import { changeKind, changeLines, changeOf, type ChangeCols } from './schedule-change'

const API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'
/** The events of one calendar of the account: its primary when `calendar` is null. */
export const eventsUrl = (calendar: string | null | undefined) => `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendar || 'primary')}/events`

/** What goes on the team calendar's own list instead of office@'s primary: everyone's notes, never a meeting. */
export const onTeamList = (e: { type?: string | null; audience?: string | null }): boolean =>
  e.type === 'schedule' || e.type === 'block' || (e.type === 'reminder' && e.audience === 'all')

/** The calendar an event belongs on, on the account it is sent from. */
export function calendarFor(e: { type?: string | null; audience?: string | null }, acct: { team_calendar?: boolean | null; side_calendar_id?: string | null }): string | null {
  return acct.team_calendar && acct.side_calendar_id && onTeamList(e) ? acct.side_calendar_id : null
}

export interface EventForGoogle extends ChangeCols {
  id: number
  title: string
  start_date: string
  end_date: string
  starts_at: string | null
  ends_at: string | null
  time_zone: string | null
  how: 'online' | 'in_person' | null
  place: string | null
  description: string | null
  client: string | null
  /** A series: its RRULE line, and the days taken out of it. */
  recurrence?: string | null
  skip_days?: string[] | null
  /** A Schedule change: its type and details go in the description (10 December 2026). */
  type?: string | null
}

/** Google's lines for a series: the rule, then one EXDATE per day taken out, at the series' own start time. */
export function recurrenceLines(e: Pick<EventForGoogle, 'recurrence' | 'skip_days' | 'starts_at' | 'time_zone'>): string[] | undefined {
  if (!e.recurrence) return undefined
  const skip = [...new Set(e.skip_days ?? [])].sort()
  if (!skip.length) return [e.recurrence]
  if (!e.starts_at) return [e.recurrence, `EXDATE;VALUE=DATE:${skip.map(d => d.replace(/-/g, '')).join(',')}`]
  const zone = e.time_zone || DC
  const hm = localOf(Date.parse(e.starts_at), zone).minutes
  const at = `T${String(Math.floor(hm / 60)).padStart(2, '0')}${String(hm % 60).padStart(2, '0')}00`
  return [e.recurrence, `EXDATE;TZID=${zone}:${skip.map(d => d.replace(/-/g, '') + at).join(',')}`]
}

const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString().slice(0, 10)

/**
 * What Google is sent for an event. `organizer` is left out of the guests:
 * Google adds the calendar's owner on its own. `meet` asks Google for a new
 * Meet link (an online event that has none yet); `dropMeet` takes it off.
 * `zoomLink`: the event meets on Zoom, so its link is the invitation's place
 * and the last line of its description, and it takes no Meet link.
 */
export function eventBody(e: EventForGoogle, guests: string[], organizer: string, opts: { meet: boolean; dropMeet: boolean; clearRepeat?: boolean; zoomLink?: string | null }): Record<string, unknown> {
  const timed = e.starts_at && e.ends_at
  const seen = new Set<string>([organizer.toLowerCase()])
  const attendees = guests.map(g => g.trim()).filter(g => {
    const k = g.toLowerCase()
    if (!k || seen.has(k)) return false
    seen.add(k)
    return true
  }).map(email => ({ email }))
  // A Schedule change says what changes first, in Washington time (the team calendar's).
  const change = e.type === 'schedule' && e.change_reason ? changeOf(e) : null
  const changeText = change ? [changeKind(change.reason).replace(' · ', ': '), ...changeLines(change, e.start_date, DC)].join('\n') : null
  const text = [changeText, e.description, e.client ? `Client: ${e.client}` : null].filter(Boolean).join('\n\n')
  const body: Record<string, unknown> = {
    summary: e.title,
    description: (opts.zoomLink ? withZoomLine(text, opts.zoomLink) : text) || undefined,
    location: opts.zoomLink ? opts.zoomLink : e.how === 'in_person' && e.place ? e.place : undefined,
    start: timed ? { dateTime: e.starts_at, timeZone: e.time_zone ?? undefined } : { date: e.start_date },
    end: timed ? { dateTime: e.ends_at, timeZone: e.time_zone ?? undefined } : { date: nextDay(e.end_date) },
    attendees,
    // The portal's own id, so Google's copy can be traced back.
    extendedProperties: { private: { tnPortalEventId: String(e.id) } },
    // A change to a whole event that no longer repeats takes its rule off on Google too.
    recurrence: recurrenceLines(e) ?? (opts.clearRepeat ? [] : undefined),
  }
  if (opts.meet) body.conferenceData = { createRequest: { requestId: `tn-${e.id}-${Date.now()}`, conferenceSolutionKey: { type: 'hangoutsMeet' } } }
  else if (opts.dropMeet) body.conferenceData = null
  return body
}

/** The Meet link in Google's answer, if it made one. */
export function meetOf(json: unknown): string | null {
  const j = json as { hangoutLink?: unknown; conferenceData?: { entryPoints?: { entryPointType?: string; uri?: unknown }[] } }
  if (typeof j?.hangoutLink === 'string') return j.hangoutLink
  const v = j?.conferenceData?.entryPoints?.find(p => p.entryPointType === 'video')?.uri
  return typeof v === 'string' ? v : null
}

async function call(token: string, method: string, url: string, body?: unknown): Promise<{ status: number; json: unknown }> {
  const res = await fetch(url, {
    method, signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = res.status === 204 ? null : await res.json().catch(() => null)
  return { status: res.status, json }
}

/** Deletes an event from an account's calendar; Google sends the guests its cancellation. Gone already counts as done. */
export async function removeFromGoogle(accountId: number, googleEventId: string, calendar: string | null = null): Promise<boolean> {
  try {
    const token = await accessTokenFor(accountId)
    if (!token) return false
    const r = await call(token, 'DELETE', `${eventsUrl(calendar)}/${encodeURIComponent(googleEventId)}?sendUpdates=all`)
    if (r.status < 300 || r.status === 404 || r.status === 410) return true
    console.error(`[agenda google] delete event ${googleEventId}: ${r.status}`)
    return false
  } catch (e) {
    console.error('[agenda google] delete event:', e instanceof Error ? e.message : e)
    return false
  }
}

/**
 * Puts a portal event on its Send from account's Google Calendar: creates it,
 * or changes the copy already there. `before` is where the copy was, when the
 * event moved to another account: it is deleted there first. Saves the Google
 * id, the Meet link and calendar_state, and says whether Google took it.
 */
export async function sendToGoogle(eventId: number, before?: { accountId: number | null; googleEventId: string | null; calendarId?: string | null }): Promise<boolean> {
  const c = createAdminClient()
  const { data: e, error } = await c.from('agenda_events')
    .select('id, title, start_date, end_date, starts_at, ends_at, time_zone, how, place, description, client, sent_from_account_id, google_event_id, google_calendar_id, meet_link, recurrence, skip_days, series_id, online_via, type, audience, change_reason, change_place, change_zone, change_zone_from, change_zone_to, change_hours')
    .eq('id', eventId).maybeSingle()
  if (error || !e) { console.error('[agenda google] event to send:', error?.message ?? 'missing'); return false }
  const fail = async (why: string) => {
    console.error(`[agenda google] event ${eventId}: ${why}`)
    await c.from('agenda_events').update({ calendar_state: 'failed' }).eq('id', eventId)
    return false
  }
  if (e.sent_from_account_id == null) return fail('no account to send from')
  let googleId = e.google_event_id as string | null
  if (before?.googleEventId && before.accountId != null && before.accountId !== e.sent_from_account_id) {
    await removeFromGoogle(before.accountId, before.googleEventId, before.calendarId ?? null)
    googleId = null
  }
  try {
    const [{ data: acct }, { data: guests }] = await Promise.all([
      c.from('agenda_accounts').select('email, team_calendar, side_calendar_id').eq('id', e.sent_from_account_id).maybeSingle(),
      c.from('agenda_event_guests').select('email').eq('event_id', eventId),
    ])
    const token = await accessTokenFor(e.sent_from_account_id)
    if (!acct || !token) return fail('the account needs to be connected again')
    // Which calendar: one occurrence of a series lives where its series does; otherwise by its type (calendarFor).
    let calendar: string | null = e.google_calendar_id ?? null
    if (!e.series_id) {
      const target = calendarFor(e, acct)
      if (googleId && target !== calendar) {
        // On the other calendar of the account: Google moves it, keeping its id, its guests and its answers.
        // The row says the new calendar first, so the Google sync never reads the move as a deletion.
        await c.from('agenda_events').update({ google_calendar_id: target }).eq('id', eventId)
        const m = await call(token, 'POST', `${eventsUrl(calendar)}/${encodeURIComponent(googleId)}/move?destination=${encodeURIComponent(target || 'primary')}&sendUpdates=none`)
        if (m.status === 404 || m.status === 410) googleId = null
        else if (m.status >= 300) {
          await c.from('agenda_events').update({ google_calendar_id: calendar }).eq('id', eventId)
          return fail(`Google did not move it to the other calendar (${m.status})`)
        }
      }
      calendar = target
    }
    const url = eventsUrl(calendar)
    // A day moved out of a series by its own change stays in the series on Google (that occurrence is changed, not cancelled).
    if (e.recurrence) {
      const { data: moved } = await c.from('agenda_events').select('original_day').eq('series_id', eventId)
      const keep = new Set(((moved ?? []) as { original_day: string }[]).map(m => m.original_day))
      e.skip_days = (e.skip_days ?? []).filter(d => !keep.has(d))
    }
    const online = e.how === 'online'
    // A copy made by the portal before had Google's Meet link; a sample link is never kept.
    const hasMeet = !!googleId && !!e.meet_link && e.meet_link.startsWith('https://meet.google.com/')
    // By Zoom (lib/agenda/zoom-app.ts made the meeting first): its link rides in the invitation and Google makes no Meet link.
    // When Zoom did not make one, the event goes without a link rather than with a Meet nobody chose.
    const byZoom = online && e.online_via === 'zoom'
    const zoomLink = byZoom && isZoomLink(e.meet_link) ? e.meet_link : null
    const body = eventBody(e as EventForGoogle, ((guests ?? []) as { email: string }[]).map(g => g.email), acct.email, { meet: online && !byZoom && !hasMeet, dropMeet: (!online || byZoom) && !!googleId, clearRepeat: !!googleId && !e.series_id, zoomLink })
    let r = googleId
      ? await call(token, 'PATCH', `${url}/${encodeURIComponent(googleId)}?conferenceDataVersion=1&sendUpdates=all`, body)
      : await call(token, 'POST', `${url}?conferenceDataVersion=1&sendUpdates=all`, body)
    // Deleted straight in Google: make it again (never one occurrence of a series, which lives only inside it).
    if (googleId && !e.series_id && (r.status === 404 || r.status === 410)) r = await call(token, 'POST', `${url}?conferenceDataVersion=1&sendUpdates=all`, eventBody(e as EventForGoogle, ((guests ?? []) as { email: string }[]).map(g => g.email), acct.email, { meet: online && !byZoom, dropMeet: false, zoomLink }))
    const id = (r.json as { id?: unknown } | null)?.id
    if (r.status >= 300 || typeof id !== 'string') return fail(`Google answered ${r.status}`)
    const g = r.json as { htmlLink?: unknown; iCalUID?: unknown }
    const { error: upErr } = await c.from('agenda_events').update({
      google_event_id: id, google_calendar_id: calendar, calendar_state: 'done', meet_link: byZoom ? zoomLink : online ? (meetOf(r.json) ?? null) : null,
      google_html_link: typeof g.htmlLink === 'string' ? g.htmlLink : null, google_ical_uid: typeof g.iCalUID === 'string' ? g.iCalUID : null,
    }).eq('id', eventId)
    if (upErr) console.error('[agenda google] save Google id:', upErr.message)
    return true
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err))
  }
}

const RESPONSE = { yes: 'accepted', no: 'declined', maybe: 'tentative' } as const
export type GuestAnswer = keyof typeof RESPONSE

/** The guests' answers in Google's answer: lower-case email -> responseStatus. */
export function answersIn(json: unknown): Map<string, string> {
  const out = new Map<string, string>()
  for (const a of ((json as { attendees?: { email?: unknown; responseStatus?: unknown }[] })?.attendees ?? [])) {
    if (typeof a.email === 'string' && typeof a.responseStatus === 'string') out.set(a.email.toLowerCase(), a.responseStatus)
  }
  return out
}

/**
 * Reads an event back from its organizer's Google Calendar: the guests'
 * answers go on agenda_event_guests, and `gone` says the event was deleted
 * in Google (the caller takes it off the Agenda). `null`: Google could not
 * be asked; the stored answers stand.
 */
export async function readFromGoogle(eventId: number): Promise<{ gone: boolean } | null> {
  const c = createAdminClient()
  const { data: e } = await c.from('agenda_events').select('sent_from_account_id, google_event_id, google_calendar_id').eq('id', eventId).maybeSingle()
  if (!e?.google_event_id || e.sent_from_account_id == null) return null
  try {
    const token = await accessTokenFor(e.sent_from_account_id)
    if (!token) return null
    const r = await call(token, 'GET', `${eventsUrl(e.google_calendar_id)}/${encodeURIComponent(e.google_event_id)}`)
    if (r.status === 404 || r.status === 410 || (r.json as { status?: string } | null)?.status === 'cancelled') return { gone: true }
    if (r.status >= 300) { console.error(`[agenda google] read event ${eventId}: ${r.status}`); return null }
    const answers = answersIn(r.json)
    const { data: gs } = await c.from('agenda_event_guests').select('id, email, response').eq('event_id', eventId)
    await Promise.all((gs ?? []).map(g => {
      const now = answers.get(String(g.email).toLowerCase())
      return now && now !== g.response ? c.from('agenda_event_guests').update({ response: now }).eq('id', g.id) : null
    }))
    await c.from('agenda_events').update({ responses_read_at: new Date().toISOString() }).eq('id', eventId)
    return { gone: false }
  } catch (err) {
    console.error('[agenda google] read event:', err instanceof Error ? err.message : err)
    return null
  }
}

/**
 * A guest's answer from the portal. It goes on the guest's own copy of the
 * event when they connected the invited address to the portal (Google then
 * tells the organizer, as if they answered in Google); otherwise the
 * organizer's account records it on the event. Saved in the portal either way.
 */
export async function answerOnGoogle(eventId: number, personId: string, email: string, answer: GuestAnswer): Promise<boolean> {
  const c = createAdminClient()
  const status = RESPONSE[answer]
  const { data: e } = await c.from('agenda_events').select('sent_from_account_id, google_event_id, google_calendar_id, google_ical_uid').eq('id', eventId).maybeSingle()
  let sent = false
  try {
    if (e?.google_event_id) {
      const { data: own } = await c.from('agenda_accounts').select('id').eq('person_id', personId).eq('source', 'google').ilike('email', email).maybeSingle()
      const ownToken = own && e.google_ical_uid ? await accessTokenFor(own.id) : null
      if (ownToken) {
        const list = await call(ownToken, 'GET', `${API}?iCalUID=${encodeURIComponent(e.google_ical_uid!)}`)
        const copy = ((list.json as { items?: { id: string; attendees?: { email?: string; self?: boolean; responseStatus?: string }[] }[] } | null)?.items ?? [])[0]
        if (copy) {
          const attendees = (copy.attendees ?? []).map(a => (a.self ? { ...a, responseStatus: status } : a))
          const r = await call(ownToken, 'PATCH', `${API}/${encodeURIComponent(copy.id)}?sendUpdates=all`, { attendees })
          sent = r.status < 300
        }
      }
      if (!sent && e.sent_from_account_id != null) {
        const token = await accessTokenFor(e.sent_from_account_id)
        if (token) {
          const got = await call(token, 'GET', `${eventsUrl(e.google_calendar_id)}/${encodeURIComponent(e.google_event_id)}`)
          const attendees = ((got.json as { attendees?: { email?: string; responseStatus?: string }[] } | null)?.attendees ?? [])
            .map(a => (a.email?.toLowerCase() === email.toLowerCase() ? { ...a, responseStatus: status } : a))
          const r = await call(token, 'PATCH', `${eventsUrl(e.google_calendar_id)}/${encodeURIComponent(e.google_event_id)}?sendUpdates=none`, { attendees })
          sent = r.status < 300
        }
      }
    }
  } catch (err) {
    console.error('[agenda google] answer:', err instanceof Error ? err.message : err)
  }
  await c.from('agenda_event_guests').update({ response: status }).eq('event_id', eventId).eq('person_id', personId)
  return sent
}
