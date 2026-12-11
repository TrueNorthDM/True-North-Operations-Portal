'use client'

/**
 * Tickets (owner, 3 December 2026; Design/Tickets mockup): every fix and
 * change to the portal.
 *
 *   Counters     open, in progress, done this month, time this month
 *   Open         open and in progress, newest first, with how long each waits
 *   Done         done and won't do, with the day, the time it took and the
 *                commit; a month filter sums the time at the foot
 *   All          every ticket
 *   The window   for whoever may change tickets (Super Admins, tk-edit): the
 *                fields, the state, and once Done or Won't do the day, the
 *                time it took, the commit and notes; Remove while not settled.
 *                For everyone else: the ticket to read, no fields.
 */

import { PageHelp } from '@/components/manual/PageHelp'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { Tabs } from '@/components/ui/Tabs'
import { Segmented } from '@/components/ui/Segmented'
import { SearchField } from '@/components/ui/SearchField'
import { Select } from '@/components/ui/Select'
import { DateField } from '@/components/ui/DateField'
import { pillClass } from '@/components/ui/Pill'
import { useConfirm } from '@/components/ui/useConfirm'
import { BTN, BTN_ICON } from '@/lib/ui/buttons'
import { INPUT } from '@/lib/ui/fields'
import { CARD, PAGE_TITLE, TH } from '@/lib/ui/type'
import { CloseButton, FieldLabel, Icon, LabeledSelect, Modal, MODAL_TITLE, TEXTAREA, TRIGGER, Toast, type ToastState } from '@/components/clocky/entries/ui'
import { AREAS, checkTicket, durationLabel, settled, stateOf, STATES, timeByPerson, typeOf, TYPES, type TicketInput, type TicketState, type TicketType } from '@/lib/tickets/rules'
import type { TicketsPage, TicketView } from '@/lib/tickets/data'
import type { Result } from '@/lib/timeclock/clocky-types'
import { useUrlState } from '@/lib/ui/url-state'

export interface TicketsApi {
  addTicket(i: TicketInput): Promise<Result<{ toast: string }>>
  saveTicket(i: TicketInput & { id: number }): Promise<Result<{ toast: string }>>
  removeTicket(i: { id: number }): Promise<Result<{ toast: string }>>
  saveTicketTeam(i: { team: string[] }): Promise<Result<{ toast: string }>>
}

type Tab = 'open' | 'done' | 'all'
type Win = { kind: 'new' } | { kind: 'ticket'; t: TicketView } | { kind: 'team' }

const TRY = 'That did not go through. Check your connection and try again.'
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const monthLabel = (ym: string) => `${MONTH[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`
const shortDay = (label: string | null) => (label ?? '').replace(/, \d{4}$/, '')
const KPI_LABEL = 'font-(family-name:--font-display) font-extrabold text-[10.5px] tracking-[.08em] uppercase text-muted'
const KPI_VALUE = 'font-(family-name:--font-display) font-black text-[24px] text-tn-ink whitespace-nowrap tabular-nums lining-nums'
const TD = 'px-4 py-[11px] border-b border-[var(--row-rule)] align-middle text-[13px] text-foreground'
const PLUS = 'M12 5v14M5 12h14'
const CHECK = 'M5 12l5 5 9-10'

export function TicketsView({ data, api, initial }: { data: TicketsPage; api: TicketsApi; initial?: { tab?: Tab; win?: Win } }) {
  const router = useRouter()
  // In the address, so Back returns to it (Tina, 8 December 2026).
  const [tab, setTab] = useUrlState<Tab>('tab', initial?.tab ?? 'open', ['open', 'done', 'all'])
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [area, setArea] = useState('')
  const [who, setWho] = useState('')
  const months = useMemo(() => [...new Set(data.rows.filter(r => r.doneOn).map(r => r.doneOn!.slice(0, 7)))].sort().reverse(), [data.rows])
  const thisMonth = data.today.slice(0, 7)
  const [month, setMonth] = useState(months.includes(thisMonth) ? thisMonth : '')
  const [win, setWin] = useState<Win | null>(initial?.win ?? null)
  const [toast, setToast] = useState<ToastState | null>(null)
  const say = (t: ToastState) => { setToast(t); setTimeout(() => setToast(null), 4200) }

  const openRows = data.rows.filter(r => !settled(r.state)).sort((a, b) => b.openedOn.localeCompare(a.openedOn) || b.id - a.id)
  const doneRows = data.rows.filter(r => settled(r.state)).sort((a, b) => (b.doneOn ?? '').localeCompare(a.doneOn ?? '') || b.id - a.id)
  const base = tab === 'open' ? openRows : tab === 'done' ? doneRows.filter(r => !month || r.doneOn?.startsWith(month)) : data.rows
  const needle = q.trim().toLowerCase()
  const list = base.filter(r => (!type || r.type === type) && (!area || r.area === area) && (!who || (who === 'none' ? !r.assignedTo : r.assignedTo === who))
    && (!needle || `${r.code} ${r.title} ${r.description ?? ''} ${r.notes ?? ''} ${r.reporter ?? ''} ${r.assignee ?? ''}`.toLowerCase().includes(needle)))
  const c = data.counts
  const sum = list.reduce((n, r) => n + (r.minutes ?? 0), 0)
  const done = tab === 'done'
  // Everyone a ticket is or was assigned to, the team first, for the filter.
  const assignees = [...data.team, ...[...new Map(data.rows.filter(r => r.assignedTo && !data.team.some(t => t.value === r.assignedTo))
    .map(r => [r.assignedTo!, r.assignee ?? 'Someone'])).entries()].map(([value, label]) => ({ value, label }))]
  const nameOf = (id: string | null) => (id ? assignees.find(a => a.value === id)?.label ?? 'Someone' : 'Nobody')
  const byPerson = timeByPerson(list)

  const after = (r: Result<{ toast: string }>) => {
    if (!r.ok) return r.error
    setWin(null); say({ text: r.toast }); router.refresh()
    return null
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] auto-rows-max content-start gap-4 leading-[normal]">
      <div className="flex items-end justify-between gap-3.5 flex-wrap">
        <div className="min-w-0">
          <Breadcrumb self="/tickets" />
          <h1 className={PAGE_TITLE}>Tickets<PageHelp /></h1>
          <p className="m-0 mt-1 text-[13.5px] text-muted [text-wrap:pretty]">Every fix and change to the portal, open to everyone.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {data.canTeam && <button type="button" onClick={() => setWin({ kind: 'team' })} className={BTN.white}>Ticket team</button>}
          {data.canEdit && (
            <button type="button" onClick={() => setWin({ kind: 'new' })} className={BTN.navy}>
              <Icon d={PLUS} size={14} color={BTN_ICON.navy} width={3} />New ticket
            </button>
          )}
        </div>
      </div>
      {!data.canEdit && (
        <div className="rounded-[12px] border border-[var(--panel-border)] bg-tn-teal-soft px-4 py-3 text-[13px] text-tn-ink">
          You can see every ticket. Super Admins and the people given <b>Add and change tickets</b> keep them up to date.
        </div>
      )}

      <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
        <Kpi label="Open" value={String(c.open)} sub={c.oldestOpen ? `The oldest since ${shortDay(data.rows.find(r => r.openedOn === c.oldestOpen && r.state === 'open')?.openedLabel ?? null)}` : 'Nothing open'} />
        <Kpi label="In progress" value={String(c.progress)} sub={c.progress ? openRows.filter(r => r.state === 'progress').slice(0, 3).map(r => r.code).join(', ') : 'Nothing in progress'} />
        <Kpi label={`Done in ${MONTH[Number(thisMonth.slice(5)) - 1]}`} value={String(c.doneThisMonth)} sub={c.doneMix || 'None yet'} />
        <Kpi label={`Time in ${MONTH[Number(thisMonth.slice(5)) - 1]}`} value={durationLabel(c.minutesThisMonth)}
          sub={c.doneThisMonth ? `About ${durationLabel(Math.round(c.minutesThisMonth / c.doneThisMonth))} a ticket` : 'Nothing recorded yet'} />
      </div>

      <Tabs label="Tickets" value={tab} onChange={setTab} items={[
        { key: 'open', label: 'Open', count: openRows.length },
        { key: 'done', label: 'Done', count: doneRows.length },
        { key: 'all', label: 'All', count: data.rows.length },
      ]} />

      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-[var(--panel-border)]">
          <SearchField value={q} onChange={setQ} placeholder="Search tickets" ariaLabel="Search tickets" className="w-full sm:w-[260px]" />
          <div className="flex flex-wrap items-center gap-2">
            <Select value={type} onChange={setType} ariaLabel="Type" className={TRIGGER} placeholder="All types" mutePlaceholder={false}
              options={[{ value: '', label: 'All types' }, ...TYPES.map(t => ({ value: t.key, label: t.label }))]} />
            <Select value={area} onChange={setArea} ariaLabel="Area" className={TRIGGER} placeholder="All areas" mutePlaceholder={false} searchable
              options={[{ value: '', label: 'All areas' }, ...AREAS.map(a => ({ value: a, label: a }))]} />
            <Select value={who} onChange={setWho} ariaLabel="Assigned to" className={TRIGGER} placeholder="Everyone" mutePlaceholder={false}
              options={[{ value: '', label: 'Everyone' }, ...assignees, { value: 'none', label: 'Not assigned' }]} />
            {done && months.length > 0 && (
              <Select value={month} onChange={setMonth} ariaLabel="Month" className={TRIGGER} placeholder="Every month" mutePlaceholder={false}
                options={[{ value: '', label: 'Every month' }, ...months.map(m => ({ value: m, label: monthLabel(m) }))]} />
            )}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[860px]">
            <thead><tr>
              {['Ticket', 'What', 'Type', 'Assigned to', 'Opened', 'State', ...(done ? ['Done on', 'Time it took', 'Commit'] : tab === 'open' ? ['Waiting'] : ['Done on'])].map(h => <th key={h} className={`${TH} whitespace-nowrap`}>{h}</th>)}
            </tr></thead>
            <tbody>
              {list.map(r => (
                <tr key={r.id} onClick={() => setWin({ kind: 'ticket', t: r })} className="cursor-pointer hover:bg-[var(--row-hover)]">
                  <td className={TD}>
                    <button type="button" onClick={e => { e.stopPropagation(); setWin({ kind: 'ticket', t: r }) }} aria-label={`Open ${r.code}`}
                      className="font-(family-name:--font-display) font-extrabold text-tn-ink whitespace-nowrap bg-transparent border-0 p-0 cursor-pointer">{r.code}</button>
                  </td>
                  <td className={`${TD} min-w-[280px]`}>
                    <span className="block text-tn-ink font-semibold">{r.title}</span>
                    <span className="block text-[12px] text-muted mt-0.5">{r.area}{r.reporter ? `, from ${r.reporter}` : ''}</span>
                  </td>
                  <td className={TD}><span className={pillClass(typeOf(r.type).tone)}>{typeOf(r.type).label}</span></td>
                  <td className={`${TD} whitespace-nowrap`}>{r.assignee ?? <span className="text-muted">-</span>}</td>
                  <td className={`${TD} whitespace-nowrap tabular-nums lining-nums`}>{shortDay(r.openedLabel)}</td>
                  <td className={TD}><span className={pillClass(stateOf(r.state).tone)}>{stateOf(r.state).label}</span></td>
                  {tab === 'open' && <td className={`${TD} whitespace-nowrap tabular-nums lining-nums`}>{r.waiting}</td>}
                  {tab !== 'open' && <td className={`${TD} whitespace-nowrap tabular-nums lining-nums`}>{shortDay(r.doneLabel) || <span className="text-muted">-</span>}</td>}
                  {done && <td className={`${TD} whitespace-nowrap tabular-nums lining-nums text-tn-ink font-semibold`}>{r.took || <span className="text-muted font-normal">-</span>}</td>}
                  {done && <td className={`${TD} whitespace-nowrap tabular-nums lining-nums`}>{r.commit ?? <span className="text-muted">-</span>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          {!list.length && <div className="px-5 py-11 text-center text-[13.5px] text-muted">{needle || type || area ? 'No ticket matches.' : tab === 'open' ? 'Nothing open. Every ticket is done.' : 'No tickets here yet.'}</div>}
        </div>
        {done && list.length > 0 && (
          <div className="flex flex-wrap justify-between gap-2 px-4 py-3 border-t border-[var(--panel-border)] bg-subtle rounded-b-[14px] text-[13px] tabular-nums lining-nums">
            <span>{month ? monthLabel(month) : 'Every month'}: <b className="text-tn-ink">{list.filter(r => r.state === 'done').length} done</b>{list.some(r => r.state === 'wont') ? `, ${list.filter(r => r.state === 'wont').length} won't do` : ''}</span>
            <span>Time it took, in all: <b className="text-tn-ink">{durationLabel(sum)}</b></span>
            {byPerson.length > 0 && (
              <span className="basis-full text-muted">By person: {byPerson.map((p, i) => (
                <span key={p.personId ?? 'none'}>{i > 0 ? ', ' : ''}<b className="text-tn-ink">{nameOf(p.personId)}</b> {durationLabel(p.minutes)} ({p.tickets} ticket{p.tickets === 1 ? '' : 's'})</span>
              ))}</span>
            )}
          </div>
        )}
      </div>

      {win?.kind === 'new' && data.canEdit && <TicketForm data={data} edit={null} onClose={() => setWin(null)} send={async i => after(await api.addTicket(i))} />}
      {win?.kind === 'ticket' && data.canEdit && (
        <TicketForm data={data} edit={win.t} onClose={() => setWin(null)} send={async i => after(await api.saveTicket({ ...i, id: win.t.id }))}
          remove={async () => after(await api.removeTicket({ id: win.t.id }))} />
      )}
      {win?.kind === 'ticket' && !data.canEdit && <TicketRead t={win.t} onClose={() => setWin(null)} />}
      {win?.kind === 'team' && data.canTeam && <TeamForm data={data} onClose={() => setWin(null)} send={async team => after(await api.saveTicketTeam({ team }))} />}
      <Toast toast={toast} />
    </div>
  )
}

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className={`${CARD} px-[18px] py-[15px] flex flex-col gap-[5px] min-w-0`}>
      <span className={KPI_LABEL}>{label}</span>
      <span className={KPI_VALUE}>{value}</span>
      <span className="text-[12.5px] text-muted truncate">{sub}</span>
    </div>
  )
}

function LogLines({ t }: { t: TicketView }) {
  if (!t.log.length) return null
  return (
    <div className="text-[12.5px] text-muted leading-[1.6]">
      {t.log.map((l, i) => <div key={i}><b className="text-foreground font-semibold">{l.when}</b>, {l.who}: {l.what}</div>)}
    </div>
  )
}

/** New ticket, or a ticket to change: one form. Returns the error to show, or null when saved. */
function TicketForm({ data, edit, onClose, send, remove }: {
  data: TicketsPage; edit: TicketView | null; onClose: () => void
  send: (i: TicketInput) => Promise<string | null>; remove?: () => Promise<string | null>
}) {
  const [confirmUi, confirm] = useConfirm()
  const [title, setTitle] = useState(edit?.title ?? '')
  const [description, setDescription] = useState(edit?.description ?? '')
  const [type, setType] = useState<TicketType | null>(edit?.type ?? null)
  const [area, setArea] = useState(edit?.area ?? '')
  const [reportedBy, setReportedBy] = useState(edit?.reportedBy ?? '')
  // A new ticket goes to whoever opens it, when they are on the ticket team.
  const [assignedTo, setAssignedTo] = useState(edit ? edit.assignedTo ?? '' : data.team.some(t => t.value === data.me) ? data.me ?? '' : '')
  const [openedOn, setOpenedOn] = useState(edit?.openedOn ?? data.today)
  const [state, setState] = useState<TicketState>(edit?.state ?? 'open')
  const [doneOn, setDoneOn] = useState(edit?.doneOn ?? data.today)
  const [hours, setHours] = useState(edit?.minutes != null ? String(Math.floor(edit.minutes / 60)) : '')
  const [mins, setMins] = useState(edit?.minutes != null ? String(edit.minutes % 60) : '')
  const [commit, setCommit] = useState(edit?.commit ?? '')
  const [notes, setNotes] = useState(edit?.notes ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const input: TicketInput = { title, description, type: type ?? '', area, reportedBy, assignedTo, openedOn, state, doneOn, hours, minutes: mins, commit, notes }
  const checked = checkTicket(input, data.today)
  const problem = 'error' in checked ? checked.error : null
  const isSettled = settled(state)
  const name = edit ? edit.code : `New ticket`

  const submit = async () => {
    if (problem) return
    setBusy(true); setError(null)
    try { setError(await send(input)) } catch { setError(TRY) } finally { setBusy(false) }
  }
  const drop = async () => {
    if (!edit || !remove) return
    if (!(await confirm({ title: `Remove ${edit.code}?`, body: `"${edit.title}" and its log go. This cannot be undone.`, action: 'Remove', danger: true }))) return
    setBusy(true); setError(null)
    try { setError(await remove()) } catch { setError(TRY) } finally { setBusy(false) }
  }

  return (
    <Modal label={name} width={640} onClose={onClose}>
      <div className="flex items-center justify-between gap-2.5">
        <h2 className={MODAL_TITLE}>
          {edit ? edit.code : 'New ticket'}
          {edit ? <span className={`${pillClass(stateOf(edit.state).tone)} ml-2 align-[3px]`}>{stateOf(edit.state).label}</span>
            : <span className="ml-2 text-[13px] font-bold text-muted">{data.nextCode}</span>}
        </h2>
        <CloseButton onClick={onClose} />
      </div>
      <label className="flex flex-col gap-[5px]"><FieldLabel>Title</FieldLabel>
        <input value={title} onChange={e => setTitle(e.target.value)} maxLength={200} placeholder="What needs fixing or changing" className={`${INPUT} w-full`} autoFocus={!edit} />
      </label>
      <label className="flex flex-col gap-[5px]"><FieldLabel>What happened</FieldLabel>
        <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} maxLength={5000} placeholder="What you saw, where, and how to see it again" className={TEXTAREA} />
        <span className="text-[12px] text-muted">Optional. Everyone can read it, so no pay or personal matters.</span>
      </label>
      <div className="flex flex-col gap-[5px]"><FieldLabel>Type</FieldLabel>
        <Segmented label="Type" value={type} onChange={setType} options={TYPES.map(t => ({ key: t.key, label: t.label }))} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <LabeledSelect label="Area" value={area} onChange={setArea} search placeholder="Pick one" options={AREAS.map(a => ({ value: a, label: a }))} />
        <LabeledSelect label="Reported by" value={reportedBy} onChange={setReportedBy} search placeholder="Optional"
          options={[{ value: '', label: 'Nobody in particular' }, ...data.people]} />
        <LabeledSelect label="Assigned to" value={assignedTo} onChange={setAssignedTo} placeholder="Nobody yet"
          options={[{ value: '', label: 'Nobody yet' }, ...data.team,
            ...(edit?.assignedTo && !data.team.some(t => t.value === edit.assignedTo) ? [{ value: edit.assignedTo, label: edit.assignee ?? 'Someone' }] : [])]} />
        <div className="flex flex-col gap-[5px] min-w-0"><FieldLabel>Opened on</FieldLabel>
          <DateField value={openedOn} onChange={setOpenedOn} max={data.today} ariaLabel="Opened on" />
        </div>
      </div>

      <div className="flex flex-col gap-3.5 rounded-[12px] border border-[var(--panel-border)] bg-subtle p-3.5">
        <div className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink">The fix</div>
        <div className="flex flex-col gap-[5px]"><FieldLabel>State</FieldLabel>
          <Segmented label="State" value={state} onChange={setState} options={STATES.map(s => ({ key: s.key, label: s.label }))} />
        </div>
        {isSettled && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="flex flex-col gap-[5px] min-w-0"><FieldLabel>{state === 'done' ? 'Done on' : 'Closed on'}</FieldLabel>
              <DateField value={doneOn} onChange={setDoneOn} min={openedOn} max={data.today} ariaLabel={state === 'done' ? 'Done on' : 'Closed on'} />
            </div>
            <div className="flex flex-col gap-[5px] min-w-0"><FieldLabel>Time it took</FieldLabel>
              <div className="grid grid-cols-2 gap-2">
                <label className="relative"><input value={hours} onChange={e => setHours(e.target.value)} inputMode="numeric" aria-label="Hours" placeholder="0" className={`${INPUT} w-full pr-7 tabular-nums`} /><span className="absolute right-3 top-1/2 -translate-y-1/2 text-[12.5px] text-muted pointer-events-none">h</span></label>
                <label className="relative"><input value={mins} onChange={e => setMins(e.target.value)} inputMode="numeric" aria-label="Minutes" placeholder="0" className={`${INPUT} w-full pr-7 tabular-nums`} /><span className="absolute right-3 top-1/2 -translate-y-1/2 text-[12.5px] text-muted pointer-events-none">m</span></label>
              </div>
              <span className="text-[12px] text-muted">About is fine</span>
            </div>
            <label className="flex flex-col gap-[5px] min-w-0"><FieldLabel>Commit</FieldLabel>
              <input value={commit} onChange={e => setCommit(e.target.value)} maxLength={60} placeholder="e.g. 44232beb" className={`${INPUT} w-full`} />
              <span className="text-[12px] text-muted">Optional</span>
            </label>
          </div>
        )}
        <label className="flex flex-col gap-[5px]"><FieldLabel>Notes</FieldLabel>
          <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} maxLength={5000} placeholder="What was done, for next time" className={TEXTAREA} />
        </label>
      </div>

      {edit && <LogLines t={edit} />}
      {error && <p role="alert" className="m-0 text-[12.5px] font-semibold text-[#c8323d]">{error}</p>}
      {!error && problem && (title || edit) && <p className="m-0 text-[12.5px] text-muted">{problem}</p>}
      <div className="flex flex-wrap justify-between gap-2">
        <span>{edit && !settled(edit.state) && remove && <button type="button" disabled={busy} onClick={() => void drop()} className={BTN.whiteDanger}>Remove</button>}</span>
        <span className="flex gap-2">
          <button type="button" onClick={onClose} className={BTN.white}>Cancel</button>
          <button type="button" disabled={!!problem || busy} onClick={() => void submit()} className={`${BTN.navy} disabled:opacity-45 disabled:cursor-not-allowed`}>
            <Icon d={edit ? CHECK : PLUS} size={14} color={BTN_ICON.navy} width={3} />{busy ? 'Saving…' : edit ? 'Save' : 'Add ticket'}
          </button>
        </span>
      </div>
      {confirmUi}
    </Modal>
  )
}

/** The ticket for someone who only reads: no fields, no buttons to change it. */
function Fact({ label, value }: { label: string; value: string }) {
  return <div className="flex flex-col gap-[5px] min-w-0"><FieldLabel>{label}</FieldLabel><b className="text-[13.5px] text-tn-ink tabular-nums lining-nums">{value}</b></div>
}

function TicketRead({ t, onClose }: { t: TicketView; onClose: () => void }) {
  const ty = typeOf(t.type)
  return (
    <Modal label={t.code} width={600} onClose={onClose}>
      <div className="flex items-center justify-between gap-2.5">
        <h2 className={MODAL_TITLE}>{t.code}<span className={`${pillClass(stateOf(t.state).tone)} ml-2 align-[3px]`}>{stateOf(t.state).label}</span></h2>
        <CloseButton onClick={onClose} />
      </div>
      <div>
        <div className="text-[15px] font-semibold text-tn-ink">{t.title}</div>
        <div className="flex flex-wrap items-center gap-2 mt-2"><span className={pillClass(ty.tone)}>{ty.label}</span><span className="text-[12.5px] text-muted">{t.area}{t.reporter ? `, from ${t.reporter}` : ''}</span></div>
      </div>
      {t.description && <div className="flex flex-col gap-[5px]"><FieldLabel>What happened</FieldLabel><div className="text-[13.5px] leading-[1.55] whitespace-pre-line [overflow-wrap:anywhere]">{t.description}</div></div>}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Fact label="Assigned to" value={t.assignee ?? 'Nobody yet'} />
        <Fact label="Opened on" value={t.openedLabel} />
        {t.doneLabel ? <Fact label={t.state === 'done' ? 'Done on' : 'Closed on'} value={t.doneLabel} /> : <Fact label="Waiting" value={t.waiting} />}
        {t.took && <Fact label="Time it took" value={t.took} />}
      </div>
      {(t.notes || t.commit) && (
        <div className="flex flex-col gap-[5px]"><FieldLabel>Notes</FieldLabel>
          <div className="text-[13.5px] leading-[1.55] whitespace-pre-line [overflow-wrap:anywhere]">{t.notes}{t.commit ? `${t.notes ? '\n' : ''}Commit ${t.commit}.` : ''}</div>
        </div>
      )}
      <LogLines t={t} />
      <div className="flex justify-end"><button type="button" onClick={onClose} className={BTN.white}>Close</button></div>
    </Modal>
  )
}

/** The ticket team (Super Admins): who a ticket can be assigned to. */
function TeamForm({ data, onClose, send }: { data: TicketsPage; onClose: () => void; send: (team: string[]) => Promise<string | null> }) {
  const [team, setTeam] = useState(data.team.map(t => t.value))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const label = (id: string) => data.people.find(p => p.value === id)?.label ?? data.team.find(t => t.value === id)?.label ?? 'Someone'
  const left = data.people.filter(p => !team.includes(p.value))
  const submit = async () => {
    setBusy(true); setError(null)
    try { setError(await send(team)) } catch { setError(TRY) } finally { setBusy(false) }
  }
  return (
    <Modal label="Ticket team" width={520} onClose={onClose}>
      <div className="flex items-center justify-between gap-2.5">
        <h2 className={MODAL_TITLE}>Ticket team</h2>
        <CloseButton onClick={onClose} />
      </div>
      <p className="m-0 text-[13px] text-muted">The people a ticket can be assigned to: who resolves it, and whose time it counts. To change tickets they also need Add and change tickets in Access levels.</p>
      <div className="flex flex-col">
        {team.map(id => (
          <div key={id} className="flex items-center justify-between gap-2 py-2 border-b border-[var(--row-rule)] text-[13.5px] text-tn-ink font-semibold">
            {label(id)}
            <button type="button" className={BTN.link} onClick={() => setTeam(team.filter(x => x !== id))}>Remove</button>
          </div>
        ))}
        {!team.length && <span className="text-[13px] text-muted py-2">No one on the team yet.</span>}
      </div>
      <Select value="" onChange={v => v && setTeam([...team, v])} options={left} searchable placeholder="Add a person" ariaLabel="Add a person" className={TRIGGER} />
      {error && <p role="alert" className="m-0 text-[12.5px] font-semibold text-[#c8323d]">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={BTN.white}>Cancel</button>
        <button type="button" disabled={busy} onClick={() => void submit()} className={`${BTN.navy} disabled:opacity-45`}>
          <Icon d={CHECK} size={14} color={BTN_ICON.navy} width={3} />{busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </Modal>
  )
}
