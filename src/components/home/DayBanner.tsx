'use client'

/**
 * Home's day banner (design_handoff_home, README "1. Banner / day timeline",
 * 25 October 2026). It replaced WelcomeBanner: the date and the greeting, a
 * line on what needs the person today, My agenda on the right, and the day's
 * track with the sun moving along it with the time and today's clock-ins as
 * gold bars. Everything in the person's own time zone; the server draws the
 * first paint and a one-minute tick keeps it moving.
 *
 * My agenda (MyAgendaCard, owner, 15 December 2026) took the place of the
 * clock card: clocking in, switching and clocking out live in the top bar's
 * clock button. The track still reads the top bar's clock (clock-bus.ts) for
 * today's clock-ins.
 *
 * Navy in both themes, so its text uses fixed literal colours, never tokens
 * that remap in dark mode.
 */

import { useEffect, useState } from 'react'
import { Sunrise } from '@/components/Sunrise'
import { useSharedClock } from '@/components/clocky/clock/clock-bus'
import type { ClockPanelData } from '@/lib/timeclock/clocky-types'
import { eyebrow, greeting, hourIn, trackAt, trackRange, trackSegments, trackTicks } from '@/lib/home/day-banner'

const DISPLAY = 'font-(family-name:--font-display)'

export function DayBanner({ firstName, zone, summary, serverNow, agenda, sample }: {
  firstName: string | null
  /** The person's own zone (agendaViewer's), the browser's when the profile has none. */
  zone: string
  /** summaryLine(): what needs them today; on Home it streams in after the banner (a Suspense boundary). */
  summary: React.ReactNode
  serverNow: string
  /** My agenda (MyAgendaCard), streamed in its own Suspense boundary; nothing for a login linked to nobody. */
  agenda?: React.ReactNode
  /** Design check: a fixed clock (today's clock-ins on the track) and a frozen instant, without the top bar. */
  sample?: ClockPanelData | null
}) {
  const shared = useSharedClock()
  const frozen = sample !== undefined
  const clock = frozen ? sample : shared?.data ?? null

  const [nowMs, setNowMs] = useState(() => Date.parse(serverNow))
  useEffect(() => {
    if (frozen) return
    const tick = () => setNowMs(Date.now())
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 60_000)
    return () => { clearTimeout(first); clearInterval(id) }
  }, [frozen])
  const now = new Date(nowMs)

  const nowH = hourIn(now, zone)
  const spans = clock?.todaySpans ?? []
  const range = trackRange(nowH, spans.length ? hourIn(spans[0].start, zone) : null)
  const sunAt = trackAt(nowH, range)
  const segs = trackSegments(spans, now, zone, range)
  const ticks = trackTicks(range)
  const pct = (x: number) => `${(x * 100).toFixed(2)}%`

  return (
    <section
      aria-label="Your day"
      className="relative overflow-hidden min-h-[216px] px-5 pt-[22px] pb-[66px] md:px-9"
      style={{ background: 'linear-gradient(180deg, #0a2f63, #012358)' }}
    >
      <Sunrise anchorLeft={`calc(36px + (100% - 72px) * ${sunAt.toFixed(4)})`} anchorTop="calc(100% - 130px)" glowAt={`${Math.round(sunAt * 100)}% 60%`} scale={0.75} moving />

      <div className="relative flex flex-wrap justify-between items-start gap-6">
        <div className="min-w-0">
          <div className={`${DISPLAY} font-extrabold text-[11px] tracking-[.2em] text-[#94C4C5] tabular-nums lining-nums`} suppressHydrationWarning>{eyebrow(now, zone)}</div>
          <h2 className={`${DISPLAY} font-extrabold text-[32px] tracking-[-.015em] text-[#ffffff] mt-2 leading-tight`} suppressHydrationWarning>
            {greeting(nowH)}{firstName ? `, ${firstName}` : ''}
          </h2>
          <p className="text-[15.5px] text-[#ffffff]/85 mt-2 mb-0 min-h-[1.5em]">{summary}</p>
        </div>
        {agenda}
      </div>

      <div className="absolute left-5 right-5 md:left-9 md:right-9 bottom-3.5">
        <div className="relative h-3 rounded-full bg-[#ffffff]/10">
          {segs.map((s, i) => (
            <div key={i} className="absolute inset-y-0 rounded-full bg-[#F2C40A]" style={{ left: pct(s.left), width: pct(s.width) }} />
          ))}
          <div className="absolute -top-2.5 -bottom-2.5 w-0.5 rounded-[2px] bg-[#ffffff]" style={{ left: pct(sunAt) }} aria-hidden="true" />
        </div>
        <div className="relative h-[22px] mt-2" aria-hidden="true">
          {ticks.map((t, i) => (
            <span
              key={t.hour}
              className="absolute text-[11.5px] text-[#ffffff]/55 tabular-nums whitespace-nowrap"
              style={{ left: pct(t.at), transform: i === 0 ? 'translateX(0)' : i === ticks.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)' }}
            >
              {t.label}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}
