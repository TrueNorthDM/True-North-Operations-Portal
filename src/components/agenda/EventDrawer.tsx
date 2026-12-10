'use client'

/**
 * The New event drawer (owner, 30 October 2026; the approved mockup "Agenda
 * Google Calendar", section 1): a right-side drawer, half the screen, below the
 * top bar; full screen on a phone. Big title, Type and When, the date and time
 * in Washington DC with the person's own time beside it, Online or In person,
 * Who it's for (Guests, Teams or True North, everyone invited for real), a
 * description, and Send from (the creator's own Google account). "Find a time"
 * opens the panel beside it (FindTimePanel). A Schedule change (10 December
 * 2026) asks what changes and its details instead of who is invited.
 */

import { TimeField } from '@/components/ui/TimeField'
import { DATE_FIELD_CLASS, INPUT, SELECT_FIELD, TEXTAREA, CHECKBOX } from '@/lib/ui/fields'
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { CloseButton, Icon, Modal, MODAL_TITLE } from '@/components/clocky/entries/ui'
import { Select } from '@/components/ui/Select'
import { GoogleIcon } from '@/components/ui/GoogleIcon'
import { failText } from '@/lib/ui/action-error'
import type { DrawerSetup } from '@/lib/agenda/drawer-data'
import { TYPE_ICON, TYPE_LOOK, type Answer, type DrawerEdit } from '@/lib/agenda/model'
import { GROUPS, TYPES, typeOf, type Audience, type DrawerInput, type EventType, type When } from '@/lib/agenda/event-rules'
import { clockLabel, DC, instantOf, localOf } from '@/lib/agenda/time'
import { autoTitle, HOURS, hoursIn, reasonsFor, whensFor, type ChangeHours, type ChangeReason } from '@/lib/agenda/schedule-change'
import { zoneOptions } from '@/lib/notifications/zones'
import { FindTimePanel, type FindTimeApi } from './FindTimePanel'
import { RepeatField } from './RepeatField'
import { ScopeChoice } from './ScopeChoice'
import type { Repeat, Scope } from '@/lib/agenda/recurrence'
import { DateField } from '@/components/ui/DateField'
import { MODAL_BACKDROP } from '@/lib/ui/modal'
import { BTN } from '@/lib/ui/buttons'
import { Segmented } from '@/components/ui/Segmented'
import { FIELD_LABEL } from '@/lib/ui/type'

type Done = { ok: true; toast: string; id?: number } | { ok: false; error: string }
export interface DrawerApi {
  create(i: DrawerInput): Promise<Done>
  update(i: DrawerInput & { id: number; occurrence?: { day: string; scope: Scope } | null }): Promise<Done>
  remove(i: { id: number; occurrence?: { day: string; scope: Scope } | null }): Promise<Done>
  findTime: FindTimeApi
  /** The open card: the guests' answers as Google has them, and a guest's own Yes, No or Maybe. */
  answers?(i: { id: number }): Promise<{ ok: true; gone: boolean; answers: Record<string, Answer> } | { ok: false; error: string }>
  answer?(i: { id: number; answer: 'yes' | 'no' | 'maybe' }): Promise<Done>
}

const LBL = FIELD_LABEL
const OPT = 'normal-case tracking-normal font-sans font-semibold'
const LINK = 'border-0 bg-transparent p-0 cursor-pointer font-bold text-[13.5px] text-tn-teal hover:underline'
const SELECT = `${SELECT_FIELD} font-semibold tabular-nums`
const TIMES = Array.from({ length: 48 }, (_, i) => i * 30).map(m => ({ value: String(m), label: clockLabel(m) }))
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const fdate = (iso: string, year = false) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' })
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
const ZONES = zoneOptions()

interface Guest { personId: string | null; email: string }

function DayField({ label, value, min, onChange }: { label: string; value: string; min?: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-2 min-w-0 flex-1 basis-[150px]">
      <span className={LBL}>{label}</span>
      <DateField value={value} min={min} onChange={v => v && onChange(v)} ariaLabel={label} className={DATE_FIELD_CLASS} />
    </div>
  )
}

/** A New event draft kept while its author connects Zoom (this tab only). */
export const DRAFT_KEY = 'tn_event_draft'

export function EventDrawer({ setup, editing, preset, note, free = false, today, api, onClose, onDone }: {
  setup: DrawerSetup
  editing?: DrawerEdit | null
  /** A new event opened already filled in (the annual review's meeting and check-in). */
  preset?: Partial<Omit<DrawerEdit, 'id' | 'occurrence'>> | null
  /** The preset's slot is free for everyone in it (a review booking): said under Find a time. */
  free?: boolean
  /** A line at the top saying where it was booked from. */
  note?: string
  today: string
  api: DrawerApi
  onClose: () => void
  /** `id`: the event just made, for a page that links to it. */
  onDone: (toast: string, id?: number) => void
}) {
  const start = editing ?? null
  const seed = start ?? preset ?? null
  const firstType = seed?.type ?? setup.types[0]
  const [title, setTitle] = useState(seed?.title ?? '')
  const [type, setTypeRaw] = useState<EventType>(firstType)
  const [when, setWhen] = useState<When>(seed?.when ?? typeOf(firstType).when)
  const [date, setDate] = useState(seed?.date ?? today)
  const [end, setEnd] = useState(seed?.end && seed.end > (seed?.date ?? today) ? seed.end : addDays(seed?.date ?? today, 2))
  // A new event starts at the current hour in DC and lasts an hour: at 2:27 PM,
  // 2:00 to 3:00 PM (owner, 31 October 2026).
  const [hour] = useState(() => Math.floor(localOf(Date.now(), DC).minutes / 60) * 60)
  const [from, setFrom] = useState(seed?.from ?? hour)
  const [to, setTo] = useState(seed?.to ?? hour + 60)
  const [how, setHow] = useState<'online' | 'in_person'>(seed?.how ?? 'online')
  // Google Meet or Zoom (owner, 12 November 2026): the event's own when it has one, else the person's default.
  const [via, setVia] = useState<'meet' | 'zoom'>(seed?.via ?? setup.zoom.preferred)
  // An event already on Zoom keeps its link whoever edits it; a new Zoom meeting needs the editor's own Zoom.
  const zoomNeedsConnect = via === 'zoom' && !setup.zoom.connected && !(start && start.via === 'zoom')
  const [place, setPlace] = useState(seed?.place ?? '')
  const [audience, setAudience] = useState<Audience>(seed?.audience && setup.audiences.includes(seed.audience) ? seed.audience : 'guests')
  const [teams, setTeams] = useState<string[]>(seed?.teams ?? [])
  const [guests, setGuests] = useState<Guest[]>(seed?.guests ?? [])
  const [also, setAlso] = useState(false)
  const [client, setClient] = useState(seed?.client ?? '')
  const [desc, setDesc] = useState(seed?.description ?? '')
  const [showDesc, setShowDesc] = useState(!!seed?.description)
  // One account of their own is picked for them; the team calendar is only ever chosen on purpose.
  const own = setup.accounts.filter(a => !a.team)
  const [account, setAccount] = useState<number | null>(seed?.accountId ?? (own.length === 1 ? own[0].id : null))
  // A Schedule change (10 December 2026): what changes, and its details.
  const ch = seed?.change ?? null
  const [reason, setReasonRaw] = useState<ChangeReason>(ch?.reason ?? 'travel')
  const [where, setWhere] = useState(ch?.place ?? '')
  const [zone, setZoneRaw] = useState(ch?.zone ?? '')
  const [zoneFrom, setZoneFrom] = useState<number | null>(ch?.zoneFrom ?? null)
  const [zoneTo, setZoneTo] = useState<number | null>(ch?.zoneTo ?? null)
  const [hours, setHours] = useState<ChangeHours>(ch?.hours ?? 'makeup')
  // The title follows what changes while it is the one the drawer wrote ("Taylor Brooks: Traveling (working)").
  const [auto, setAuto] = useState<string | null>(() => (ch ? `${setup.me.name}: ${autoTitle({ reason: ch.reason, zone: ch.zone, from: seed?.from, to: seed?.to })}` : null))
  const retitle = (c: Parameters<typeof autoTitle>[0]) => {
    const next = `${setup.me.name}: ${autoTitle(c)}`
    if (!title.trim() || title === auto) setTitle(next)
    setAuto(next)
  }
  const [typeOpen, setTypeOpen] = useState(false)
  const [teamOpen, setTeamOpen] = useState(false)
  const [q, setQ] = useState('')
  const [gErr, setGErr] = useState('')
  const [fromErr, setFromErr] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [finding, setFinding] = useState(false)
  const [asking, setAsking] = useState(false)
  const [repeat, setRepeat] = useState<Repeat | null>(start?.repeat ?? preset?.repeat ?? null)
  // One occurrence of a series: Save and Delete first ask which ones.
  const [scopeFor, setScopeFor] = useState<'save' | 'delete' | null>(null)

  // The guest's first name, when the drawer came from a review on a free slot.
  const bothFree = preset?.guests?.length === 1 ? (setup.people.find(p => p.personId === preset.guests![0].personId)?.name.split(' ')[0] ?? null) : null
  const t = typeOf(type)
  const word = t.label.toLowerCase()
  // A Reminder (owner, 8 November 2026): a note on the calendar, no time, nobody invited, no account to send from.
  const reminder = type === 'reminder', block = type === 'block', schedule = type === 'schedule'
  // Reminder, Block time and Schedule change invite nobody. A Reminder picks who sees it and takes no account; Block time may name its own
  // account or stay in the portal; a Schedule change is seen by everyone and goes on the team calendar (10 December 2026).
  const noInvites = reminder || block || schedule
  // Zoom was chosen for an online meeting but cannot make one yet: the banner says why and Save waits.
  const zoomBlocked = zoomNeedsConnect && t.meet && how === 'online' && when === 'time'
  const accountRequired = !noInvites
  const setType = (x: EventType) => {
    setTypeRaw(x); setWhen(x === 'schedule' ? whensFor(reason).includes('range') ? 'range' : 'time' : typeOf(x).when); setTypeOpen(false)
    if (x === 'block') setAudience('guests')
    if (x === 'schedule') retitle({ reason, zone, from, to })
  }
  const setReason = (r: ChangeReason) => {
    setReasonRaw(r)
    const ok = whensFor(r)
    if (!ok.includes(when)) setWhen(ok.includes('range') ? 'range' : ok[0])
    retitle({ reason: r, zone, from, to })
  }
  const setZone = (z: string) => { setZoneRaw(z); retitle({ reason, zone: z, from, to }) }
  // A part of a day's title says its hours: it follows From and To.
  const setSpan = (f: number, t: number) => { setFrom(f); setTo(t); if (schedule) retitle({ reason, zone, from: f, to: t }) }
  const nameOf = useMemo(() => new Map([...setup.people.map(p => [p.personId, p.name] as const), [setup.me.id, `${setup.me.name} (you)`] as const]), [setup.people, setup.me])
  const teamPeople = (ids: string[]) => setup.people.filter(p => p.teamIds.some(x => ids.includes(x)))
  const covered = (g: Guest) => !!g.personId && (audience === 'all' || (audience === 'teams' && teamPeople(teams).some(p => p.personId === g.personId)))
  const shownGuests = guests.filter(g => !covered(g))
  const base = audience === 'all' ? setup.allCount : audience === 'teams' ? new Set(teamPeople(teams).map(p => p.personId)).size : 0
  const count = base + shownGuests.length

  // Washington time, and the person's own beside it.
  const startMs = instantOf(date, from, DC), endMs = instantOf(date, to, DC)
  const mine = (ms: number) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: setup.me.zone })
  const myDay = localOf(startMs, setup.me.zone).date

  const suggestions = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return []
    const out: { key: string; label: string; sub: string; tag: string; guest?: Guest; team?: string; disabled?: boolean }[] = []
    if (audience === 'teams') for (const tm of setup.teams) if (!teams.includes(tm.id) && tm.name.toLowerCase().includes(s)) out.push({ key: `t:${tm.id}`, label: `Everyone in ${tm.name}`, sub: `adds ${tm.count} people`, tag: 'Team', team: tm.id })
    for (const p of setup.people) {
      if (!(p.name.toLowerCase().split(/\s+/).some(w => w.startsWith(s)) || p.name.toLowerCase().startsWith(s) || p.emails.some(e => e.email.startsWith(s)))) continue
      for (const e of p.emails) {
        if (guests.some(g => g.email === e.email)) continue
        const inTeam = (audience === 'all' || (audience === 'teams' && p.teamIds.some(x => teams.includes(x)))) && e.tag === 'Work'
        out.push({ key: `p:${e.email}`, label: p.name, sub: e.email, tag: inTeam ? (audience === 'all' ? 'Already in True North' : 'Already in a team') : e.tag, guest: { personId: p.personId, email: e.email }, disabled: inTeam })
      }
    }
    // The creator, at their other addresses: never the one the event is sent from.
    const sendingFrom = setup.accounts.find(a => a.id === account)?.email.toLowerCase()
    if (setup.me.name.toLowerCase().split(/\s+/).some(w => w.startsWith(s)) || setup.me.emails.some(e => e.email.startsWith(s))) {
      for (const e of setup.me.emails) {
        if (e.email.toLowerCase() === sendingFrom || guests.some(g => g.email === e.email)) continue
        out.push({ key: `p:${e.email}`, label: `${setup.me.name} (you)`, sub: e.email, tag: e.tag, guest: { personId: setup.me.id, email: e.email } })
      }
    }
    if (EMAIL.test(s) && !setup.people.some(p => p.emails.some(e => e.email === s)) && !setup.me.emails.some(e => e.email === s) && !guests.some(g => g.email === s)) out.push({ key: `x:${s}`, label: `Invite ${s}`, sub: 'Not in the Directory', tag: 'External', guest: { personId: null, email: s } })
    return out.slice(0, 12)
  }, [q, setup, guests, audience, teams, account])

  const pick = (x: (typeof suggestions)[number]) => {
    if (x.disabled) return
    if (x.team) setTeams(ts => [...ts, x.team!])
    else if (x.guest) setGuests(gs => [...gs, x.guest!])
    setQ(''); setGErr('')
  }
  const addTyped = () => {
    const s = q.trim().toLowerCase()
    const first = suggestions.find(x => !x.disabled)
    if (first) { pick(first); return }
    if (s) setGErr(EMAIL.test(s) ? 'That email is already on the meeting.' : 'Type a name from the team, or a full email address.')
  }

  // Connect Zoom leaves the page: what was typed waits in this tab and comes back with the drawer (AgendaView).
  const keepDraft = () => {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ title, type, when, date, end, from, to, how, via: 'zoom', place, audience, teams, guests, client, description: desc, accountId: account, repeat }))
    } catch { /* no storage: the drawer opens empty, on Zoom */ }
  }
  const input = (): DrawerInput => ({
    type, when, title, date, end: when === 'range' ? end : undefined, from: when === 'time' ? from : undefined, to: when === 'time' ? to : undefined,
    how, via, place, audience, teams: audience === 'teams' ? teams : [], guests: noInvites ? [] : guests, client, description: desc, accountId: reminder || schedule ? null : account,
    repeat: when === 'range' ? null : repeat,
    change: schedule ? { reason, place: where, zone, zoneFrom, zoneTo, hours } : null,
  })
  const save = async (scope?: Scope) => {
    if (!account && accountRequired) { setFromErr(true); return }
    if (start?.occurrence && !scope) { setScopeFor('save'); return }
    setBusy(true); setError(null)
    try {
      const occurrence = start?.occurrence && scope ? { day: start.occurrence, scope } : null
      const r = start ? await api.update({ ...input(), id: start.id, occurrence }) : await api.create(input())
      if (r.ok) onDone(r.toast, 'id' in r ? r.id : undefined); else { setError(r.error); setScopeFor(null) }
    } catch (e) { setError(failText(e)) } finally { setBusy(false) }
  }
  const remove = async (scope?: Scope) => {
    if (!start) return
    setBusy(true); setError(null)
    try {
      const occurrence = start.occurrence && scope ? { day: start.occurrence, scope } : null
      const r = await api.remove({ id: start.id, occurrence })
      if (r.ok) onDone(r.toast); else { setError(r.error); setAsking(false); setScopeFor(null) }
    }
    catch (e) { setError(failText(e)) } finally { setBusy(false) }
  }

  const findIds = [...new Set([
    ...guests.filter(g => g.personId).map(g => g.personId as string),
    ...(audience === 'teams' ? teamPeople(teams).map(p => p.personId) : []),
    ...(audience === 'all' ? setup.people.map(p => p.personId) : []),
  ])]
  const externals = guests.filter(g => !g.personId).map(g => g.email)

  const typing = audience === 'guests' || also
  const tile = (x: EventType, attrs: { onClick?: () => void; on?: boolean; chev?: boolean; sub?: boolean }) => {
    const { bg, fg } = TYPE_LOOK[x], T = typeOf(x)
    return (
      <button type="button" onClick={attrs.onClick} aria-pressed={attrs.on}
        className={`w-full flex items-center gap-2.5 text-left rounded-[12px] px-3 py-2 cursor-pointer bg-white ${attrs.on ? 'border-2 border-tn-primary bg-[#f5f7fb]' : 'border border-[var(--panel-border)] hover:border-[#b7c0cc]'}`}>
        <span className="w-[30px] h-[30px] rounded-[9px] flex items-center justify-center flex-none" style={{ background: bg, color: fg }}><Icon d={TYPE_ICON[x]} size={15} width={2.2} /></span>
        <span className="flex-1 min-w-0 flex flex-col">
          <b className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink">{T.label}</b>
          {attrs.sub !== false && <small className="text-[11.5px] text-muted">{T.sub}</small>}
        </span>
        {attrs.chev && <Icon d="M6 9l6 6 6-6" size={14} color="#8593a4" width={2} />}
      </button>
    )
  }

  return createPortal(
    <>
      <div className={`fixed left-0 right-0 bottom-0 top-[var(--chrome-top)] z-[60] ${MODAL_BACKDROP}`} onMouseDown={onClose} />
      {finding && (
        <FindTimePanel api={api.findTime} personIds={findIds} externals={externals} names={nameOf} me={setup.me} date={date} from={from} to={to}
          onClose={() => setFinding(false)} onPick={(d, s) => { setWhen('time'); setDate(d); setTo(s + (to - from)); setFrom(s); setFinding(false) }} />
      )}
      <aside role="dialog" aria-modal="true" aria-label={start ? `Edit ${word}` : `New ${word}`}
        className="fixed right-0 bottom-0 top-[var(--chrome-top)] z-[61] w-full md:w-1/2 md:min-w-[520px] bg-white shadow-[-18px_0_40px_rgba(1,35,88,.18)] flex flex-col">
        <div className="flex-none flex items-center gap-3 px-5 md:px-7 pt-5 pb-3 bg-white">
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Add a title" maxLength={160} aria-label="Title"
            className="flex-1 min-w-0 border-0 border-b-2 border-[var(--panel-border)] focus:border-tn-teal bg-transparent outline-none py-1.5 font-(family-name:--font-display) font-black text-[20px] text-tn-ink" />
          <CloseButton onClick={onClose} />
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto [scrollbar-width:none] px-5 md:px-7 pb-6 flex flex-col gap-[22px]">
          {note && (
            <div className="flex items-start gap-2.5 rounded-[12px] bg-[#eaf4f4] px-3.5 py-2.5 text-[13px] leading-[1.5] text-[#12585a]">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="flex-none mt-0.5" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" /></svg>
              <p className="m-0">{note}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-3.5 items-end">
            <div className="flex flex-col gap-2 flex-1 basis-[230px] relative">
              <span className={LBL}>Type</span>
              {setup.types.length === 1 ? tile(type, { sub: true }) : tile(type, { onClick: () => setTypeOpen(o => !o), chev: true, sub: true })}
              {typeOpen && (
                // Three groups of three, one group a row (owner, 10 November 2026).
                <div className="absolute top-[calc(100%+6px)] left-0 z-10 w-[min(760px,calc(100vw-48px))] bg-white border border-[var(--panel-border)] rounded-[14px] shadow-[0_14px_34px_rgba(1,35,88,.18)] p-3 flex flex-col gap-2.5">
                  {GROUPS.map(g => {
                    const here = TYPES.filter(x => x.group === g.id && setup.types.includes(x.id))
                    return here.length ? (
                      <div key={g.id} className="flex flex-col gap-1.5">
                        <span className={`${LBL} px-0.5`}>{g.label}</span>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                          {here.map(x => <div key={x.id}>{tile(x.id, { onClick: () => setType(x.id), on: x.id === type })}</div>)}
                        </div>
                      </div>
                    ) : null
                  })}
                </div>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <span className={LBL}>When</span>
              <Segmented label="When" value={when} onChange={k => setWhen(k)}
                options={([{ key: 'time' as const, label: 'At a time' }, { key: 'day' as const, label: 'All day' }, { key: 'range' as const, label: 'A few days' }])
                  .filter(o => (schedule ? whensFor(reason).includes(o.key) : !(o.key === 'time' && reminder) && !(o.key === 'range' && block)))} />
            </div>
          </div>
          {schedule && (
            <div className="flex flex-col gap-2">
              <span className={LBL}>What changes</span>
              <div className="self-start max-w-full">
                <Segmented label="What changes" value={reason} onChange={k => setReason(k)} options={reasonsFor(setup.contractor).map(r => ({ key: r.id, label: r.label, tag: r.contractors ? <span className="ml-1 text-[11px] font-extrabold rounded-[5px] px-1.5 py-px bg-[#fbf1cf] text-[#8a6d1a]">contractors only</span> : undefined }))} />
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap gap-3.5">
              <DayField label={when === 'range' ? 'First day' : 'Date'} value={date} onChange={v => { setDate(v); if (end < v) setEnd(addDays(v, 2)) }} />
              {when === 'range' && <DayField label="Last day" value={end} min={date} onChange={setEnd} />}
              {when === 'time' && <>
                <label className="flex flex-col gap-2 flex-1 basis-[150px] min-w-0"><span className={LBL}>From · Washington DC</span>
                  {/* Typed or picked (owner, 9 November 2026). */}
                  <TimeField value={from} options={TIMES.map(t => ({ value: Number(t.value), label: t.label }))} ariaLabel="From" className={SELECT}
                    onChange={n => { const len = Math.max(to - from, 30); setSpan(n, Math.min(n + len, 1440)) }} /></label>
                <label className="flex flex-col gap-2 flex-1 basis-[150px] min-w-0"><span className={LBL}>To · Washington DC</span>
                  <TimeField value={to} allowMidnightEnd options={[...TIMES.slice(1), { value: '1440', label: '12:00 AM (midnight)' }].map(t => ({ value: Number(t.value), label: t.label }))} ariaLabel="To" className={SELECT}
                    onChange={n => setSpan(n <= from ? Math.max(n - 60, 0) : from, n)} /></label>
              </>}
            </div>
            {when !== 'range' && <RepeatField date={date} value={repeat} onChange={setRepeat} />}
            {when === 'time' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 bg-subtle rounded-[12px]">
                <div className="flex items-center gap-2.5 px-4 py-3 text-[13.5px] text-foreground leading-[1.45]">
                  <Icon d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 7v5l3 2" size={17} color="#1E7D7F" width={2} />
                  <span>Every event is set in<br /><b className="text-tn-ink whitespace-nowrap">Washington DC time (ET)</b></span>
                </div>
                <div className="flex flex-col gap-0.5 px-4 py-3 border-t sm:border-t-0 sm:border-l border-[#e2ded3]">
                  <span className="text-[12px] text-muted font-bold">In your time zone</span>
                  <span className="text-[13.5px] text-foreground font-bold">{setup.me.zoneName}</span>
                  <span className="font-(family-name:--font-display) font-extrabold text-[17px] text-tn-ink tabular-nums mt-1">{mine(startMs)} to {mine(endMs)}</span>
                  <span className="text-[12.5px] text-foreground">{fdate(myDay)}</span>
                </div>
              </div>
            )}
            {when === 'time' && !schedule && (
              <button type="button" className={`${LINK} self-start inline-flex items-center gap-1.5`} onClick={() => setFinding(true)}>
                <Icon d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5" size={15} width={2.2} />Find a time when everyone is free
              </button>
            )}
            {/* Booked from a review on the first slot both are free (lib/review/booking.ts): said so while it is still that slot. */}
            {when === 'time' && free && preset && date === preset.date && from === preset.from && to === preset.to && bothFree && (
              <span className="self-start inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#0d7a4f]">
                <Icon d="M22 11.08V12a10 10 0 1 1-5.93-9.14M22 4 12 14.01l-3-3" size={15} width={2.2} />You and {bothFree} are both free then
              </span>
            )}
          </div>

          {schedule && reason === 'travel' && (
            <label className="flex flex-col gap-2"><span className={LBL}>Where you will be <span className={OPT}>(optional)</span></span>
              <input value={where} onChange={e => setWhere(e.target.value)} placeholder="A city, or a place" maxLength={120} className={INPUT} /></label>
          )}
          {schedule && reason === 'zone' && (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap gap-3.5">
                <div className="flex flex-col gap-2 flex-1 basis-[220px] min-w-0">
                  <span className={LBL}>Time zone</span>
                  <Select value={zone} placeholder="Pick the time zone" options={ZONES} onChange={setZone} fullWidth searchable ariaLabel="Time zone" className={SELECT} />
                </div>
                {zoneFrom != null && zoneTo != null && <>
                  <label className="flex flex-col gap-2 flex-1 basis-[130px] min-w-0"><span className={LBL}>Your hours there</span>
                    <TimeField value={zoneFrom} options={TIMES.map(o => ({ value: Number(o.value), label: o.label }))} ariaLabel="Your hours there, from" className={SELECT}
                      onChange={n => { setZoneFrom(n); if (zoneTo <= n) setZoneTo(Math.min(n + 480, 1440)) }} /></label>
                  <label className="flex flex-col gap-2 flex-1 basis-[130px] min-w-0"><span className={LBL}>To</span>
                    <TimeField value={zoneTo} allowMidnightEnd options={[...TIMES.slice(1), { value: '1440', label: '12:00 AM (midnight)' }].map(o => ({ value: Number(o.value), label: o.label }))} ariaLabel="Your hours there, to" className={SELECT}
                      onChange={n => { setZoneTo(n); if (n <= zoneFrom) setZoneFrom(Math.max(n - 480, 0)) }} /></label>
                </>}
              </div>
              {zoneFrom == null || zoneTo == null
                ? <button type="button" className={`${LINK} self-start`} onClick={() => { setZoneFrom(540); setZoneTo(1020) }}>+ Add your hours there <span className={`${OPT} text-muted`}>(optional)</span></button>
                : (
                  <p className="m-0 text-[12.5px] text-muted">
                    {zone && zone !== DC ? `That is ${hoursIn({ zone, zoneFrom, zoneTo }, date, DC)} in Washington DC. ` : ''}
                    <button type="button" className={`${LINK} text-[12.5px]`} onClick={() => { setZoneFrom(null); setZoneTo(null) }}>Leave the hours out</button>
                  </p>
                )}
            </div>
          )}
          {schedule && reason === 'partial' && (
            <div className="flex flex-col gap-2">
              <span className={LBL}>The hours</span>
              <div className="self-start"><Segmented label="The hours" value={hours} onChange={k => setHours(k)} options={HOURS.map(h => ({ key: h.id, label: h.label }))} /></div>
              <p className="m-0 text-[12.5px] text-muted">Using PTO? Ask for it in <Link href="/requests/time-off" className="font-bold text-tn-teal hover:underline">Time off</Link> too: PTO is still approved there. This note only tells the team.</p>
            </div>
          )}

          {t.meet && (
            <div className="flex flex-wrap gap-3.5 items-end">
              <div className="flex flex-col gap-2">
                <span className={LBL}>How</span>
                <Segmented label="How" options={[{ key: 'online', label: 'Online' }, { key: 'in_person', label: 'In person' }] as const} value={how} onChange={k => setHow(k)} />
              </div>
              {how === 'online' && when === 'time' && (
                <div className="flex flex-col gap-2 flex-1 basis-[240px]">
                  <span className={LBL}>Video call</span>
                  {setup.zoom.ready || via === 'zoom' ? (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Segmented label="Video call" options={[{ key: 'meet', label: 'Google Meet' }, { key: 'zoom', label: 'Zoom' }] as const} value={via} onChange={k => setVia(k)} />
                      <span className="text-[12.5px] text-muted">{via === 'zoom' ? 'A Zoom meeting on your account, made when you save.' : 'A Google Meet link, made when you save.'}</span>
                    </div>
                  ) : (
                    <div className="h-10 flex items-center gap-2.5 px-3 rounded-[10px] bg-subtle text-[13px] text-foreground">
                      <span className="w-7 h-7 rounded-[8px] bg-white flex items-center justify-center"><Icon d={TYPE_ICON.meeting} size={16} color="#1E7D7F" width={2} /></span>
                      Google Meet link, created when you save
                    </div>
                  )}
                </div>
              )}
              {how === 'in_person' && (
                <label className="flex flex-col gap-2 flex-1 basis-[240px]"><span className={LBL}>Place <span className={OPT}>(optional)</span></span>
                  <input value={place} onChange={e => setPlace(e.target.value)} placeholder="An address or a room" maxLength={300} className={INPUT} /></label>
              )}
            </div>
          )}
          {zoomBlocked && (
            <div role="status" className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[#f1dba8] bg-[#fff8e6] px-3.5 py-3 text-[13px] text-[#8a5a00]">
              <span className="flex-1 min-w-[200px] font-semibold">{setup.zoom.ready ? 'Your Zoom account is not connected yet.' : 'Zoom is not set up in the portal yet. Pick Google Meet for now.'}</span>
              {setup.zoom.ready && <a href="/api/agenda/zoom/connect?from=agenda" onClick={keepDraft} className={BTN.navy}>Connect Zoom</a>}
            </div>
          )}

          <div className="flex flex-col gap-2.5">
            <div className="flex items-center"><span className={LBL}>Who it&apos;s for</span>
              {count > 0 && !noInvites && <span className="ml-auto text-[12px] font-bold text-tn-teal">{count} invitation{count === 1 ? '' : 's'}</span>}</div>
            {setup.audiences.length > 1 && !note && (!noInvites || reminder) && (
              <div className="self-start">
                <Segmented label="Who it's for" value={audience} onChange={a => { setAudience(a); setAlso(false); setTeamOpen(a === 'teams' && !teams.length) }}
                  options={(['guests', 'teams', 'all'] as const).filter(a => setup.audiences.includes(a)).map(a => ({ key: a, label: a === 'guests' ? (reminder ? 'Only me' : 'Guests') : a === 'teams' ? 'Teams' : (reminder ? 'Everyone' : 'True North') }))} />
              </div>
            )}
            {audience !== 'guests' && (!noInvites || reminder) && (
              <div className="relative flex flex-wrap gap-1.5 items-center">
                {audience === 'all'
                  ? <span className="inline-flex items-center gap-2 rounded-[8px] px-2.5 py-1.5 bg-tn-primary text-[#ffffff] text-[13px] font-bold">Everyone at True North <small className="opacity-70 font-semibold">{setup.allCount} people</small></span>
                  : teams.map(id => { const tm = setup.teams.find(x => x.id === id); return tm && (
                    <button key={id} type="button" onClick={() => setTeams(ts => ts.filter(x => x !== id))}
                      className="inline-flex items-center gap-2 rounded-[8px] px-2.5 py-1.5 bg-subtle text-[13px] font-bold text-tn-ink border-0 cursor-pointer">
                      <i className="w-[9px] h-[9px] rounded-full inline-block" style={{ background: tm.color }} />{tm.name}<small className="text-muted font-semibold">{tm.count} people</small><span className="text-muted">×</span></button>) })}
                {audience === 'teams' && teams.length < setup.teams.length && (
                  <button type="button" className={`${LINK} px-2 py-1.5`} onClick={() => setTeamOpen(o => !o)}>+ Add a team</button>
                )}
                {audience === 'teams' && teamOpen && (
                  <div className="absolute top-[calc(100%+6px)] left-0 z-10 w-[min(440px,calc(100vw-48px))] bg-white border border-[var(--panel-border)] rounded-[14px] shadow-[0_14px_34px_rgba(1,35,88,.18)] p-1.5 grid grid-cols-1 sm:grid-cols-2 gap-0.5">
                    {setup.teams.map(tm => (
                      <label key={tm.id} className="flex items-center gap-2.5 px-2 py-2 rounded-[8px] text-[13.5px] font-bold text-tn-ink cursor-pointer hover:bg-subtle">
                        <input type="checkbox" checked={teams.includes(tm.id)} onChange={() => setTeams(ts => (ts.includes(tm.id) ? ts.filter(x => x !== tm.id) : [...ts, tm.id]))} className={CHECKBOX} />
                        <i className="w-[9px] h-[9px] rounded-full inline-block" style={{ background: tm.color }} />{tm.name}<small className="ml-auto text-muted font-semibold">{tm.count}</small>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
            {block && (
              <p className="m-0 text-[13px] leading-[1.5] text-foreground">Only on your own calendar: nobody is invited and nobody else sees it. It shows you as busy in Find a time and on your booking page.</p>
            )}
            {schedule && (
              <p className="m-0 text-[13px] leading-[1.5] text-foreground">
                {reason === 'away' ? 'Everyone sees it, like time off, and it goes on the team calendar (office@) with nobody invited.' : 'Everyone sees it on the Agenda and on Home, and it goes on the team calendar (office@) with nobody invited, so no email.'}
                {' '}<b className="text-tn-ink">No approval:</b>{' '}
                {setup.supervisor ? `your supervisor, ${setup.supervisor}, gets a note in the bell.` : 'it is a note for the team.'}
                {reason === 'away' ? ' It is not paid.' : ' It does not change your hours or your pay.'}
              </p>
            )}
            {reminder && (
              <p className="m-0 text-[13px] leading-[1.5] text-foreground">
                {audience === 'all' ? 'On everyone\'s Agenda, and on the team calendar (office@) with nobody invited: no one gets an email.'
                  : audience === 'teams' ? 'On the Agenda of the people in these teams. Nobody is invited and no email is sent.'
                  : 'Only on your own Agenda. Nobody else sees it.'}
              </p>
            )}
            {!noInvites && (typing || shownGuests.length > 0) && <span className={`${LBL} mt-1`}>{audience === 'guests' ? 'Guests' : <>Also invite <span className={OPT}>(optional)</span></>}</span>}
            {!noInvites && (typing || shownGuests.length > 0) && (
              <div className={`flex flex-wrap gap-1.5 items-center ${typing ? 'border border-[var(--panel-border)] rounded-[10px] p-1.5 min-h-10 focus-within:border-tn-teal focus-within:shadow-[0_0_0_3px_rgba(30,125,127,.15)]' : ''}`}>
                {shownGuests.map(g => (
                  <button key={g.email} type="button" title={g.email} onClick={() => setGuests(gs => gs.filter(x => x.email !== g.email))}
                    className="inline-flex items-center gap-1.5 max-w-full rounded-[8px] px-2.5 py-1 bg-subtle text-[13px] font-semibold text-tn-ink border-0 cursor-pointer truncate">
                    {g.personId ? nameOf.get(g.personId) ?? g.email : g.email}<span className="text-muted">×</span></button>
                ))}
                {typing && (
                  <input value={q} onChange={e => { setQ(e.target.value); setGErr('') }} placeholder="Type a name or an email address" aria-label="Add a guest"
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTyped() } if (e.key === 'Backspace' && !q && guests.length) setGuests(gs => gs.slice(0, -1)) }}
                    className="flex-1 basis-[200px] min-w-0 border-0 outline-none bg-transparent text-[13px] text-tn-ink placeholder:text-muted px-1.5 py-1" />
                )}
              </div>
            )}
            {!noInvites && typing && suggestions.length > 0 && (
              <div className="border border-[var(--panel-border)] rounded-[12px] shadow-[0_10px_26px_rgba(1,35,88,.12)] p-1.5 flex flex-col gap-0.5">
                {suggestions.map(x => (
                  <button key={x.key} type="button" disabled={x.disabled} onClick={() => pick(x)}
                    className="flex items-center gap-2.5 text-left px-2 py-1.5 rounded-[8px] border-0 bg-transparent cursor-pointer hover:bg-subtle disabled:opacity-50 disabled:cursor-default">
                    <span className="flex-1 min-w-0 flex flex-col"><b className="text-[13.5px] text-tn-ink">{x.label}</b><span className="text-[12px] text-muted truncate">{x.sub}</span></span>
                    <span className="text-[11px] font-extrabold rounded-[5px] px-1.5 py-px bg-subtle text-foreground flex-none">{x.tag}</span>
                  </button>
                ))}
              </div>
            )}
            {gErr && <span className="text-[12.5px] font-bold text-[#a85d00]">{gErr}</span>}
            {!typing && !noInvites && <button type="button" className={`${LINK} self-start`} onClick={() => setAlso(true)}>+ Also invite people</button>}
          </div>

          {t.client && (
            <label className="flex flex-col gap-2"><span className={LBL}>Client or project <span className={OPT}>(optional)</span></span>
              <Select value={client} options={[{ value: '', label: 'None' }, ...setup.clients.map(c => ({ value: c, label: c }))]} onChange={setClient} fullWidth searchable ariaLabel="Client or project" className={SELECT} /></label>
          )}

          {showDesc || schedule ? (
            <label className="flex flex-col gap-2"><span className={LBL}>{schedule ? 'Note' : 'Description'} <span className={OPT}>(optional)</span></span>
              <textarea value={desc} onChange={e => setDesc(e.target.value)} rows={3} maxLength={2000} placeholder={schedule ? 'Anything the team should know' : 'Agenda, notes for the guests'}
                className={`w-full ${TEXTAREA}`} /></label>
          ) : <button type="button" className={`${LINK} self-start`} onClick={() => setShowDesc(true)}>+ Add a description</button>}

          {!reminder && !schedule && <div className="flex flex-col gap-2">
            <span className={LBL}>{block ? 'On Google Calendar' : 'Send from'}</span>
            {setup.accounts.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border border-dashed border-[#c9d0da] rounded-[12px] px-3.5 py-3 text-[13px] text-foreground">
                <span className="flex-1 basis-[220px]">{block ? 'You have no Google account connected: it stays in the portal. Connect one to hold the time on Google too.' : 'You have no Google account connected yet. Connect one to send the invitations from it.'}</span>
                <Link href="/agenda/settings" className="inline-flex items-center rounded-[10px] px-3 py-2 bg-tn-teal text-[#ffffff] font-(family-name:--font-display) font-extrabold text-[13px]">Connect a Google account</Link>
              </div>
            ) : (
              <Select value={account == null ? '' : String(account)} placeholder="Select account" options={[...(block ? [{ value: '', label: 'Only in the portal, not on Google' }] : []), ...setup.accounts.map(a => ({ value: String(a.id), label: a.team ? `${a.email} (team calendar)` : a.email, icon: <GoogleIcon size={16} /> }))]}
                onChange={v => { setAccount(v ? Number(v) : null); setFromErr(false) }} fullWidth ariaLabel="Send from"
                className={`${SELECT} ${fromErr ? '!border-[#d98c1f] shadow-[0_0_0_3px_rgba(217,140,31,.15)]' : ''}`} />
            )}
            {fromErr && <span className="text-[12.5px] font-bold text-[#a85d00]">Select the account to send the invitations from.</span>}
          </div>}
          {error && <p role="alert" className="m-0 text-[13px] font-bold text-[#c8323d]">{error}</p>}
        </div>

        <div className="flex-none flex flex-wrap items-center gap-2.5 px-5 md:px-7 py-3.5 border-t border-[var(--panel-border)] bg-white">
          {start && <button type="button" disabled={busy} onClick={() => (start.occurrence ? setScopeFor('delete') : setAsking(true))} className={BTN.whiteDanger}>Delete</button>}
          <span className="flex gap-2.5 ml-auto">
            <button type="button" onClick={onClose} className={BTN.white}>Cancel</button>
            <button type="button" disabled={busy || zoomBlocked || (setup.accounts.length === 0 && accountRequired)} onClick={() => void save()}
              className={`inline-flex items-center gap-2 border-0 rounded-[12px] px-5 py-2.5 font-(family-name:--font-display) font-extrabold text-[14px] text-[#ffffff] cursor-pointer disabled:opacity-50 ${account || !accountRequired ? 'bg-tn-primary hover:bg-[#0a2f6b]' : 'bg-[#97a3b8]'}`}>
              <span className="text-[#F2C40A]">{start ? '✓' : '+'}</span>{start ? 'Save changes' : schedule ? 'Save schedule change' : `Create ${word}`}
            </button>
          </span>
        </div>
      </aside>
      {scopeFor && (
        <ScopeChoice action={scopeFor} busy={busy} onClose={() => setScopeFor(null)}
          onPick={sc => void (scopeFor === 'save' ? save(sc) : remove(sc))} />
      )}
      {asking && start && (
        <Modal label="Delete the event" width={420} alert onClose={() => setAsking(false)}>
          <h2 className={MODAL_TITLE}>Delete {title || 'this event'}?</h2>
          <p className="m-0 text-[13px] text-foreground leading-[1.5]">{noInvites ? 'It leaves the Agenda, and Google Calendar if it is there.' : <>It leaves the Agenda, and everyone invited gets Google&apos;s cancellation.</>}</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAsking(false)} className={BTN.white}>Cancel</button>
            <button type="button" disabled={busy} onClick={() => void remove()} className={BTN.danger}>Delete</button>
          </div>
        </Modal>
      )}
    </>,
    document.body,
  )
}

