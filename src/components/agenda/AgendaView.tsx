'use client'

/**
 * The Agenda (Clocky part 2, Agenda.dc.html): 8A month, 8B week, 8C list, the
 * "Coming up" panel, 8D the item card and 8E a new event or milestone. An
 * event the viewer may manage (the same people who may create it) has Edit,
 * which opens 8E filled, and Delete, confirmed inside the card.
 *
 * The server sends the items of the days on screen (lib/agenda/data.ts), with
 * what the viewer may not see already left out. Moving to other days changes
 * the address, and the server sends those; the chips and the team filter only
 * hide what is here.
 */

import { PageHelp } from '@/components/manual/PageHelp'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createPortal } from 'react-dom'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { withViewAs } from '@/components/ViewAsKeeper'
import { Select } from '@/components/ui/Select'
import { Segmented } from '@/components/ui/Segmented'
import { useModal } from '@/components/ui/useModal'
import { BTN, BTN_ICON } from '@/lib/ui/buttons'
import { CallIcon } from '@/components/ui/MeetIcon'
import { isZoomLink } from '@/lib/agenda/zoom-oauth'
import { DetailFoot, DetailTop } from './EventDetail'
import { ScopeChoice } from './ScopeChoice'
import type { Scope } from '@/lib/agenda/recurrence'
import type { WorkingHours } from '@/lib/agenda/working-hours'
import { CloseButton, BTN_MODAL_WHITE, ICON, Icon, Toast, useIsClient, type ToastState } from '@/components/clocky/entries/ui'
import {
  ALL_TEAMS, AG_ICON, KIND, KINDS, cardOf, comingUp, dayKinds, fday, filterItems, listDays, AGENDA_H, ALL_DAY_ROWS, monthCells, miniMonth, nowLine, offHours, rangeTitle, WEEK_ROW, stepAnchor, viewDays, weekModel, weekNumber,
  type AgendaItem, type AgendaKind, type WeekEvent, type AgendaView as View, type ListDay,
} from '@/lib/agenda/model'
import { usePhone } from '@/components/clocky/clock/hooks'
import { addDays } from '@/lib/timeclock/periods'
import { localOf } from '@/lib/agenda/time'
import { TenureBadge } from '@/components/TenureBadge'
import { yearColor } from '@/lib/tenure'
import type { EventEdit } from '@/lib/agenda/events'
import { NewEventDialog, type NewEventSetup, type CreateEvent, type DeleteEvent, type UpdateEvent } from './NewEventDialog'
import { DRAFT_KEY, EventDrawer, type DrawerApi } from './EventDrawer'
import type { DrawerSetup } from '@/lib/agenda/drawer-data'
import type { Answer, DrawerEdit } from '@/lib/agenda/model'
import { MODAL_BACKDROP, MODAL_PANEL } from '@/lib/ui/modal'
import { PAGE_TITLE, FIELD_LABEL } from '@/lib/ui/type'

export interface AgendaData {
  view: View
  anchor: string
  today: string
  items: AgendaItem[]
  teams: { id: string; name: string; color: string }[]
  /** hours: their working hours (Agenda settings), shaded outside in the week; absent, nothing is shaded. */
  me: { id: string; superAdmin: boolean; zone: string; hours?: WorkingHours }
  /** Company holidays near these days, for "Back on". */
  holidays: string[]
  /** Who may create, and with what (null: nobody here may). */
  create: NewEventSetup | null
  /** The new Agenda (migration 134 open): the New event drawer replaces the dialog. */
  drawer?: DrawerSetup | null
  /** Design checks: a card or the new event dialog already open. */
  startCard?: string
  startNew?: boolean
  /** Back from connecting Zoom in the drawer: it opens again on Zoom, with what was typed (this tab's draft). */
  startVia?: 'zoom'
  /** Design checks: the open card already asking to confirm Delete, or its Edit form open. */
  startConfirm?: boolean
  startEdit?: boolean
}

/** Edit and delete an event (the page passes its server actions; the design checks, stand-ins). */
export interface EventEditApi { update: UpdateEvent; remove: DeleteEvent }

const DOWS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const LABEL = FIELD_LABEL
/** The week number (owner, 2026-10-23): not in the handoff. */
const WEEK_TAG = 'rounded-[6px] px-2 py-[3px] bg-tn-teal-soft text-tn-teal font-(family-name:--font-display) font-extrabold text-[11.5px] leading-[normal] whitespace-nowrap tabular-nums lining-nums'
/** A work anniversary's HR badge (TenureBadge), compact in the small chips. */
const Anni = ({ yrs, size, compact = false }: { yrs: number; size: number; compact?: boolean }) =>
  <TenureBadge milestone={{ kind: 'year', value: yrs, color: yearColor(yrs) }} size={size} compact={compact} />

const VIEW_OPTS = [{ key: 'month', label: 'Month' }, { key: 'week', label: 'Week' }, { key: 'list', label: 'List' }] as const

const noStore = () => () => {}
const readDraft = (): string | null => { try { return sessionStorage.getItem(DRAFT_KEY) } catch { return null } }

export function AgendaView({ data, api, edit, drawerApi, linked = true }: { data: AgendaData; api: CreateEvent; edit?: EventEditApi; drawerApi?: DrawerApi; linked?: boolean }) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [view, setView] = useState<View>(data.view)
  const [anchor, setAnchor] = useState(data.anchor)
  const [on, setOn] = useState<ReadonlySet<AgendaKind>>(() => new Set(KINDS))
  const [team, setTeam] = useState(ALL_TEAMS)
  const [card, setCard] = useState<string | null>(data.startCard ?? null)
  const [creating, setCreating] = useState(!!data.startNew)
  const [editing, setEditing] = useState<EventEdit | null>(() => (data.startEdit && data.items.find(x => x.id === data.startCard)?.edit) || null)
  const [drawerEdit, setDrawerEdit] = useState<DrawerEdit | null>(null)
  // Back from Zoom's sign-in: the draft kept in this tab before leaving is read in the browser only (the server has no session storage).
  const rawDraft = useSyncExternalStore(noStore, () => (data.startVia ? readDraft() : null), () => null)
  const [draftDone, setDraftDone] = useState(false)
  const draft = useMemo<Partial<Omit<DrawerEdit, 'id' | 'occurrence'>> | null>(() => {
    if (!data.startVia || draftDone) return null
    try {
      const d = rawDraft ? JSON.parse(rawDraft) as Partial<Omit<DrawerEdit, 'id' | 'occurrence'>> : null
      return d && typeof d === 'object' ? { ...d, via: 'zoom' } : { via: 'zoom' }
    } catch { return { via: 'zoom' } }
  }, [data.startVia, draftDone, rawDraft])
  const dropDraft = () => { setDraftDone(true); try { sessionStorage.removeItem(DRAFT_KEY) } catch { /* nothing kept */ } }
  const drawer = drawerApi && data.drawer ? data.drawer : null
  const [toast, setToast] = useState<ToastState | null>(null)
  // A phone: the month in dots, and the day picked listed under it (no phone design in the handoff).
  const phone = usePhone()
  const [pick, setPick] = useState<string | null>(null)

  const go = (v: View, a: string) => {
    setView(v); setAnchor(a)
    if (linked) startTransition(() => router.replace(withViewAs(`/agenda?view=${v}&d=${a}`), { scroll: false }))
  }

  const items = useMemo(() => filterItems(data.items, on, team), [data.items, on, team])
  const seesType = (x: AgendaItem) => !!x.type
  const holidays = useMemo(() => new Set(data.holidays), [data.holidays])
  const open = data.items.find(x => x.id === card) ?? null
  const say = (t: ToastState) => { setToast(t); setTimeout(() => setToast(null), 4200) }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex items-end justify-between gap-3.5 flex-wrap">
        <div>
          <Breadcrumb self="/agenda" />
          <h1 className={PAGE_TITLE}>Agenda<PageHelp /></h1>
        </div>
        {(drawer || data.create) && (
          <button type="button" onClick={() => setCreating(true)} className={BTN.navy}>
            <Icon d="M12 5v14M5 12h14" size={14} color={BTN_ICON.navy} width={3} />{!drawer && data.create?.mode === 'team' ? 'New team event' : 'New event'}
          </button>
        )}
      </div>

      {/* The view, the days and the filters on one line (owner, 31 October 2026). */}
      <div className="flex items-center gap-2.5 flex-wrap">
        <Segmented label="View" options={VIEW_OPTS} value={view} onChange={k => go(k, anchor)} />
        <button type="button" onClick={() => go(view, data.today)} className={BTN.smallWhite}>Today</button>
        <div className="flex items-center gap-0.5">
          <button type="button" aria-label="Previous" onClick={() => go(view, stepAnchor(view, anchor, -1))} className="w-[34px] h-[34px] border-0 rounded-[9px] bg-transparent cursor-pointer text-tn-ink flex items-center justify-center hover:bg-white"><Icon d="M15 18l-6-6 6-6" size={17} width={2.2} /></button>
          <button type="button" aria-label="Next" onClick={() => go(view, stepAnchor(view, anchor, 1))} className="w-[34px] h-[34px] border-0 rounded-[9px] bg-transparent cursor-pointer text-tn-ink flex items-center justify-center hover:bg-white"><Icon d="M9 6l6 6-6 6" size={17} width={2.2} /></button>
        </div>
        <span className="font-(family-name:--font-display) font-extrabold text-[16px] leading-[normal] text-tn-ink min-w-[150px] whitespace-nowrap">{rangeTitle(view, anchor)}</span>
        {view === 'week' && <span className={WEEK_TAG}>Week {weekNumber(anchor)}</span>}
        <div className="flex gap-1.5 min-w-0 max-w-full overflow-x-auto md:flex-wrap md:overflow-visible [scrollbar-width:none] xl:ml-auto" role="group" aria-label="Show">
          {KINDS.map(k => {
            const isOn = on.has(k)
            return (
              <button key={k} type="button" aria-pressed={isOn} onClick={() => setOn(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })}
                className={`flex-none whitespace-nowrap inline-flex items-center gap-[7px] border rounded-full px-3 py-1.5 font-(family-name:--font-display) font-bold text-[12px] leading-[normal] cursor-pointer ${isOn ? 'border-[#cbd2da] bg-white text-tn-ink' : 'border-[var(--panel-border)] bg-transparent text-muted'}`}>
                <Icon d={KIND[k].d} size={13} width={2.3} color={isOn ? KIND[k].swatch : '#a3aebb'} className="flex-none" />{KIND[k].label}
              </button>
            )
          })}
        </div>
        <div className="w-full md:w-[180px]">
          <Select value={team} onChange={setTeam} searchable fullWidth ariaLabel="Team"
            options={[{ value: ALL_TEAMS, label: 'All teams' }, ...data.teams.map(t => ({ value: t.id, label: t.name }))]}
            className="h-[34px] px-3 bg-white border border-[var(--panel-border)] rounded-[10px] font-(family-name:--font-display) font-semibold text-[13px] hover:border-tn-teal aria-expanded:border-tn-teal aria-expanded:shadow-[0_0_0_3px_rgba(30,125,127,.15)]" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_290px] gap-4 items-start">
        <div className="min-w-0">
          {view === 'month' && (phone
            ? <MonthPhone items={items} anchor={anchor} today={data.today} seesType={seesType} pick={pick} onPick={setPick} onOpen={setCard} />
            : <Month items={items} anchor={anchor} today={data.today} onOpen={setCard} onMore={d => go('list', d)} />)}
          {view === 'week' && (phone
            ? <WeekPhone items={items} anchor={anchor} today={data.today} seesType={seesType} onOpen={setCard} />
            : <Week items={items} anchor={anchor} today={data.today} zone={data.me.zone} hours={data.me.hours} seesType={seesType} onOpen={setCard} />)}
          {view === 'list' && <List items={items} start={viewDays('list', anchor).from} today={data.today} seesType={seesType} onOpen={setCard} />}
        </div>
        {/* The side column has the calendar's height (AGENDA_H) in every view, the
            list included: Coming up fills what is left under the small month and
            shows the items that fit (owner, 31 October 2026). */}
        <div className="min-w-0">
          <div className="flex flex-col gap-4 lg:h-(--agenda-h)" style={{ ['--agenda-h' as string]: `${AGENDA_H}px` }}>
            {view !== 'month' && !phone && <MiniMonth anchor={anchor} today={data.today} onPick={d => go(view, d)} />}
            <ComingUp items={items} today={data.today} onOpen={setCard} />
          </div>
        </div>
      </div>

      {open && !editing && (
        <ItemCard item={open} me={data.me} today={data.today} holidays={holidays} onClose={() => setCard(null)} startConfirm={!!data.startConfirm}
          manage={drawer && drawerApi && open.drawerEdit ? {
            onEdit: () => { setDrawerEdit(open.drawerEdit!); setCard(null) },
            onDelete: (scope?: Scope) => drawerApi.remove({ id: open.drawerEdit!.id, occurrence: open.drawerEdit!.occurrence && scope ? { day: open.drawerEdit!.occurrence, scope } : null }),
            series: !!open.drawerEdit.occurrence,
            onDeleted: t => { setCard(null); say({ text: t }); if (linked) router.refresh() },
          } : edit && data.create && open.edit ? {
            onEdit: () => setEditing(open.edit!),
            onDelete: () => edit.remove({ id: open.edit!.id }),
            onDeleted: t => { setCard(null); say({ text: t }); if (linked) router.refresh() },
          } : undefined}
          google={drawerApi?.answers && open.detail ? {
            answers: drawerApi.answers, answer: drawerApi.answer,
            onGone: () => { setCard(null); say({ text: 'That event was deleted in Google Calendar, so it is off the Agenda too.' }); if (linked) router.refresh() },
            onAnswered: t => { say({ text: t }); if (linked) router.refresh() },
          } : undefined} />
      )}
      {drawer && drawerApi && (creating || drawerEdit) && (
        <EventDrawer key={drawerEdit?.id ?? (draft?.title != null ? 'draft' : 'new')} setup={drawer} editing={drawerEdit} preset={drawerEdit ? null : draft} today={data.today} api={drawerApi}
          onClose={() => { setCreating(false); setDrawerEdit(null); dropDraft() }}
          onDone={t => { setCreating(false); setDrawerEdit(null); dropDraft(); say({ text: t }); if (linked) router.refresh() }} />
      )}
      {!drawer && creating && data.create && (
        <NewEventDialog setup={data.create} api={api} onClose={() => setCreating(false)}
          onDone={t => { setCreating(false); say({ text: t }); if (linked) router.refresh() }} />
      )}
      {editing && edit && data.create && (
        <NewEventDialog key={editing.id} setup={data.create} editing={editing} api={i => edit.update({ ...i, id: editing.id })} onClose={() => setEditing(null)}
          onDone={t => { setEditing(null); setCard(null); say({ text: t }); if (linked) router.refresh() }} />
      )}
      <Toast toast={toast} />
    </div>
  )
}

// ── 8A ──────────────────────────────────────────────────────────────────────

function Month({ items, anchor, today, onOpen, onMore }: { items: AgendaItem[]; anchor: string; today: string; onOpen: (id: string) => void; onMore: (day: string) => void }) {
  const cells = monthCells(items, anchor, today)
  return (
    <div className="bg-white border border-[var(--panel-border)] rounded-[14px] overflow-hidden flex flex-col" style={{ height: AGENDA_H }}>
      <div className="grid grid-cols-[34px_repeat(7,minmax(0,1fr))] bg-subtle border-b border-[var(--panel-border)]">
        <div className={`px-2.5 py-2 leading-[normal] ${LABEL}`}>W</div>
        {DOWS.map(d => <div key={d} className={`px-2.5 py-2 leading-[normal] ${LABEL}`}>{d}</div>)}
      </div>
      <div className="grid grid-cols-[34px_repeat(7,minmax(0,1fr))] auto-rows-[minmax(0,1fr)] flex-1 min-h-0">
        {cells.map((d, i) => [
          i % 7 === 0 && <div key={`w${d.day}`} className="box-border border-r border-b border-[var(--row-rule)] pt-[11px] text-center text-[11px] font-bold leading-[normal] text-tn-teal tabular-nums lining-nums">{weekNumber(d.day)}</div>,
          (
          <div key={d.day} className={`min-h-0 overflow-hidden box-border border-r border-b border-[var(--row-rule)] pt-1.5 px-1.5 pb-2 flex flex-col gap-[3px] min-w-0 ${d.inMonth ? 'bg-white' : 'bg-[#faf9f5]'}`}>
            <div className="flex items-center justify-between gap-1 min-h-6">
              <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[12px] font-bold leading-[normal] tabular-nums lining-nums ${d.today ? 'bg-tn-primary text-[#ffffff]' : d.inMonth ? 'text-tn-ink' : 'text-[#cbd2da]'}`}>{d.n}</span>
              {d.out.length > 0 && (
                <button type="button" title={d.outTip} aria-label={d.outTip} onClick={() => onOpen(d.out[0].id)} className="flex items-center border-0 bg-transparent p-0 cursor-pointer">
                  {d.out.map(o => <span key={o.id} className="w-6 h-6 rounded-full -ml-[5px] border-2 border-white text-tn-ink text-[8.5px] font-extrabold leading-[normal] flex items-center justify-center" style={{ background: o.color }}>{o.ini}</span>)}
                </button>
              )}
            </div>
            {d.items.map(it => (
              <button key={it.id} type="button" title={it.title} onClick={() => onOpen(it.id)}
                className="flex items-center gap-[5px] border-0 rounded-[6px] px-1.5 py-[3px] font-sans text-[11.5px] font-semibold leading-[normal] cursor-pointer text-left min-w-0"
                style={{ background: it.look.bg, color: it.look.fg }}>
                {it.look.yrs ? <Anni yrs={it.look.yrs} size={14} compact /> : it.look.flag ? <span className="flex-none text-[11px] leading-none">{it.look.flag}</span> : it.look.d && <Icon d={it.look.d} size={11} width={2.4} className="flex-none" />}
                <span className="overflow-hidden text-ellipsis whitespace-nowrap">{it.label}</span>
                {it.meet && <CallIcon zoom={it.zoom} size={13} className="ml-auto flex-none" />}
              </button>
            ))}
            {d.more > 0 && <button type="button" onClick={() => onMore(d.day)} className="border-0 bg-transparent px-1.5 py-px text-left text-[11.5px] font-bold leading-[normal] text-tn-teal cursor-pointer">+{d.more} more</button>}
          </div>
          ),
        ])}
      </div>
    </div>
  )
}

// ── 8B ──────────────────────────────────────────────────────────────────────

/**
 * A timed event in the week (owner, 31 October 2026): the kind's icon, the
 * title and the Meet icon come first; the time shows only where there is room,
 * since the card's place on the grid already says when. The card measures its
 * own width: too narrow for a title, it keeps the icon alone.
 */
function WeekCard({ e, onOpen }: { e: WeekEvent; onOpen: (id: string) => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [w, setW] = useState(200)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([x]) => setW(x.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const iconOnly = w < 40, meet = e.meet && w >= 80
  const icon = e.look.d ? <Icon d={e.look.d} size={13} width={2.3} className="flex-none" /> : null
  return (
    <button ref={ref} type="button" title={`${e.title}, ${e.time}`} aria-label={`${e.title}, ${e.time}`} onClick={() => onOpen(e.id)}
      className={`absolute border-0 border-l-2 border-white rounded-[8px] text-left cursor-pointer flex overflow-hidden ${iconOnly ? 'justify-center px-0 py-[5px]' : e.short ? 'items-center px-[7px] py-0' : 'flex-col gap-0.5 px-[7px] py-[5px]'}`}
      style={{ top: e.top, height: e.height, left: `calc(${(e.lane / e.lanes) * 100}% + 2px)`, width: `calc(${100 / e.lanes}% - 4px)`, background: e.look.bg, color: e.look.fg }}>
      {iconOnly ? icon : e.short ? (
        <span className="flex items-center gap-1.5 min-w-0 w-full">
          {icon}
          <span className="flex-1 min-w-0 text-[11.5px] font-bold leading-[1.25] whitespace-nowrap overflow-hidden text-ellipsis">{e.title}</span>
          {w >= 170 && <span className="flex-none text-[10.5px] leading-[normal] opacity-85 whitespace-nowrap">{e.start}</span>}
          {meet && <CallIcon zoom={e.zoom} size={14} className="flex-none" />}
        </span>
      ) : (
        <>
          <span className="flex items-start gap-1.5 min-w-0">
            {icon && <span className="flex-none mt-px">{icon}</span>}
            <span className="flex-1 min-w-0 text-[11.5px] font-bold leading-[1.25] line-clamp-2 break-words">{e.title}</span>
            {meet && e.height < 90 && <CallIcon zoom={e.zoom} size={15} className="flex-none" />}
          </span>
          {e.lanes === 1 && w >= 90 && <span className="text-[10.5px] leading-[normal] opacity-85 whitespace-nowrap overflow-hidden text-ellipsis">{e.time}</span>}
          {meet && e.height >= 90 && <CallIcon zoom={e.zoom} size={16} className="absolute right-[5px] bottom-[5px]" />}
        </>
      )}
    </button>
  )
}

/** The current minute in a zone, moving every 30 seconds; null until mounted, so the server never draws a time. */
function useNow(zone: string): { date: string; minutes: number } | null {
  const [now, setNow] = useState<{ date: string; minutes: number } | null>(null)
  useEffect(() => {
    const tick = () => setNow(localOf(Date.now(), zone))
    const first = setTimeout(tick, 0), t = setInterval(tick, 30_000)
    return () => { clearTimeout(first); clearInterval(t) }
  }, [zone])
  return now
}

function Week({ items, anchor, today, zone, hours, seesType, onOpen }: { items: AgendaItem[]; anchor: string; today: string; zone: string; hours?: WorkingHours; seesType: (x: AgendaItem) => boolean; onOpen: (id: string) => void }) {
  const wk = weekModel(items, anchor, today, seesType)
  const now = useNow(zone)
  const line = now ? nowLine(wk, now) : null
  // The all-day band: three rows and "+N more" until opened; a new week closes it.
  const [allOpen, setAllOpen] = useState(false)
  const [weekSeen, setWeekSeen] = useState(anchor)
  if (weekSeen !== anchor) { setWeekSeen(anchor); setAllOpen(false) }
  const folds = wk.rows > ALL_DAY_ROWS
  const bars = folds && !allOpen ? wk.bars.filter(b => b.row <= ALL_DAY_ROWS) : wk.bars
  const lastRow = folds && !allOpen ? ALL_DAY_ROWS + 1 : Math.max(1, wk.rows)
  // Seven hours at a time, centred on the line at the current time (3.5 before,
  // 3.5 after) and following it as it moves, until the person scrolls; with
  // today not in the week, it opens where their working day starts (owner, 31
  // October 2026). A new week shown follows the line again.
  const box = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const startOfWork = Math.min(...Object.values(hours ?? {}).map(b => b?.[0]?.[0] ?? 1440), 8 * 60) / 60
  useEffect(() => { follow.current = true }, [anchor])
  useEffect(() => {
    const b = box.current
    if (b && follow.current) b.scrollTop = Math.max(0, line ? line.top - b.clientHeight / 2 : startOfWork * WEEK_ROW)
  }, [anchor, line?.top, startOfWork]) // eslint-disable-line react-hooks/exhaustive-deps
  const stop = () => { follow.current = false }
  return (
    <div className="bg-white border border-[var(--panel-border)] rounded-[14px] overflow-hidden flex flex-col" style={{ height: AGENDA_H }}>
      <div className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))] bg-subtle border-b border-[var(--panel-border)]">
        <div />
        {wk.heads.map(h => (
          <div key={h.n} className="p-2 flex items-baseline gap-1.5 leading-[normal]">
            <span className={LABEL}>{h.d}</span>
            <span className={`font-(family-name:--font-display) font-black text-[16px] ${h.today ? 'text-[#c8323d]' : 'text-tn-ink'}`}>{h.n}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))] auto-rows-[26px] gap-y-1 py-2 border-b border-[var(--panel-border)]">
        <div className="col-start-1 row-start-1 text-[10.5px] text-muted px-2 py-[5px] font-bold leading-[normal]">ALL DAY</div>
        {folds && (
          <button type="button" aria-expanded={allOpen} aria-label={allOpen ? 'Show fewer all-day items' : 'Show all all-day items'} onClick={() => setAllOpen(o => !o)}
            className="col-start-1 mx-3.5 border-0 rounded-[7px] bg-subtle text-muted cursor-pointer flex items-center justify-center hover:text-tn-ink"
            style={{ gridRow: lastRow }}>
            <Icon d={allOpen ? 'M18 15l-6-6-6 6' : 'M6 9l6 6 6-6'} size={15} width={2.4} />
          </button>
        )}
        {folds && !allOpen && wk.hidden.map((n, i) => n > 0 && (
          <button key={`more${i}`} type="button" onClick={() => setAllOpen(true)}
            className="mx-1 border-0 rounded-[7px] bg-transparent px-[9px] text-left text-[12px] font-bold leading-[normal] text-tn-teal cursor-pointer hover:bg-tn-teal-soft"
            style={{ gridColumn: i + 2, gridRow: ALL_DAY_ROWS + 1 }}>
            +{n} more
          </button>
        ))}
        {bars.map(b => (
          <button key={b.id} type="button" title={b.title} onClick={() => onOpen(b.id)}
            className="mx-1 border-0 rounded-[7px] px-[9px] text-[12px] font-bold leading-[normal] flex items-center gap-1.5 cursor-pointer min-w-0 text-left"
            style={{ gridColumn: b.col, gridRow: b.row, background: b.look.bg, color: b.look.fg }}>
            {b.look.yrs ? <Anni yrs={b.look.yrs} size={16} compact /> : b.look.flag ? <span className="flex-none text-[12px] leading-none">{b.look.flag}</span> : b.look.d && <Icon d={b.look.d} size={12} width={2.4} className="flex-none" />}
            <span className="overflow-hidden text-ellipsis whitespace-nowrap">{b.label}</span>
          </button>
        ))}
      </div>
      <div ref={box} onWheel={stop} onTouchMove={stop} onKeyDown={stop} className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
      <div className="relative grid grid-cols-[64px_repeat(7,minmax(0,1fr))]">
        <div className="flex flex-col">
          {wk.hours.map(h => <div key={h} className="h-20 box-border px-2 py-0.5 text-[10.5px] text-muted leading-[normal] tabular-nums lining-nums border-t border-[#f1f3f6]">{h}</div>)}
        </div>
        {wk.cols.map((c, i) => (
          <div key={i} className={`relative border-l border-[var(--row-rule)] ${c.weekend ? 'bg-[#faf9f5]' : 'bg-white'}`}>
            {wk.hours.map(h => <div key={h} className="h-20 box-border border-t border-[#f1f3f6]" />)}
            {hours && offHours(wk.days[i], hours).map(([top, height]) => (
              <div key={top} aria-hidden="true" className="absolute left-0 right-0 pointer-events-none bg-[repeating-linear-gradient(135deg,rgba(1,35,88,.045)_0_6px,rgba(1,35,88,.02)_6px_12px)]" style={{ top, height }} />
            ))}
            {line?.col === i && (
              <div aria-hidden="true" className="absolute left-0 right-0 z-[2] h-0.5 -mt-px bg-[#c8323d] pointer-events-none" style={{ top: line.top }}>
                <span className="absolute -left-[5px] -top-1 w-2.5 h-2.5 rounded-full bg-[#c8323d]" />
              </div>
            )}
            {c.events.map(e => <WeekCard key={e.id} e={e} onOpen={onOpen} />)}
          </div>
        ))}
      </div>
      </div>
    </div>
  )
}

// ── 8C ──────────────────────────────────────────────────────────────────────

function List({ items, start, today, seesType, onOpen }: { items: AgendaItem[]; start: string; today: string; seesType: (x: AgendaItem) => boolean; onOpen: (id: string) => void }) {
  const days = listDays(items, start, today, seesType)
  if (!days.length) return <p className="m-0 bg-white border border-[var(--panel-border)] rounded-[14px] px-5 py-4 text-[13px] text-muted">Nothing on these two weeks.</p>
  return (
    <div className="flex flex-col gap-3">
      {days.map(g => (
        <div key={g.day} className="grid grid-cols-1 md:grid-cols-[120px_minmax(0,1fr)] gap-1.5 md:gap-3.5 items-start">
          {/* On a phone the day sits above its rows, so the names have the width. */}
          <div className="flex md:flex-col items-baseline md:items-stretch gap-2 md:gap-0 md:pt-2.5 leading-[normal]">
            <span className={`font-(family-name:--font-display) font-black text-[16px] ${g.today ? 'text-[#c8323d]' : 'text-tn-ink'}`}>{g.title}</span>
            <span className="text-[12px] text-muted">{g.sub}</span>
          </div>
          <Rows rows={g.rows} onOpen={onOpen} />
        </div>
      ))}
    </div>
  )
}

function Rows({ rows, onOpen }: { rows: ListDay['rows']; onOpen: (id: string) => void }) {
  return (
    <div className="bg-white border border-[var(--panel-border)] rounded-[14px] overflow-hidden">
      {rows.map(it => (
        <button key={it.id} type="button" onClick={() => onOpen(it.id)} className="w-full flex items-center gap-3 border-0 border-b border-[var(--row-rule)] bg-white px-3.5 py-[11px] cursor-pointer text-left leading-[normal] whitespace-nowrap hover:bg-[#f8f7f3]">
          {it.yrs ? <Anni yrs={it.yrs} size={30} compact /> : <span className="w-[30px] h-[30px] rounded-[9px] flex items-center justify-center flex-none" style={{ background: it.bg, color: it.fg }}>{it.flag ? <span className="text-[16px] leading-none">{it.flag}</span> : <Icon d={it.d} size={15} width={2.2} />}</span>}
          <span className="flex-1 min-w-0 flex flex-col gap-0.5">
            <span className="font-(family-name:--font-display) font-extrabold text-[13.5px] text-tn-ink overflow-hidden text-ellipsis">{it.label}</span>
            <span className="text-[12px] text-muted overflow-hidden text-ellipsis">{it.sub}</span>
          </span>
          {it.meet && <CallIcon zoom={it.zoom} size={20} className="flex-none" />}
          <span className="text-[12px] text-foreground whitespace-nowrap tabular-nums lining-nums">{it.time}</span>
        </button>
      ))}
    </div>
  )
}

// ── 8A on a phone ───────────────────────────────────────────────────────────

/** The month with a dot per kind on each day; the day tapped (today at first) is listed under it. */
function MonthPhone({ items, anchor, today, seesType, pick, onPick, onOpen }: {
  items: AgendaItem[]; anchor: string; today: string; seesType: (x: AgendaItem) => boolean
  pick: string | null; onPick: (day: string) => void; onOpen: (id: string) => void
}) {
  const month = anchor.slice(0, 7)
  const cells = monthCells(items, anchor, today)
  const sel = pick?.startsWith(month) ? pick : today.startsWith(month) ? today : `${month}-01`
  const first = listDays(items, sel, today, seesType)[0]
  const rows = first?.day === sel ? first.rows : []
  return (
    <div className="flex flex-col gap-3">
      <div className="bg-white border border-[var(--panel-border)] rounded-[14px] overflow-hidden">
        <div className="grid grid-cols-7 bg-subtle border-b border-[var(--panel-border)]">
          {DOWS.map(d => <div key={d} className={`py-2 text-center leading-[normal] ${LABEL}`}>{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {cells.map(d => {
            const on = d.day === sel
            return (
              <button key={d.day} type="button" disabled={!d.inMonth} aria-pressed={on} aria-label={fday(d.day)} onClick={() => onPick(d.day)}
                className={`h-[54px] border-0 border-r border-b border-[var(--row-rule)] flex flex-col items-center pt-1.5 gap-1 cursor-pointer disabled:cursor-default ${on ? 'bg-tn-teal-soft' : d.inMonth ? 'bg-white' : 'bg-[#faf9f5]'}`}>
                <span className={`w-7 h-7 rounded-full flex items-center justify-center text-[13px] font-bold leading-[normal] tabular-nums lining-nums ${d.today ? 'bg-tn-primary text-[#ffffff]' : d.inMonth ? 'text-tn-ink' : 'text-[#cbd2da]'}`}>{d.n}</span>
                {d.inMonth && (
                  <span className="flex items-center gap-[3px]">
                    {dayKinds(items, d.day).map(k => {
                      // An anniversary keeps its HR badge here too, the year of the first one that day.
                      const yrs = k === 'anni' ? items.find(x => x.k === 'anni' && x.a === d.day)?.yrs : undefined
                      return yrs ? <Anni key={k} yrs={yrs} size={12} compact /> : <span key={k} className="w-[5px] h-[5px] rounded-full self-center" style={{ background: KIND[k].swatch }} />
                    })}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
      <div className="flex items-baseline gap-2 leading-[normal]">
        <span className={`font-(family-name:--font-display) font-black text-[16px] ${sel === today ? 'text-[#c8323d]' : 'text-tn-ink'}`}>{fday(sel)}</span>
        {sel === today && <span className="text-[12px] text-muted">Today</span>}
      </div>
      {rows.length ? <Rows rows={rows} onOpen={onOpen} /> : <p className="m-0 bg-white border border-[var(--panel-border)] rounded-[14px] px-4 py-3.5 text-[13px] text-muted">Nothing on this day.</p>}
    </div>
  )
}

// ── 8B on a phone ───────────────────────────────────────────────────────────

/** The week's seven days one under the other, each with its items as the List shows them (owner, 2026-10-23). */
function WeekPhone({ items, anchor, today, seesType, onOpen }: { items: AgendaItem[]; anchor: string; today: string; seesType: (x: AgendaItem) => boolean; onOpen: (id: string) => void }) {
  const { from } = viewDays('week', anchor)
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(from, i)
    const first = listDays(items, d, today, seesType)[0]
    return { day: d, rows: first?.day === d ? first.rows : [] }
  })
  return (
    <div className="flex flex-col gap-3">
      {days.map(g => (
        <div key={g.day} className="flex flex-col gap-1.5">
          <div className="flex items-baseline gap-2 leading-[normal]">
            <span className={`font-(family-name:--font-display) font-black text-[15px] ${g.day === today ? 'text-[#c8323d]' : 'text-tn-ink'}`}>{fday(g.day)}</span>
            {g.day === today && <span className="text-[12px] text-muted">Today</span>}
          </div>
          {g.rows.length ? <Rows rows={g.rows} onOpen={onOpen} /> : <span className="text-[12.5px] text-muted">Nothing on this day.</span>}
        </div>
      ))}
    </div>
  )
}

// ── Coming up ───────────────────────────────────────────────────────────────

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** The small month: the week shown and today marked; arrows move the month, a day opens its week.
 * Each row starts with its week number, as the big month's W column (owner, 8 November 2026). */
function MiniMonth({ anchor, today, onPick }: { anchor: string; today: string; onPick: (day: string) => void }) {
  const [month, setMonth] = useState(anchor.slice(0, 7) + '-01')
  const [seen, setSeen] = useState(anchor)
  // Following the big calendar: a week picked elsewhere brings its month here.
  if (seen !== anchor) { setSeen(anchor); setMonth(anchor.slice(0, 7) + '-01') }
  const weeks = miniMonth(month, anchor, today)
  const step = (n: number) => { const [y, m] = month.split('-').map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1)); setMonth(t.toISOString().slice(0, 10)) }
  return (
    <div className="bg-white border border-[var(--panel-border)] rounded-[14px] p-4 flex flex-col gap-2.5">
      <div className="flex items-center justify-between leading-[normal]">
        <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">{MONTHS[Number(month.slice(5, 7)) - 1]} {month.slice(0, 4)}</span>
        <div className="flex items-center gap-0.5">
          <button type="button" aria-label="Previous month" onClick={() => step(-1)} className="w-7 h-7 border-0 rounded-[8px] bg-transparent cursor-pointer text-tn-ink flex items-center justify-center hover:bg-subtle"><Icon d="M15 18l-6-6 6-6" size={15} width={2.2} /></button>
          <button type="button" aria-label="Next month" onClick={() => step(1)} className="w-7 h-7 border-0 rounded-[8px] bg-transparent cursor-pointer text-tn-ink flex items-center justify-center hover:bg-subtle"><Icon d="M9 6l6 6-6 6" size={15} width={2.2} /></button>
        </div>
      </div>
      <div className="grid grid-cols-[22px_repeat(7,minmax(0,1fr))] text-center">
        <span className={`${LABEL} py-1`}>W</span>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i} className={`${LABEL} py-1`}>{d}</span>)}
      </div>
      <div className="flex flex-col gap-0.5">
        {weeks.map(w => (
          <div key={w.start} className={`grid grid-cols-[22px_repeat(7,minmax(0,1fr))] rounded-[9px] ${w.shown ? 'bg-tn-teal-soft' : 'hover:bg-subtle'}`}>
            <button type="button" onClick={() => onPick(w.start)} aria-label={`Week ${weekNumber(w.start)}`}
              className="h-8 border-0 bg-transparent cursor-pointer flex items-center justify-center p-0 text-[11px] font-bold leading-[normal] text-tn-teal tabular-nums lining-nums">{weekNumber(w.start)}</button>
            {w.days.map(d => (
              <button key={d.day} type="button" onClick={() => onPick(d.day)} aria-label={d.day} aria-current={d.today ? 'date' : undefined}
                className="h-8 border-0 bg-transparent cursor-pointer flex items-center justify-center p-0">
                <span className={`w-7 h-7 rounded-full flex items-center justify-center text-[12.5px] font-bold leading-[normal] tabular-nums lining-nums ${d.today ? 'bg-tn-primary text-[#ffffff]' : w.shown ? 'text-tn-teal' : d.inMonth ? 'text-tn-ink' : 'text-[#cbd2da]'}`}>{d.n}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * The next two weeks, as many as fit. The rows wrap into a second column that
 * is cut off, so a row never shows in half; a group's title travels with its
 * first row. On a phone the column has no height and everything shows.
 */
function ComingUp({ items, today, onOpen }: { items: AgendaItem[]; today: string; onOpen: (id: string) => void }) {
  const groups = comingUp(items, today)
  const row = (it: (typeof groups)[number]['items'][number]) => (
    <button key={it.id} type="button" onClick={() => onOpen(it.id)} className="w-full flex items-center gap-2.5 border-0 bg-transparent py-[7px] px-0 cursor-pointer text-left leading-[normal]">
      {it.yrs ? <Anni yrs={it.yrs} size={22} compact />
        : it.d ? <span className="w-[22px] h-[22px] rounded-[6px] flex items-center justify-center flex-none" style={{ background: it.bg, color: it.fg }}><Icon d={it.d} size={12} width={2.4} /></span>
        : <span className="w-[22px] h-[22px] flex items-center justify-center flex-none"><span className="w-2 h-2 rounded-full" style={{ background: it.c }} /></span>}
      <span className="flex-1 min-w-0 text-[13px] text-tn-ink font-semibold overflow-hidden text-ellipsis whitespace-nowrap">{it.label}</span>
      <span className="text-[11.5px] text-muted whitespace-nowrap">{it.when}</span>
    </button>
  )
  return (
    <div className="bg-white border border-[var(--panel-border)] rounded-[14px] p-4 flex flex-col gap-3 lg:flex-1 lg:min-h-0">
      <div className="flex items-baseline justify-between leading-[normal]">
        <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">Coming up</span>
        <span className="text-[11.5px] text-muted">Next 14 days</span>
      </div>
      <div className="flex flex-col flex-wrap content-start gap-x-8 overflow-hidden min-h-0 flex-1">
        {groups.flatMap((g, gi) => [
          <div key={g.title} className={`w-full flex flex-col ${gi ? 'pt-3' : ''}`}>
            <span className={`leading-[normal] mb-1 ${LABEL}`}>{g.title}</span>
            {row(g.items[0])}
          </div>,
          ...g.items.slice(1).map(row),
        ])}
        {!groups.length && <span className="text-[12.5px] text-muted">Nothing in the next two weeks.</span>}
      </div>
    </div>
  )
}

// ── 8D ──────────────────────────────────────────────────────────────────────

type Done = { ok: true; toast: string } | { ok: false; error: string }
/** The card's Edit and Delete, for an event the viewer may manage. */
interface Manage { onEdit: () => void; onDelete: (scope?: Scope) => Promise<Done>; onDeleted: (toast: string) => void; /** One occurrence of a series: Delete asks which ones. */ series?: boolean }
/** A drawer event's Google side: the guests' answers, a guest's own answer, and the event deleted in Google. */
interface CardGoogle {
  answers: NonNullable<DrawerApi['answers']>; answer?: DrawerApi['answer']
  onGone: () => void; onAnswered: (toast: string) => void
}

/** The small white row actions (the "Open in Google Calendar" link's look): green symbol, navy words. */
const ROW_BTN = BTN.smallWhite

function ItemCard({ item, me, today, holidays, onClose, manage, google, startConfirm = false }: {
  item: AgendaItem; me: AgendaData['me']; today: string; holidays: ReadonlySet<string>; onClose: () => void
  manage?: Manage; google?: CardGoogle; startConfirm?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  useModal(true, box, onClose)
  const client = useIsClient()
  const [confirm, setConfirm] = useState(startConfirm && !!manage)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [answers, setAnswers] = useState<Record<string, Answer> | null>(null)
  const [myAnswer, setMyAnswer] = useState<Answer | null>(item.detail?.myAnswer ?? null)
  const [answering, setAnswering] = useState(false)
  const [scoping, setScoping] = useState(false)
  const eventId = item.detail?.onGoogle ? item.detail.eventId : null
  // Opening the card reads the guests' answers from Google, and finds an event deleted there.
  useEffect(() => {
    if (eventId == null || !google) return
    let live = true
    google.answers({ id: eventId }).then(r => {
      if (!live || !r.ok) return
      if (r.gone) google.onGone()
      else setAnswers(r.answers)
    }).catch(() => { /* the stored answers stand */ })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId])
  if (!client) return null
  const c = cardOf(item, { meId: me.id, superAdmin: me.superAdmin, today, zone: me.zone, holidays })
  const what = item.k === 'ms' ? 'milestone' : item.k === 'chg' ? 'schedule change' : 'event'
  const remove = async (scope?: Scope) => {
    if (!manage || busy) return
    setBusy(true); setError(null)
    try {
      const r = await manage.onDelete(scope)
      if (r.ok) manage.onDeleted(r.toast)
      else setError(r.error)
    } catch {
      setError('That did not go through. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }
  return createPortal(
    <div className={`fixed inset-0 z-[70] ${MODAL_BACKDROP} flex items-center justify-center p-7`} onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={c.title} className={`w-full max-w-[440px] ${MODAL_PANEL} overflow-hidden flex flex-col leading-[normal]`}>
        <div className="h-1.5" style={{ background: c.band }} />
        <div className="pt-[18px] px-5 pb-5 flex flex-col gap-3.5">
          <div className="flex items-start gap-3">
            {c.yrs ? <Anni yrs={c.yrs} size={44} /> : (
              <span className={`w-10 h-10 flex items-center justify-center flex-none font-(family-name:--font-display) font-extrabold text-[13px] ${c.round ? 'rounded-full' : 'rounded-[12px]'}`} style={{ background: c.icBg, color: c.icFg }}>
                {c.ini ?? (c.flag ? <span className="text-[20px] leading-none">{c.flag}</span> : <Icon d={c.d} size={18} width={2} />)}
              </span>
            )}
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              <span className="font-(family-name:--font-display) font-extrabold text-[10.5px] tracking-[.08em] uppercase" style={{ color: c.kindFg }}>{c.kind}</span>
              <span className="font-(family-name:--font-display) font-extrabold text-[18px] text-tn-ink leading-[1.3]">{c.title}</span>
            </div>
            <CloseButton onClick={onClose} />
          </div>
          <div className="flex flex-col gap-[9px]">
            {c.rows.map((r, i) => (
              <div key={i} className="flex gap-2.5 items-start text-[13px] text-foreground leading-[1.5]">
                <Icon d={r.d} size={15} color="#8593a4" width={2} className="flex-none mt-0.5" />
                <span className="flex flex-col gap-0.5 min-w-0">
                  <span className="[text-wrap:pretty]">{r.b && <b className={`text-tn-ink ${r.bold ? 'font-bold' : 'font-normal'}`}>{r.b}</b>}{r.t}</span>
                  {r.sub && <span className="text-[12.5px] text-muted [text-wrap:pretty]">{r.sub}</span>}
                </span>
              </div>
            ))}
          </div>
          {c.detail && <DetailTop detail={c.detail} meet={c.meet} answers={answers} />}
          {c.meet && !c.detail && (
            <a href={c.meet} target="_blank" rel="noopener noreferrer"
              className="group flex items-center gap-[13px] rounded-[14px] border border-[var(--panel-border)] bg-[#f8f9fb] px-4 py-3.5 no-underline hover:border-tn-teal">
              <CallIcon zoom={isZoomLink(c.meet)} size={34} className="flex-none" />
              <span className="min-w-0 flex-1 flex flex-col gap-0.5">
                <span className="text-[10px] font-bold uppercase tracking-[.08em] text-muted">{isZoomLink(c.meet) ? 'Join with Zoom' : 'Join with Google Meet'}</span>
                <span className="truncate text-[14px] font-semibold text-tn-ink group-hover:underline">{c.meet.replace(/^https?:\/\//, '')}</span>
              </span>
              <Icon d="M7 17L17 7M7 7h10v10" size={15} color="#8593a4" width={2} className="flex-none" />
            </a>
          )}
          {c.desc && <div className="text-[13px] text-foreground leading-[1.55] bg-subtle rounded-[10px] px-3 py-2.5 [text-wrap:pretty]">{c.desc}</div>}
          {c.foot && <div className="text-[12px] text-muted leading-[1.5]">{c.foot}</div>}
          {c.detail && (
            <DetailFoot detail={c.detail} by={item.by ?? null} myAnswer={myAnswer} busy={answering}
              onAnswer={google?.answer ? async a => {
                const before = myAnswer
                setMyAnswer(a); setAnswering(true)
                try {
                  const r = await google.answer!({ id: c.detail!.eventId, answer: a })
                  if (r.ok) google.onAnswered(r.toast)
                  else { setMyAnswer(before); setError(r.error) }
                } catch {
                  setMyAnswer(before); setError('That did not go through. Check your connection and try again.')
                } finally {
                  setAnswering(false)
                }
              } : undefined} />
          )}
          {error && !confirm && <p role="alert" className="m-0 text-[12.5px] font-semibold text-[#c8323d]">{error}</p>}
          {confirm && manage ? (
            <div role="alertdialog" aria-label={`Delete this ${what}?`} className="flex flex-col gap-2.5 border border-[#f3c9cd] bg-[#fdf5f6] rounded-[12px] px-3.5 py-3">
              <span className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink">Delete this {what}?</span>
              <span className="text-[13px] text-foreground leading-[1.5] [text-wrap:pretty]">
                It comes off the Agenda for everyone{item.edit?.google ? ', and off the team Google Calendar' : item.evType && item.onGoogle ? ', and off Google Calendar, which tells the guests' : ''}. This cannot be undone.
              </span>
              {error && <p role="alert" className="m-0 text-[12.5px] font-semibold text-[#c8323d]">{error}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" disabled={busy} onClick={() => { setConfirm(false); setError(null) }} className={`${BTN_MODAL_WHITE} cursor-pointer`}>Keep it</button>
                <button type="button" disabled={busy} onClick={() => void remove()}
                  className={`${BTN.danger} disabled:opacity-45 disabled:cursor-not-allowed`}>
                  {busy ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </div>
          ) : (c.button || manage) && (
            <div className="flex justify-end gap-2 flex-wrap">
              {manage && <>
                <button type="button" onClick={() => (manage.series ? setScoping(true) : setConfirm(true))} className={ROW_BTN}>
                  <Icon d={ICON.trash} size={14} color={BTN_ICON.white} width={2.2} />Delete
                </button>
                <button type="button" onClick={manage.onEdit} className={ROW_BTN}>
                  <Icon d={AG_ICON.edit} size={14} color={BTN_ICON.white} width={2.2} />Edit
                </button>
              </>}
              {c.button && (
                <a href={c.button.href} target="_blank" rel="noopener noreferrer" className={ROW_BTN}>
                  <Icon d={AG_ICON.ext} size={14} color="#1E9E6A" width={2.2} />{c.button.label}
                </a>
              )}
            </div>
          )}
        </div>
      </div>
      {scoping && manage && <ScopeChoice action="delete" busy={busy} onClose={() => setScoping(false)} onPick={sc => void remove(sc)} />}
    </div>,
    document.body,
  )
}
