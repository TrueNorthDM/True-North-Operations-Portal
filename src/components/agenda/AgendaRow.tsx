// One Agenda row, as Home's Team Agenda card and the Agenda page's Coming up
// both draw it (owner, 15 December 2026): the day on the left, the kind's
// tile, then the title with a line under it. The one source of the row, so
// the two always look the same; each wraps it in its own link or button.

import { Icon } from '@/components/clocky/entries/ui'
import { TenureBadge } from '@/components/TenureBadge'
import { yearColor } from '@/lib/tenure'
import type { Look } from '@/lib/agenda/model'

/** The row's layout: wrap it in a Link, a button or a div with this. */
export const AGENDA_ROW = 'flex gap-3 items-center rounded-[12px] px-3 py-2.5 text-left leading-[normal]'

/** The day (or the time today): a small line over a big figure. */
export function DayFigure({ top, big, time = false }: { top: string; big: string; time?: boolean }) {
  return (
    <span className="w-11 flex-none flex flex-col items-center leading-[1.1]">
      <span className={`font-(family-name:--font-display) font-extrabold text-[10.5px] tracking-[.06em] uppercase ${time ? 'text-[#c8323d]' : 'text-muted'}`}>{top}</span>
      <span className={`font-(family-name:--font-display) font-black text-tn-ink tabular-nums ${time ? 'text-[17px]' : 'text-[22px]'}`}>{big}</span>
    </span>
  )
}

/** The Agenda's tile for the item's kind: the tenure badge for an anniversary, else the icon or flag. */
export function KindTile({ look }: { look: Look }) {
  if (look.yrs) return <TenureBadge milestone={{ kind: 'year', value: look.yrs, color: yearColor(look.yrs) }} size={30} compact />
  return (
    <span aria-hidden="true" className="w-[30px] h-[30px] rounded-[9px] flex items-center justify-center flex-none" style={{ background: look.bg, color: look.fg }}>
      {look.flag ? <span className="text-[16px] leading-none">{look.flag}</span> : look.d && <Icon d={look.d} size={15} width={2.2} />}
    </span>
  )
}

/** The title, and the line under it. */
export function RowText({ title, sub }: { title: string; sub: string }) {
  return (
    <span className="flex-1 min-w-0 flex flex-col gap-0.5">
      <span className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink">{title}</span>
      <span className="text-[12px] text-foreground">{sub}</span>
    </span>
  )
}
