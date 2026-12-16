'use client'

/**
 * My agenda, the right of Home's blue band (owner, 15 December 2026; it
 * replaced the clock card: clocking in and out stays in the top bar's clock
 * button). Only the viewer's own things, built on the server by
 * lib/agenda/my-agenda.ts: today in time order, then Next. Here the minute
 * ticks: the rows already over fade and the next one says "in 27 min".
 *
 * Navy in both themes, as the banner: fixed literal colours, never tokens
 * that remap in dark mode.
 */

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Icon } from '@/components/clocky/entries/ui'
import { hourIn } from '@/lib/home/day-banner'
import { myAgendaNow, type MyAgenda, type MyRow } from '@/lib/agenda/my-agenda'
import type { AgendaKind } from '@/lib/agenda/model'

const DISPLAY = 'font-(family-name:--font-display)'
const LABEL = `${DISPLAY} font-extrabold text-[11px] tracking-[.09em] uppercase text-[#94C4C5]`
const FRAME = 'flex-none w-full sm:w-[380px] box-border rounded-2xl border border-[#ffffff]/16 bg-[#ffffff]/[.08] px-3.5 py-3 flex flex-col gap-2 leading-[normal]'

/** The tiles on navy: the kinds' colours, lightened for the band. */
const TILE: Partial<Record<AgendaKind, { bg: string; fg: string }>> = {
  event: { bg: 'rgba(255,255,255,.14)', fg: '#ffffff' },
  chg: { bg: 'rgba(242,196,10,.2)', fg: '#F2C40A' },
  pto: { bg: 'rgba(169,155,212,.25)', fg: '#d9d1f5' },
  hol: { bg: 'rgba(255,255,255,.92)', fg: '#012358' },
}

export function MyAgendaCard({ data, zone, serverNow, frozen = false, linked = true }: {
  data: MyAgenda | 'unavailable'
  zone: string
  serverNow: string
  /** Design check and the manual: a frozen instant. */
  frozen?: boolean
  linked?: boolean
}) {
  const [nowMs, setNowMs] = useState(() => Date.parse(serverNow))
  useEffect(() => {
    if (frozen) return
    const tick = () => setNowMs(Date.now())
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 60_000)
    return () => { clearTimeout(first); clearInterval(id) }
  }, [frozen])

  if (data === 'unavailable') {
    return (
      <div className={FRAME} aria-label="My agenda">
        <span className={LABEL}>My agenda · Today</span>
        <p role="status" className="m-0 text-[13.5px] leading-[1.5] text-[#ffffff]/85">Your agenda could not be read just now. Reload the page in a moment.</p>
      </div>
    )
  }

  const { past, badge } = myAgendaNow(data.today, hourIn(new Date(nowMs), zone))
  // Compact (owner, 16 December 2026, option A): today with its line under, then the next two on one
  // line each, their detail on hover; the whole card is one link to the Agenda.
  const inner = (
    <>
      <div className="flex items-center justify-between gap-2.5">
        <span className={LABEL}>My agenda</span>
        {linked && <Icon d="M9 6l6 6-6 6" size={14} width={2.4} />}
      </div>
      {data.today.map(r => <Row key={r.id} r={r} today past={past.has(r.id)} badge={badge?.id === r.id ? badge.text : null} />)}
      {!data.today.length && <span className="text-[13px] text-[#ffffff]/85">Nothing on your agenda today</span>}
      {data.next.length > 0 && <div className="h-px bg-[#ffffff]/12" />}
      {data.next.map(r => <Row key={r.id} r={r} today={false} past={false} badge={null} />)}
    </>
  )
  return linked
    ? <Link href="/agenda" aria-label="My agenda: open the Agenda" className={`${FRAME} no-underline text-[#94C4C5] transition-colors hover:bg-[#ffffff]/[.13] hover:border-[#94C4C5]/60 focus-visible:outline-2 focus-visible:outline-[#94C4C5]`}>{inner}</Link>
    : <div className={FRAME} aria-label="My agenda">{inner}</div>
}

function Row({ r, today, past, badge }: { r: MyRow; today: boolean; past: boolean; badge: string | null }) {
  const tile = TILE[r.k] ?? TILE.event!
  // Today all day says "Today"; a timed row today its hour; Next its weekday and day.
  const allDayToday = today && r.s == null
  return (
    <div className="flex items-center gap-2.5" title={r.sub ? `${r.title}: ${r.sub}` : r.title}>
      <span className={`w-[54px] flex-none ${DISPLAY} font-black text-[12.5px] leading-[1.1] text-[#ffffff] tabular-nums whitespace-nowrap ${past ? 'opacity-50' : ''}`}>
        {allDayToday ? 'Today' : <>{r.top && <span className="mr-1 text-[10.5px] font-extrabold tracking-[.08em] uppercase text-[#94C4C5]">{r.top}</span>}{r.big}</>}
      </span>
      <span aria-hidden="true" className={`h-[26px] rounded-[7px] flex items-center justify-center flex-none gap-px ${r.flags.length > 1 ? 'w-[38px]' : 'w-[26px]'}`} style={{ background: tile.bg, color: tile.fg }}>
        {r.flags.length ? r.flags.map(f => <span key={f} className="text-[11.5px] leading-none">{f}</span>) : <Icon d={r.d} size={14} width={2} />}
      </span>
      <span className="flex-1 min-w-0 flex flex-col">
        <span className={`${DISPLAY} font-extrabold text-[13.5px] leading-[1.25] text-[#ffffff] ${today ? '' : 'truncate'}`}>
          <span className={past ? 'opacity-50' : ''}>{r.title}</span>
          {badge && <span className="ml-1.5 align-[2px] whitespace-nowrap rounded-full bg-[#F2C40A] px-[7px] py-px text-[10px] font-extrabold tracking-[.08em] uppercase text-[#012358]">{badge}</span>}
        </span>
        {today && r.sub && <span className="text-[12px] text-[#c9d4e6] truncate">{r.sub}</span>}
      </span>
    </div>
  )
}
