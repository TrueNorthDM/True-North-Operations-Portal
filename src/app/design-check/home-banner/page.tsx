// Design check: Home's day banner (design_handoff_home, 25 October 2026), at
// the prototype's instant, Monday October 26 at 10:46 AM in New York: on the
// clock since 8:05 AM, then off the clock, then an afternoon in Nairobi, then
// an agenda that could not be read. My agenda on the right (owner, 15
// December 2026): someone in Brazil with a meeting over, one in 14 minutes and
// a schedule change; a quiet day; the same day in Nairobi.
// /design-check/home-banner

import { DayBanner } from '@/components/home/DayBanner'
import { FRAMES } from '@/app/design-check/clocky-clock/sample'
import { MyAgendaCard } from '@/components/home/MyAgendaCard'
import { myAgenda } from '@/lib/agenda/my-agenda'
import type { AgendaItem } from '@/lib/agenda/model'
import type { ClockPanelData } from '@/lib/timeclock/clocky-types'

const NOW = '2026-10-26T14:46:00.000Z'
const off = FRAMES.find(f => f.code === '1A')!.data!
const onFrame = FRAMES.find(f => f.code === '1E')!.data!

const on: ClockPanelData = {
  ...onFrame,
  now: NOW,
  todaySeconds: 2 * 3600 + 41 * 60,
  todaySpans: [{ start: '2026-10-26T12:05:00.000Z', end: null }],
  running: { ...onFrame.running!, label: 'Leadership · Operations', sessionStartedAt: '2026-10-26T12:05:00.000Z', startedAtReal: '2026-10-26T12:05:00.000Z', startedAt: '2026-10-26T12:00:00.000Z' },
}
const offToday: ClockPanelData = { ...off, now: NOW, todaySeconds: 0, todaySpans: [] }
const nairobi: ClockPanelData = {
  ...off, now: NOW, todaySeconds: 6 * 3600 + 20 * 60,
  todaySpans: [{ start: '2026-10-26T03:30:00.000Z', end: '2026-10-26T07:00:00.000Z' }, { start: '2026-10-26T08:00:00.000Z', end: '2026-10-26T10:50:00.000Z' }],
}

const ME = { id: 'me', name: 'Arnaldo Oliveira', teamId: null, teamName: null, color: '#1E7D7F' }
const ITEMS: AgendaItem[] = [
  { id: 'c1', k: 'chg', a: '2026-10-26', b: '2026-10-30', title: 'Arnaldo Oliveira: Traveling (working)', who: ME, evType: 'schedule' },
  { id: 'e1', k: 'event', a: '2026-10-26', b: '2026-10-26', s: 9.25, e: 10, title: '2026 review: Sam Rivera', place: 'Google Meet', evType: 'meeting', mine: true },
  { id: 'e2', k: 'event', a: '2026-10-26', b: '2026-10-26', s: 11, e: 11.5, title: 'Content sync', teams: '3 guests', evType: 'meeting', mine: true },
  { id: 'e3', k: 'event', a: '2026-10-28', b: '2026-10-28', s: 10, e: 11, title: 'Weekly leadership', evType: 'meeting', mine: true },
  { id: 'e4', k: 'event', a: '2026-10-27', b: '2026-10-27', s: 10, e: 11, title: 'All-hands', teams: 'Everyone' },
  { id: 'hol:BR:2026-11-02', k: 'hol', a: '2026-11-02', b: '2026-11-02', title: "All Souls' Day", country: 'BR' },
  { id: 'hol:2026-11-11', k: 'hol', a: '2026-11-11', b: '2026-11-11', title: 'Veterans Day', country: 'US' },
]
const busy = myAgenda(ITEMS, '2026-10-26', 'me', 'BR')
const quiet = myAgenda(ITEMS.filter(x => x.k === 'hol'), '2026-10-26', 'me', 'BR')
const agenda = (data: Parameters<typeof MyAgendaCard>[0]['data'], zone = 'America/New_York') => <MyAgendaCard data={data} zone={zone} serverNow={NOW} frozen />

export default function Page() {
  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-[1216px] space-y-8 pb-10">
        <DayBanner firstName="Arnaldo" zone="America/New_York" summary="5 things need you today, 2 of them late." serverNow={NOW} sample={on} agenda={agenda(busy)} />
        <DayBanner firstName="Wendy" zone="America/New_York" summary="Today is clear. 2 more this week." serverNow={NOW} sample={offToday} agenda={agenda(quiet)} />
        <DayBanner firstName="Hosea" zone="Africa/Nairobi" summary="Nothing is waiting on you." serverNow={NOW} sample={nairobi} agenda={agenda(busy, 'Africa/Nairobi')} />
        <DayBanner firstName="Rock" zone="America/New_York" summary="Nothing is waiting on you." serverNow={NOW} sample={null} agenda={agenda('unavailable')} />
      </div>
    </div>
  )
}
