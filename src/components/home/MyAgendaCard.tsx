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
const FRAME = 'flex-none w-full sm:w-[380px] box-border rounded-2xl border border-[#ffffff]/16 bg-[#ffffff]/[.08] px-[18px] py-4 flex flex-col gap-2.5 leading-[normal]'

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
  const n = data.today.length
  return (
    <div className={FRAME} aria-label="My agenda">
      <div className="flex items-baseline justify-between gap-2.5">
        <span className={LABEL}>My agenda · Today</span>
        {n > 0 && <span className="text-[12.5px] text-[#c9d4e6]">{n} {n === 1 ? 'thing' : 'things'}</span>}
      </div>
      {data.today.map(r => <Row key={r.id} r={r} past={past.has(r.id)} badge={badge?.id === r.id ? badge.text : null} linked={linked} />)}
      {!n && <span className="text-[13.5px] text-[#ffffff]/85">Nothing on your agenda today</span>}
      <div className="h-px bg-[#ffffff]/14" />
      <span className={LABEL}>Next</span>
      {data.next.map(r => <Row key={r.id} r={r} past={false} badge={null} linked={linked} />)}
      {!data.next.length && <span className="text-[13px] text-[#c9d4e6]">Nothing in the next month.</span>}
      {linked && (
        <Link href="/agenda" className={`${DISPLAY} inline-flex items-center gap-1 self-start font-extrabold text-[13.5px] text-[#94C4C5] hover:text-[#ffffff]`}>
          Open my Agenda<Icon d="M9 6l6 6-6 6" size={14} width={2.2} />
        </Link>
      )}
    </div>
  )
}

function Row({ r, past, badge, linked }: { r: MyRow; past: boolean; badge: string | null; linked: boolean }) {
  const tile = TILE[r.k] ?? TILE.event!
  const body = (
    <>
      <span className={`w-16 flex-none ${DISPLAY} font-black text-[15px] leading-[1.1] text-[#ffffff] tabular-nums ${past ? 'opacity-50' : ''}`}>
        {r.top && <span className="block text-[10.5px] font-extrabold tracking-[.08em] uppercase text-[#94C4C5]">{r.top}</span>}
        {r.big}
      </span>
      <span aria-hidden="true" className={`h-8 rounded-[9px] flex items-center justify-center flex-none gap-px ${r.flags.length > 1 ? 'w-11' : 'w-8'}`} style={{ background: tile.bg, color: tile.fg }}>
        {r.flags.length ? r.flags.map(f => <span key={f} className="text-[14px] leading-none">{f}</span>) : <Icon d={r.d} size={16} width={2} />}
      </span>
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className={`${DISPLAY} font-extrabold text-[14px] leading-[1.25] text-[#ffffff]`}>
          <span className={past ? 'opacity-50' : ''}>{r.title}</span>
          {badge && <span className="ml-1.5 align-[2px] whitespace-nowrap rounded-full bg-[#F2C40A] px-[7px] py-px text-[10.5px] font-extrabold tracking-[.08em] uppercase text-[#012358]">{badge}</span>}
        </span>
        <span className="text-[12.5px] text-[#c9d4e6]">{r.sub}</span>
      </span>
    </>
  )
  const cls = 'flex items-center gap-2.5 rounded-[10px] -mx-1.5 px-1.5 py-1'
  // A click opens the Agenda on its day with its card open, as Team Agenda's rows do.
  return linked
    ? <Link href={`/agenda?view=week&d=${r.day}&e=${encodeURIComponent(r.id)}`} className={`${cls} transition-colors hover:bg-[#ffffff]/[.08] focus-visible:outline-2 focus-visible:outline-[#94C4C5]`}>{body}</Link>
    : <div className={cls}>{body}</div>
}
