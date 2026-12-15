// Team Agenda on Home (design_handoff_home, section 4; one Today since 15
// December 2026), the right column for everyone: Today (who is out, then the
// day's all-day items, then the timed ones), then Coming up, 5 events in all.
// The viewer's own things are in My agenda, in the banner, not here. The
// figures are the Agenda's (lib/agenda/home.ts over loadAgendaItems), so the
// two always agree. It replaces ThisWeekCard.

import Link from 'next/link'
import { Avatar } from '@/components/Avatar'
import { Icon } from '@/components/clocky/entries/ui'
import { AGENDA_ROW, DayFigure, KindTile, RowText } from '@/components/agenda/AgendaRow'
import { WD, dow } from '@/lib/agenda/model'
import { HOME_EVENTS, type HomeAgenda, type HomeEvent } from '@/lib/agenda/home'
import { CARD, TH_TYPE } from '@/lib/ui/type'

const HEAD = TH_TYPE

export function HomeAgendaCard({ agenda, linked = true }: { agenda: HomeAgenda | 'unavailable'; linked?: boolean }) {
  return (
    <div className={`${CARD} p-5 flex flex-col gap-3.5 leading-[normal]`}>
      <span className="font-(family-name:--font-display) font-extrabold text-[16px] text-tn-ink">Team Agenda</span>
      {agenda === 'unavailable'
        ? <p role="status" className="m-0 text-[13.5px] text-muted">The Agenda could not be read just now. Open the Agenda to try again.</p>
        : <Body agenda={agenda} linked={linked} />}
      {linked && (
        <Link href="/agenda" className="inline-flex items-center gap-1.5 text-[13px] font-bold self-start text-tn-teal hover:text-tn-ink">
          Open Agenda<Icon d="M9 6l6 6-6 6" size={14} width={2.2} />
        </Link>
      )}
    </div>
  )
}

function Body({ agenda, linked }: { agenda: HomeAgenda; linked: boolean }) {
  const { day, out, events } = agenda
  const todays = events.filter(e => e.section === 'today')
  const later = events.filter(e => e.section === 'later')
  const hover = linked ? 'transition-colors hover:bg-[#ebe8df] focus-visible:outline-2 focus-visible:outline-tn-teal' : ''
  // A click opens the Agenda on its day with its card open (owner, 9 November 2026).
  const href = (d: string, id: string) => (linked ? `/agenda?view=week&d=${d}&e=${encodeURIComponent(id)}` : null)
  const event = (e: HomeEvent) => (
    <Row key={e.id} href={href(e.day, e.id)} className={`${AGENDA_ROW} ${hover}`}>
      <DayFigure top={e.top} big={e.big} time={e.time} />
      <KindTile look={e.look} />
      <RowText title={e.title} sub={e.sub} />
    </Row>
  )
  return (
    <>
      <div className="flex flex-col gap-1 bg-subtle rounded-[12px] py-2">
        <span className={`${HEAD} px-3 pt-1 pb-1`}>Today · {WD[dow(day)]} {Number(day.slice(8))}</span>
        {out.map(o => (
          <Row key={o.id} href={href(day, o.id)} className={`${AGENDA_ROW} ${hover}`}>
            <span className="w-11 flex-none flex justify-center"><Avatar name={o.name} avatarUrl={o.avatarUrl} size={30} tone="neutral" /></span>
            <KindTile look={o.look} />
            <RowText title={`${o.name} is out`} sub={`${o.reason}, ${o.until}`} />
          </Row>
        ))}
        {todays.map(event)}
        {!out.length && !todays.length && <span className="px-3 py-1.5 text-[13px] text-muted">Everyone is in, and nothing else is on today.</span>}
      </div>
      {/* Today may fill all five: Coming up then has no room, and no title. */}
      {(later.length > 0 || events.length < HOME_EVENTS) && (
        <div className="flex flex-col gap-1">
          <span className={`${HEAD} px-0.5 pt-1 pb-1`}>Coming up</span>
          {later.map(event)}
          {!later.length && <span className="px-0.5 text-[13px] text-muted">Nothing else on the Agenda in the next month.</span>}
        </div>
      )}
    </>
  )
}

function Row({ href, className, children }: { href: string | null; className: string; children: React.ReactNode }) {
  return href ? <Link href={href} className={className}>{children}</Link> : <div className={className}>{children}</div>
}
