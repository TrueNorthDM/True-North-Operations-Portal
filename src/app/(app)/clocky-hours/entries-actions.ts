'use server'

/**
 * Time entries (design handoff of 16 October 2026, SPEC sections 8 and 9,
 * Time Entries.dc.html): the list of a period, an entry's history, adding,
 * editing and deleting hours, the overlap fix, the week grid, and submitting
 * and reopening a period. Request to add time is retired (owner, 5 November
 * 2026): everyone adds their own hours since 4 November 2026.
 *
 * The rules, enforced here and not only on the screen (README "Rules"):
 *   - every time saved is on the quarter hour; a typed duration rounds too;
 *   - every change needs a reason, kept in the entry's history;
 *   - everyone adds and changes their own hours (leadership, 4 November
 *     2026); Team Leaders their teams' too, Admins and Super Admins anyone's
 *     (lib/timeclock/scope.ts);
 *   - nobody's hours go past their allowance plus the extra hours approved,
 *     whoever adds them (owner, 25 October 2026; allowance-limit.ts);
 *   - nothing typed in for anyone in no wave, with no start date, or dated
 *     before their North Time start date: TSheets keeps those hours and the
 *     import copies them (audit, 5 November 2026; waves.ts entryStartGate);
 *     a person's own edits and deletes follow the same rule;
 *   - no overlaps, no entry over 24 hours;
 *   - a submitted or approved period is locked for everyone; a Super Admin
 *     reopens it first.
 *
 * Writes are for the person really signed in (writerAccess: a verified
 * session, never a View Stage preview) and go through the privileged client.
 * Each returns { ok: true, ... } or { ok: false, error } with a sentence.
 */

import { revalidatePath } from 'next/cache'
import { loadAccess, writerAccess } from '@/lib/access/resolve'
import { getViewAs } from '@/lib/auth/view-as-server'
import { db, keysOfJob, loadCatalog, loadDirectory, viewerFor, type Catalog, type Viewer } from '@/lib/timeclock/clocky-context'
import { loadEarlyFrom, switchFor } from '@/lib/timeclock/early-window'
import { activityNeedsNotes, offeredOn, structureOn } from '@/lib/timeclock/entry-rules'
import {
  audit, cleanFields, cleanNotes, loadEntry, loadSubmissions, lockOn, overlapFor, rewriteSpan, snapshot, tapsAfterEdit, type EntryRow,
} from '@/lib/timeclock/clocky-store'
import { correctionHistory, entryHistory, loadEntries, loadSubmitSummary, type EntriesQuery } from '@/lib/timeclock/clocky-entries'
import { loadChoicesFor } from '@/lib/timeclock/clocky-panel'
import { announceTimesheetSubmitted } from '@/lib/timeclock/clocky-notify'
import { dayLabel, localDate, weekdayShort } from '@/lib/timeclock/format'
import { formatDuration, parseDuration, recordedSeconds, roundIso, roundSeconds, runningSeconds } from '@/lib/timeclock/rounding'
import {
  DAY_SECONDS, DURATION_FORMAT, END_AFTER_START, NOTHING_LEFT, OVER_24H, REASON_REQUIRED, instantOf,
  overlapLine, reasonOf, trimOther, trimThis,
} from '@/lib/timeclock/entry-rules'
import { changesBetween } from '@/lib/timeclock/history'
import { addDays, isSent, lockedMessage, periodLabel } from '@/lib/timeclock/periods'
import { loadRouteSettings, loadRoutes } from '@/lib/timeclock/pay-terms'
import { currentStep, stateOnSubmit } from '@/lib/timeclock/routing'
import { canAddFor, changeRight } from '@/lib/timeclock/scope'
import { limitRefusal } from '@/lib/timeclock/allowance-limit'
import type { ClockPanelData, EntriesData, Fail, HistoryData, OverlapInfo, Result, SubmitSummary } from '@/lib/timeclock/clocky-types'
import { closedRefusal } from '@/lib/timeclock/north-time-lock'
import { startOfPerson } from '@/lib/timeclock/waves-data'
import { entryStartGate, type StartRead } from '@/lib/timeclock/waves'

const NOT_SAVED = 'Not saved. Try again in a moment.'
const PREVIEW = 'View Stage is only a preview. Close it to change hours.'
const SIGN_IN = 'Sign in again to save.'
const NO_ACCESS = 'North Time is not open to your access.'
const NOT_YOURS = "That person's hours are not yours to change."
const GONE = 'That entry is not there any more.'
const PICK_JOB = 'Pick a job code.'
/** Request to add time is retired (owner, 5 November 2026): everyone adds their own hours. */
const CORRECTIONS_RETIRED = 'Request to add time is retired. Add your missing time yourself with Add time, with a reason.'
/** Whose limit a refusal names: nobody for one's own hours ("your"), else the person. */
const whose = (v: Viewer, personId: string, dir: { nameOf: (id: string) => string }) => (personId === v.personId ? null : dir.nameOf(personId))

const fail = (error: string, extra: Omit<Fail, 'ok' | 'error'> = {}): Fail => ({ ok: false, error, ...extra })
function notSaved(e: unknown): Fail {
  console.error('[clocky entries]', e instanceof Error ? e.message : e)
  return fail(NOT_SAVED)
}
const isFail = (x: unknown): x is Fail => !!x && typeof x === 'object' && (x as Fail).ok === false
const refresh = () => { revalidatePath('/clocky-hours'); revalidatePath('/hours') }

async function actor(key = 'clocky-hours'): Promise<Viewer | Fail> {
  if (await getViewAs()) return fail(PREVIEW)
  const closed = await closedRefusal(fail)
  if (closed) return closed
  const access = await writerAccess()
  if (!access) return fail(SIGN_IN)
  if (!access.can(key)) return fail(NO_ACCESS)
  return (await viewerFor(access)) ?? fail('Your login is not linked to anyone in the Directory.')
}

/**
 * The target person's North Time start (Company settings > North Time
 * rollout), read as the import reads it. A failed read comes back `unread`:
 * the gate then refuses (fails closed, audit 5 November 2026).
 */
async function startOfTarget(personId: string): Promise<StartRead> {
  let start: StartRead
  try {
    start = await startOfPerson(db(), personId)
  } catch (e) {
    console.error('[clocky entries] North Time start date:', e instanceof Error ? e.message : e)
    return { startsOn: null, noWave: false, unread: true }
  }
  // The current pay period's days before the start date, for someone with no TSheets hours
  // (owner, 26 November 2026). Unread, they stay closed: the gate as it was.
  const early = await loadEarlyFrom(personId, start.startsOn).catch(e => {
    console.error('[clocky entries] early days:', e instanceof Error ? e.message : e)
    return { earlyFrom: null }
  })
  return { ...start, earlyFrom: early.earlyFrom }
}

/** A TSheets entry fixed in North Time stays on its day (owner, 1 December 2026). */
const IMPORTED_STAYS = 'This entry came from TSheets, before your North Time start date. You can fix its times, fields and notes here, but it stays on its day.'
/** Deleted here, it would come back with the next import. */
const DELETE_IN_TSHEETS = 'This entry came from TSheets, before your North Time start date. Delete it in TSheets: it disappears here at the next import, within four hours. To fix it instead, use Edit.'

/**
 * Hours TSheets owns are not typed in here, by anyone (audit, 5 November
 * 2026): nothing for a person in no wave (migration 154) or with no start
 * date, and nothing dated before their start date. The import copies those
 * from TSheets, so an entry here would count them twice. `days` are the
 * entry's days; the sentence names the person when it is someone else's.
 */
async function startRefusal(v: Viewer, personId: string, dir: { nameOf: (id: string) => string }, days: readonly string[], start?: StartRead): Promise<Fail | null> {
  const s = start ?? await startOfTarget(personId)
  const why = entryStartGate(s, days, personId === v.personId ? null : dir.nameOf(personId))
  return why ? fail(why) : null
}

async function reader(key = 'clocky-hours'): Promise<Viewer | Fail> {
  const access = await loadAccess()
  if (!access.can(key)) return fail(NO_ACCESS)
  return (await viewerFor(access)) ?? fail('Your login is not linked to anyone in the Directory.')
}


// ── Reading ─────────────────────────────────────────────────────────────────

/** The list, the totals and Needs attention for a period and the viewer's scope (3A, 3D). */
export async function getEntries(query: EntriesQuery): Promise<Result<{ data: EntriesData }>> {
  const v = await reader()
  if (isFail(v)) return v
  try {
    return { ok: true, data: await loadEntries(v, query, new Date()) }
  } catch (e) {
    console.error('[clocky entries] list:', (e as Error).message)
    return fail('The entries could not be read. Try again in a moment.')
  }
}

/** An entry's history, newest first (3G). */
export async function getEntryHistory(input: { id: number }): Promise<Result<{ data: HistoryData }>> {
  const v = await reader()
  if (isFail(v)) return v
  try {
    const data = await entryHistory(v, Number(input.id), new Date())
    return data ? { ok: true, data } : fail(GONE)
  } catch (e) {
    console.error('[clocky entries] history:', (e as Error).message)
    return fail('The history could not be read. Try again in a moment.')
  }
}

/**
 * The saved combinations and recent choices of a person the viewer adds for:
 * the week grid's Add row on their week lists theirs, not the viewer's (owner,
 * 28 October 2026).
 */
export async function getChoicesFor(input: { personId: string }): Promise<Result<{ data: Pick<ClockPanelData, 'combinations' | 'recents'> }>> {
  const v = await reader()
  if (isFail(v)) return v
  try {
    const dir = await loadDirectory()
    const personId = String(input.personId ?? '')
    if (!dir.people.has(personId) || !canAddFor(v, dir.target(personId))) return fail(NOT_YOURS)
    return { ok: true, data: await loadChoicesFor(personId, dir.zoneOf(personId), new Date()) }
  } catch (e) {
    console.error('[clocky entries] choices:', (e as Error).message)
    return fail('Their combinations could not be read. Try again in a moment.')
  }
}

/** A time correction request's history (3G on a pending or denied correction row). */
export async function getCorrectionHistory(input: { id: number }): Promise<Result<{ data: HistoryData }>> {
  const v = await reader()
  if (isFail(v)) return v
  try {
    const data = await correctionHistory(v, Number(input.id), new Date())
    return data ? { ok: true, data } : fail('That request is not there any more.')
  } catch (e) {
    console.error('[clocky entries] request history:', (e as Error).message)
    return fail('The history could not be read. Try again in a moment.')
  }
}

/** The viewer's own period to submit (3H): the current one, or the one holding `start`. */
export async function getSubmitSummary(input: { start?: string } = {}): Promise<Result<{ data: SubmitSummary }>> {
  const v = await reader()
  if (isFail(v)) return v
  try {
    return { ok: true, data: await loadSubmitSummary(v, new Date(), input.start) }
  } catch (e) {
    console.error('[clocky entries] submit summary:', (e as Error).message)
    return fail('The period could not be read. Try again in a moment.')
  }
}

// ── Times as a form sends them ──────────────────────────────────────────────

export interface TimesInput {
  /** YYYY-MM-DD, in the entry owner's time zone. */
  date: string
  mode: 'range' | 'duration'
  /** "HH:MM" on a 24-hour clock, the owner's zone (15-minute steps; rounded anyway). */
  start?: string
  /** "HH:MM", or "now" to keep a running entry running. */
  end?: string
  /** "2h 30m", "2:30" or "2.5". */
  duration?: string
}

export interface EntryInput extends TimesInput {
  jobcodeId: number
  fields?: Record<string, string>
  notes?: string
  reason: string
  /** 3F: save anyway by trimming the other entry, or this one. */
  fix?: { otherId: number; trim: 'other' | 'this' }
}

type Span = { kind: 'range'; start: string; end: string | null } | { kind: 'duration'; seconds: number }

const hhmm = (t: string | undefined) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(t ?? '').trim())
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : null
}

function parseTimes(t: TimesInput, zone: string, now: Date, allowNow: boolean): Span | Fail {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(t.date ?? ''))) return fail('Pick a date.')
  if (t.mode === 'duration') {
    const raw = parseDuration(String(t.duration ?? ''))
    if (Number.isNaN(raw) || raw <= 0) return fail(DURATION_FORMAT)
    const seconds = roundSeconds(raw)
    if (seconds <= 0) return fail(DURATION_FORMAT)
    if (seconds > DAY_SECONDS) return fail(OVER_24H)
    return { kind: 'duration', seconds }
  }
  const s = hhmm(t.start)
  const startAt = s ? instantOf(t.date, s, zone) : null
  if (!startAt) return fail('Pick a start time.')
  const start = roundIso(startAt)
  if (t.end === 'now') {
    if (!allowNow) return fail('Pick an end time.')
    if (Date.parse(start) > now.getTime()) return fail('It cannot be later than now.')
    return { kind: 'range', start, end: null }
  }
  const e = hhmm(t.end)
  // An end of 12:00 AM is the midnight that closes the day, as the form reads it (formSpan).
  const endAt = e ? instantOf(e === '00:00' ? addDays(t.date, 1) : t.date, e, zone) : null
  if (!endAt) return fail('Pick an end time.')
  const end = roundIso(endAt)
  if (Date.parse(end) <= Date.parse(start)) return fail(END_AFTER_START)
  if (recordedSeconds(start, end) > DAY_SECONDS) return fail(OVER_24H)
  return { kind: 'range', start, end }
}

const overlapInfo = (o: Awaited<ReturnType<typeof overlapFor>>, catalog: Catalog): OverlapInfo | undefined =>
  o ? {
    entryId: o.other.row.id, name: catalog.jobs.get(o.other.row.jobcode_id ?? -1)?.short ?? '',
    start: o.other.row.started_at!, end: o.other.row.ended_at, sharedStart: o.start, sharedEnd: o.end,
  } : undefined

/**
 * The overlap check (3E's red line), and 3F's fix when one was chosen: trim
 * the other entry or this one (the span that comes back). Trimming the other
 * comes back as `trimOther`, which the caller runs, with the same reason, only
 * once its own write went through: a refused or failed save leaves the other
 * entry as it was. Never saves an overlap.
 */
async function resolveOverlap(
  v: Viewer, personId: string, span: { start: string; end: string | null }, exclude: number[],
  fix: EntryInput['fix'], reason: string, now: Date,
): Promise<{ start: string; end: string | null; trimOther?: () => Promise<void> } | Fail> {
  const c = db()
  const [catalog, dir] = await Promise.all([loadCatalog(), loadDirectory()])
  const zone = dir.zoneOf(personId)
  const o = await overlapFor(c, personId, span, exclude, now)
  if (!o) return span
  const seconds = recordedSeconds(span.start, span.end ?? roundIso(now))
  const refuse = (x: typeof o) => fail(overlapLine(seconds, x!, overlapInfo(x, catalog)!.name, zone), { overlap: overlapInfo(x, catalog) })
  if (!fix || Number(fix.otherId) !== o.other.row.id) return refuse(o)

  const other = o.other.row
  if (fix.trim === 'this') {
    if (!span.end) return refuse(o)
    const r = trimThis({ start: span.start, end: span.end }, { start: other.started_at!, end: other.ended_at ?? roundIso(now) })
    if (!r) return fail(NOTHING_LEFT)
    const again = await overlapFor(c, personId, r, exclude, now)
    return again ? refuse(again) : r
  }
  // Trim the other: it must be finished, open to the viewer, and not locked.
  if (!other.ended_at || !span.end) return refuse(o)
  if (changeRight(v, dir.target(personId)) === 'none') return fail(NOT_YOURS)
  const lock = lockOn([other.entry_date], (await loadSubmissions(c, [personId])).get(personId) ?? [], other.state)
  if (lock) return fail(lockedMessage(lock))
  const r = trimOther({ start: span.start, end: span.end }, { start: other.started_at!, end: other.ended_at })
  if (!r) return fail(NOTHING_LEFT)
  // Trimmed, the other no longer meets this span: anything else still would.
  const again = await overlapFor(c, personId, span, [...exclude, other.id], now)
  if (again) return refuse(again)
  return {
    ...span,
    trimOther: async () => {
      const at = new Date().toISOString()
      await rewriteSpan(c, other, r.start, r.end, zone, {
        edited_by: v.personId, edited_at: at, ...(other.source === 'tsheets' ? { changed_here_at: at } : {}),
      })
      await audit(c, [{
        entryId: other.id, action: 'trim', by: v.personId, reason,
        before: snapshot(other, catalog), after: snapshot({ ...other, started_at: r.start, ended_at: r.end, duration_seconds: recordedSeconds(r.start, r.end) }, catalog),
      }])
    },
  }
}

// ── Add, edit, delete (3E, 3F, 3I) ──────────────────────────────────────────

/** "Add time": everyone for themselves, Team Leaders for their teams, Admins and Super Admins for anyone, with a reason. */
export async function addTime(input: EntryInput & { personId: string }): Promise<Result<{ entryId: number; toast: string }>> {
  const v = await actor()
  if (isFail(v)) return v
  try {
    const now = new Date()
    const c = db()
    const [catalog, dir] = await Promise.all([loadCatalog(), loadDirectory()])
    const personId = String(input.personId ?? '')
    if (!dir.people.has(personId)) return fail(NOT_YOURS)
    if (!canAddFor(v, dir.target(personId))) return fail(NOT_YOURS)
    // No wave, no start date or an unread one: refused before anything else, whoever adds.
    const ntStart = await startOfTarget(personId)
    const notOn = await startRefusal(v, personId, dir, [], ntStart)
    if (notOn) return notOn
    const reason = reasonOf(input.reason)
    if (!reason) return fail(REASON_REQUIRED)
    const job = catalog.jobs.get(Number(input.jobcodeId))
    // Early days are recorded in the 2026 structure (early-window.ts): the switch moves back for them.
    if (!offeredOn(job, String(input.date ?? ''), switchFor(catalog.switchDate, ntStart.earlyFrom))) return fail(PICK_JOB)
    const f = cleanFields(input.fields, catalog, job)
    if ('error' in f) return fail(f.error)
    const zone = dir.zoneOf(personId)
    const times = parseTimes(input, zone, now, false)
    if (isFail(times)) return times
    // Not dated before the person's start date: TSheets keeps those hours.
    const before = await startRefusal(v, personId, dir, [input.date, ...(times.kind === 'range' ? [localDate(times.start, zone)] : [])], ntStart)
    if (before) return before

    const lock = lockOn([input.date], (await loadSubmissions(c, [personId])).get(personId) ?? [])
    if (lock) return fail(lockedMessage(lock))

    let start: string | null = null
    let end: string | null = null
    let seconds: number
    let trimOther: (() => Promise<void>) | undefined
    if (times.kind === 'range') {
      const r = await resolveOverlap(v, personId, { start: times.start, end: times.end }, [], input.fix, reason, now)
      if (isFail(r)) return r
      start = r.start
      end = r.end
      trimOther = r.trimOther
      seconds = recordedSeconds(start, end!)
    } else {
      seconds = times.seconds
    }
    const limit = await limitRefusal(personId, { add: [{ day: start ? localDate(start, zone) : input.date, seconds }] }, now, whose(v, personId, dir))
    if (limit) return fail(limit)
    const at = now.toISOString()
    const { data, error } = await c.from('tc_entries').insert({
      person_id: personId, jobcode_id: job.id, started_at: start, ended_at: end, duration_seconds: seconds,
      entry_date: start ? localDate(start, zone) : input.date, kind: start ? 'clock' : 'manual', state: 'open', source: 'portal',
      fields: f.fields, notes: cleanNotes(input.notes), created_by: v.personId,
      ...(personId !== v.personId ? { edited_by: v.personId, edited_at: at } : {}),
    }).select('*').single()
    if (error) return notSaved(error)
    const e = data as EntryRow
    await trimOther?.()
    await audit(c, [{ entryId: e.id, action: 'add', by: v.personId, reason, after: snapshot(e, catalog) }])
    refresh()
    return { ok: true, entryId: e.id, toast: `Added ${formatDuration(seconds)} on ${dayLabel(e.entry_date)}.` }
  } catch (e) {
    return notSaved(e)
  }
}

/**
 * "Edit entry", with a reason. Editing an automatic
 * stop that was not confirmed confirms it. A running entry stays running
 * (end "now").
 */
export async function editEntry(input: EntryInput & { id: number }): Promise<Result<{ entryId: number; changes: number; toast: string }>> {
  const v = await actor()
  if (isFail(v)) return v
  try {
    const now = new Date()
    const c = db()
    const [catalog, dir] = await Promise.all([loadCatalog(), loadDirectory()])
    const e = await loadEntry(c, Number(input.id))
    if (!e) return fail(GONE)
    if (e.kind === 'absence') return fail('Time off changes through its request.')
    if (changeRight(v, dir.target(e.person_id)) === 'none') return fail(NOT_YOURS)
    // One's own hours from before the start date (or in no wave) are TSheets': not added or moved here.
    // Team Leaders, Admins and Super Admins keep their rights on others' entries.
    // An entry that came from TSheets may be fixed here on its own day (Justus and Joy, owner,
    // 1 December 2026): the edit is marked changed_here_at, so the import never overwrites it,
    // and nothing is counted twice. Moving it to another day, adding or deleting stays TSheets'.
    const eStart = await startOfTarget(e.person_id)
    // Only once they are on North Time: someone still recording in TSheets keeps fixing there.
    const onNorthTime = !eStart.unread && !eStart.noWave && !!eStart.startsOn
    const fixesImported = onNorthTime && e.source === 'tsheets' && String(input.date ?? e.entry_date) === e.entry_date
    const own = e.person_id === v.personId && !fixesImported ? await startRefusal(v, e.person_id, dir, [e.entry_date, String(input.date ?? e.entry_date)], eStart) : null
    if (own) return own
    const switchDate = switchFor(catalog.switchDate, eStart.earlyFrom)
    const reason = reasonOf(input.reason)
    if (!reason) return fail(REASON_REQUIRED)
    const zone = dir.zoneOf(e.person_id)
    const running = e.ended_at === null && e.kind === 'clock' && !!e.started_at

    const subs = (await loadSubmissions(c, [e.person_id])).get(e.person_id) ?? []
    const lock = lockOn([e.entry_date, input.date], subs, e.state)
    if (lock) return fail(lockedMessage(lock))

    const jobId = Number(input.jobcodeId)
    const job = catalog.jobs.get(jobId)
    const day = String(input.date ?? e.entry_date)
    // Its own job stays even if no longer offered (an old imported entry), but not moved to a day
    // of the other structure: a TSheets job is not recorded from the switch date, nor a 2026 project before it.
    const sameJob = jobId === e.jobcode_id
    if (!job || (sameJob ? day !== e.entry_date && job.structure !== structureOn(day, switchDate) : !offeredOn(job, day, switchDate))) return fail(PICK_JOB)
    const current = (e.fields ?? {}) as Record<string, string>
    const f = cleanFields(input.fields, catalog, job, current)
    if ('error' in f) return fail(f.error)

    const times = parseTimes(input, zone, now, running)
    if (isFail(times)) return times
    if (running && (times.kind !== 'range' || times.end !== null)) return fail('Clock out first. Your clock is running.')

    const after = times.kind === 'range'
      ? { start: times.start, end: times.end, seconds: times.end ? recordedSeconds(times.start, times.end) : 0 }
      : { start: null, end: null, seconds: times.seconds }

    let start = after.start
    let end = after.end
    let trimOther: (() => Promise<void>) | undefined
    if (times.kind === 'range') {
      const r = await resolveOverlap(v, e.person_id, { start: times.start, end: times.end }, [e.id], input.fix, reason, now)
      if (isFail(r)) return r
      start = r.start
      end = r.end
      trimOther = r.trimOther
    }
    // A TSheets entry fixed here keeps its day (see above): the times may change, the day may not.
    if (fixesImported && e.person_id === v.personId && (start ? localDate(start, zone) : input.date) !== e.entry_date) {
      return fail(IMPORTED_STAYS)
    }
    const next: Partial<EntryRow> = {
      started_at: start,
      ended_at: end,
      duration_seconds: start && end ? recordedSeconds(start, end) : start ? 0 : after.seconds,
      entry_date: start ? localDate(start, zone) : input.date,
      jobcode_id: job.id,
      fields: f.fields,
      notes: cleanNotes(input.notes),
      kind: start ? 'clock' : 'manual',
      // A start or end moved by hand: the timer follows the edited time, not the old tap.
      ...tapsAfterEdit(e, start, end),
    }
    // Both structures' fields: a change of a 2026 project's Activity alone is a change, and it is saved.
    const changes = changesBetween(snapshot(e, catalog), snapshot({ ...e, ...next }, catalog), [catalog.keys, catalog.keys2026], zone)
    if (!changes.length) {
      // This entry stays, but the other was picked to give way: that still happens.
      if (trimOther) { await trimOther(); refresh() }
      return { ok: true, entryId: e.id, changes: 0, toast: 'Saved. Nothing changed.' }
    }
    // Longer, or moved to another week or month: not past the person's allowance.
    const counts = start && !end ? runningSeconds(start, now) : next.duration_seconds!
    const limit = await limitRefusal(e.person_id, { add: [{ day: next.entry_date!, seconds: counts }], exclude: [e.id] }, now, whose(v, e.person_id, dir))
    if (limit) return fail(limit)

    const at = now.toISOString()
    const confirm = e.auto_stopped_at && !e.end_confirmed_at ? { end_confirmed_at: at, end_confirmed_by: v.personId } : {}
    const { error } = await c.from('tc_entries').update({
      ...next, updated_at: at, edited_by: v.personId, edited_at: at, ...confirm,
      ...(e.source === 'tsheets' ? { changed_here_at: at } : {}),
    }).eq('id', e.id)
    if (error) return error.code === '23505' ? fail('You are already clocked in. Stop that one first.') : notSaved(error)
    await trimOther?.()
    if ('end_confirmed_at' in confirm) {
      await c.from('tc_safety_events').update({ confirmed_end_at: end, confirmed_at: at }).eq('entry_id', e.id).eq('kind', 'auto_stop')
    }
    await audit(c, [{ entryId: e.id, action: 'edit', by: v.personId, reason, before: snapshot(e, catalog), after: snapshot({ ...e, ...next }, catalog) }])
    refresh()
    const n = changes.length
    return { ok: true, entryId: e.id, changes: n, toast: `Saved. ${n} change${n > 1 ? 's' : ''} kept in the history.` }
  } catch (e) {
    return notSaved(e)
  }
}

/** "Delete this entry?" with a reason (3I), kept in the trail with the entry as it was. */
export async function deleteEntry(input: { id: number; reason: string }): Promise<Result<{ toast: string }>> {
  const v = await actor()
  if (isFail(v)) return v
  try {
    const c = db()
    const [catalog, dir] = await Promise.all([loadCatalog(), loadDirectory()])
    const e = await loadEntry(c, Number(input.id))
    if (!e) return fail(GONE)
    if (e.kind === 'absence') return fail('Time off changes through its request.')
    if (changeRight(v, dir.target(e.person_id)) === 'none') return fail(NOT_YOURS)
    // One's own entry from before the start date (or in no wave) is TSheets': not deleted here. Others keep their rights.
    // A deleted TSheets entry would come back with the next import: it is deleted in TSheets.
    const own = e.person_id === v.personId ? await startRefusal(v, e.person_id, dir, [e.entry_date]) : null
    if (own) return e.source === 'tsheets' ? fail(DELETE_IN_TSHEETS) : own
    const reason = reasonOf(input.reason)
    if (!reason) return fail(REASON_REQUIRED)
    const lock = lockOn([e.entry_date], (await loadSubmissions(c, [e.person_id])).get(e.person_id) ?? [], e.state)
    if (lock) return fail(lockedMessage(lock))
    const { error, count } = await c.from('tc_entries').delete({ count: 'exact' }).eq('id', e.id)
    if (error) return notSaved(error)
    if (!count) return fail(GONE)
    await audit(c, [{ entryId: null, action: 'delete', by: v.personId, reason, before: { ...snapshot(e, catalog), id: e.id, person_id: e.person_id } }])
    refresh()
    return { ok: true, toast: 'Entry deleted. The reason is kept in the change log.' }
  } catch (e) {
    return notSaved(e)
  }
}

// ── The week grid (3B) ──────────────────────────────────────────────────────

export interface GridRowInput {
  jobcodeId: number
  /** The row's fields (Activity names the row with the job). */
  fields?: Record<string, string>
  /** YYYY-MM-DD -> what was typed ("2:30", "2.5", "" to clear). Only the cells changed. */
  cells: Record<string, string>
}

/**
 * Save the hours typed in the week grid (leaders, for the people they manage),
 * with a reason. A cell is a duration-only entry for its row (job and
 * Activity) and day, rounded to the quarter hour; saving a cell replaces what
 * the grid saved there before. Cells with clocked entries, imported ones and
 * locked days cannot be typed into; no day may pass 24 hours.
 */
export async function saveWeekGrid(input: { personId: string; weekStart: string; rows: GridRowInput[]; reason: string }): Promise<Result<{ weekSeconds: number; toast: string }>> {
  // The Week grid tab (ck-grid) as well as Time entries.
  const v = await actor('ck-grid')
  if (isFail(v)) return v
  if (!v.can('clocky-hours')) return fail(NO_ACCESS)
  try {
    const now = new Date()
    const c = db()
    const [catalog, dir] = await Promise.all([loadCatalog(), loadDirectory()])
    const personId = String(input.personId ?? '')
    if (!dir.people.has(personId)) return fail(NOT_YOURS)
    if (!canAddFor(v, dir.target(personId))) return fail(NOT_YOURS)
    // No wave, no start date or an unread one: no cell is saved, whoever types it.
    const ntStart = await startOfTarget(personId)
    const notOn = await startRefusal(v, personId, dir, [], ntStart)
    if (notOn) return notOn
    const reason = reasonOf(input.reason)
    if (!reason) return fail(REASON_REQUIRED)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input.weekStart ?? ''))) return fail('Pick a week.')
    const days = Array.from({ length: 7 }, (_, i) => addDays(input.weekStart, i))
    const { data, error } = await c.from('tc_entries').select('*').eq('person_id', personId).gte('entry_date', days[0]).lte('entry_date', days[6])
    if (error) return notSaved(error)
    const week = (data ?? []) as EntryRow[]
    const subs = (await loadSubmissions(c, [personId])).get(personId) ?? []
    // A row is its job and Activity, as the grid shows it: a 2026 project's Activity is its own field.
    const keyOf = (jobcode: number | null, fields: Record<string, string>) => {
      const k = keysOfJob(catalog, catalog.jobs.get(jobcode ?? -1))
      return `${jobcode}|${k.activity ? fields[k.activity] ?? '' : ''}`
    }
    const gridOwned = (e: EntryRow) => e.kind === 'manual' && e.source === 'portal' && !e.manual_batch

    type Change = { day: string; key: string; seconds: number; jobcodeId: number; fields: Record<string, string>; replace: EntryRow[] }
    const changes: Change[] = []
    for (const row of input.rows ?? []) {
      const job = catalog.jobs.get(Number(row.jobcodeId))
      if (!job) return fail(PICK_JOB)
      // A row's fields come from an entry of the week (or a combination): values it already carries stay valid.
      const typedKey = keyOf(job.id, (row.fields ?? {}) as Record<string, string>)
      const source = week.find(e => keyOf(e.jobcode_id, (e.fields ?? {}) as Record<string, string>) === typedKey)
      const f = cleanFields(row.fields, catalog, job, (source?.fields ?? {}) as Record<string, string>)
      if ('error' in f) return fail(f.error)
      const key = keyOf(job.id, f.fields)
      // "Other" and "Meeting: Other" ask for Notes, and a grid cell has none (audit, 29 October 2026).
      const actKey = keysOfJob(catalog, job).activity
      const needsNotes = activityNeedsNotes(actKey ? f.fields[actKey] ?? '' : '')
      for (const [day, typed] of Object.entries(row.cells ?? {})) {
        if (!days.includes(day)) continue
        const raw = parseDuration(String(typed ?? ''))
        if (Number.isNaN(raw)) return fail(`Use "2:30" or "2.5" in ${weekdayShort(day)}.`)
        const seconds = roundSeconds(raw)
        const here = week.filter(e => e.entry_date === day && keyOf(e.jobcode_id, (e.fields ?? {}) as Record<string, string>) === key)
        const mine = here.filter(gridOwned)
        if (mine.reduce((s, e) => s + e.duration_seconds, 0) === seconds) continue
        // A changed cell before the start date is refused, duration-only as it is: TSheets keeps that day.
        const before = await startRefusal(v, personId, dir, [day], ntStart)
        if (before) return before
        if (here.some(e => !gridOwned(e))) {
          return fail('Cells with a clock come from clocked entries; change those in the List or the Day timeline.')
        }
        const lock = lockOn([day], subs, null)
        if (lock || mine.some(e => lockOn([day], subs, e.state))) return fail(lockedMessage(lock ?? { start: day, end: day }))
        if (seconds > 0 && !offeredOn(job, day, switchFor(catalog.switchDate, ntStart.earlyFrom))) return fail(PICK_JOB)
        if (seconds > 0 && needsNotes) return fail(`${actKey ? f.fields[actKey] : 'This Activity'} asks for Notes, which the grid has no place for. Add that time with Add time.`)
        changes.push({ day, key, seconds, jobcodeId: job.id, fields: f.fields, replace: mine })
      }
    }
    // No day over 24 hours, counting everything else already there.
    for (const day of days) {
      const replaced = new Set(changes.filter(ch => ch.day === day).flatMap(ch => ch.replace.map(e => e.id)))
      const total = week.filter(e => e.entry_date === day && !replaced.has(e.id) && e.kind !== 'absence').reduce((s, e) => s + e.duration_seconds, 0)
        + changes.filter(ch => ch.day === day).reduce((s, ch) => s + ch.seconds, 0)
      if (total > DAY_SECONDS) return fail(`More than 24 hours on ${weekdayShort(day)}. A day has 24 hours; fix the cells in red.`)
    }
    // Not past the person's allowance, in each week or month the cells fall in.
    const limit = await limitRefusal(personId, { add: changes.map(ch => ({ day: ch.day, seconds: ch.seconds })), exclude: changes.flatMap(ch => ch.replace.map(e => e.id)) }, now, whose(v, personId, dir))
    if (limit) return fail(limit)

    const at = now.toISOString()
    for (const ch of changes) {
      if (ch.replace.length) {
        const { error: delErr } = await c.from('tc_entries').delete().in('id', ch.replace.map(e => e.id))
        if (delErr) return notSaved(delErr)
        await audit(c, ch.replace.map(e => ({ entryId: null, action: 'delete', by: v.personId, reason, before: { ...snapshot(e, catalog), id: e.id, person_id: e.person_id } })))
      }
      if (ch.seconds > 0) {
        const { data: ins, error: insErr } = await c.from('tc_entries').insert({
          person_id: personId, jobcode_id: ch.jobcodeId, started_at: null, ended_at: null, duration_seconds: ch.seconds,
          entry_date: ch.day, kind: 'manual', state: 'open', source: 'portal', fields: ch.fields, created_by: v.personId,
          ...(personId !== v.personId ? { edited_by: v.personId, edited_at: at } : {}),
        }).select('*').single()
        if (insErr) return notSaved(insErr)
        await audit(c, [{ entryId: (ins as EntryRow).id, action: 'grid', by: v.personId, reason, after: snapshot(ins as EntryRow, catalog) }])
      }
    }
    const { data: after } = await c.from('tc_entries').select('duration_seconds, kind, ended_at, started_at').eq('person_id', personId)
      .gte('entry_date', days[0]).lte('entry_date', days[6]).neq('kind', 'absence')
    const weekSeconds = ((after ?? []) as { duration_seconds: number }[]).reduce((s, e) => s + e.duration_seconds, 0)
    refresh()
    return { ok: true, weekSeconds, toast: `Saved. Week total ${formatDuration(weekSeconds)}.` }
  } catch (e) {
    return notSaved(e)
  }
}

// ── Request to add time (3K), retired ───────────────────────────────────────

/**
 * "Request to add time" is retired (owner, 5 November 2026): everyone adds
 * their own hours since 4 November 2026, with a reason kept in the history.
 * Kept only so a page opened before the change gets a sentence, not an error.
 * Requests already sent stay in the history; pending ones can still be
 * decided on Approvals (decideCorrection).
 */
export async function requestCorrection(input: { date: string; start: string; end: string; jobcodeId: number; fields?: Record<string, string>; notes?: string; reason: string }): Promise<Result<{ requestId: number; goesTo: string; toast: string }>> {
  void input
  const v = await actor()
  if (isFail(v)) return v
  return fail(CORRECTIONS_RETIRED)
}

// ── Submit and reopen (3H) ──────────────────────────────────────────────────

/**
 * Submit the viewer's own period (a month, or a pay period, by their cadence).
 * Refused while the clock is running in it, while anything needs attention,
 * when there is nothing in it, or when nobody could approve it. Its entries
 * lock with it.
 */
export async function submitPeriod(input: { start: string; end: string }): Promise<Result<{ toast: string; locked: number; invoiceId: number | null; sendInvoice: boolean }>> {
  const v = await actor()
  if (isFail(v)) return v
  try {
    const now = new Date()
    const c = db()
    const s = await loadSubmitSummary(v, now, input.start)
    if (s.start !== input.start || s.end !== input.end) return fail('That period has changed. Reload and try again.')
    if (s.running) return fail('Clock out first. Your clock is running.')
    if (s.state === 'approved' || s.state === 'recorded') return fail('That period is already approved.')
    if (isSent(s.state)) return fail('That period has already been sent.')
    if (s.attention.length) return fail('Fix the entries that need attention first.', { attention: s.attention })
    const { count } = await c.from('tc_entries').select('id', { count: 'exact', head: true })
      .eq('person_id', v.personId).gte('entry_date', s.start).lte('entry_date', s.end)
    if (!count) return fail('There is nothing logged in that period yet.')

    // Who decides (README_PART2 "Approval routing"); the Deputy Director's own is recorded.
    const [settings, routes] = await Promise.all([loadRouteSettings(), loadRoutes([v.personId])])
    const route = routes.get(v.personId)
    if (!route) return fail('Your login is not linked to anyone in the Directory.')
    const nextState = stateOnSubmit(route, settings)
    if (nextState === 'submitted' && !currentStep(route, settings, 'submitted', false)?.owner) {
      return fail('Nobody is set up to approve your hours yet, so this would go nowhere. Ask a Super Admin.')
    }
    const kind = s.kind
    const { data: found, error: findErr } = await c.from('tc_periods').select('id').eq('start_date', s.start).eq('end_date', s.end).maybeSingle()
    if (findErr) return notSaved(findErr)
    let periodId = (found as { id: number } | null)?.id
    if (!periodId) {
      const { data: made, error: makeErr } = await c.from('tc_periods').insert({ start_date: s.start, end_date: s.end, kind }).select('id').single()
      if (makeErr) return notSaved(makeErr)
      periodId = (made as { id: number }).id
    }
    const at = now.toISOString()
    const { data: sub, error: subErr } = await c.from('tc_submissions').select('id, state').eq('person_id', v.personId).eq('period_id', periodId).maybeSingle()
    if (subErr) return notSaved(subErr)
    const row = sub as { id: number; state: string } | null
    let sentId = row?.id ?? 0
    const fresh = { state: nextState, submitted_at: at, approved_at: null, approved_by: null, hours_approved_at: null, hours_approved_by: null, note: null }
    if (row) {
      // Sent again after a return: the last decision and its reason go.
      const { data: moved, error } = await c.from('tc_submissions').update(fresh).eq('id', row.id).in('state', ['draft', 'returned']).select('id')
      if (error) return notSaved(error)
      // Sent or approved in another tab since the summary was read: nothing changed here.
      if (!moved?.length) return fail('That period has already been sent. Reload to see where it stands.')
    } else {
      const { data: made, error } = await c.from('tc_submissions').insert({ person_id: v.personId, period_id: periodId, ...fresh }).select('id').single()
      if (error) return notSaved(error)
      sentId = (made as { id: number }).id
    }

    // The contractor sends their own invoice for it (leadership, 4 November 2026): the
    // portal no longer makes one. One sent back before stays with them to send again.
    const invoiceId: number | null = null
    const sendsInvoice = route.isContractor && route.paysAs !== 'fixed_no_timesheet' && nextState === 'submitted'

    // The portal's own rows freeze with it (imported ones keep QuickBooks Time's state).
    await c.from('tc_entries').update({ state: nextState === 'recorded' ? 'approved' : 'submitted', updated_at: at })
      .eq('person_id', v.personId).eq('state', 'open').eq('source', 'portal').gte('entry_date', s.start).lte('entry_date', s.end)
    await c.from('tc_approval_events').insert({ submission_id: sentId, invoice_id: invoiceId, step: 'submit', action: nextState === 'recorded' ? 'record' : 'submit', by_person: v.personId, at })
    // Whoever decides first hears of it.
    const owner = currentStep(route, settings, nextState, false)?.owner
    if (owner) await announceTimesheetSubmitted({ submissionId: sentId, sentAt: at, personId: v.personId, to: [owner], period: periodLabel(s).full, seconds: s.totalSeconds })
    refresh()
    const what = nextState === 'recorded' ? 'recorded' : 'submitted'
    // A contractor is sent on to their invoice; an employee hears where the hours go.
    const toast = sendsInvoice ? `${s.label} ${what}. Now send your invoice for it.`
      : s.block?.kind === 'payroll' && nextState !== 'recorded' ? `${s.label} submitted. Your payroll summary goes to Finance for payroll when it is approved.`
        : `${s.label} ${what}. ${count} entries are now locked.`
    return { ok: true, locked: count, invoiceId, sendInvoice: sendsInvoice, toast }
  } catch (e) {
    return notSaved(e)
  }
}

