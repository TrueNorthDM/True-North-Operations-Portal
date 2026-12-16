import { describe, expect, it } from 'vitest'
import { inLabel, myAgenda, myAgendaNow, shortDuration } from './my-agenda'
import { KIND, type AgendaItem, type AgendaWho } from './model'

// The mockup's day: Tuesday, December 15, 2026, someone who lives in Brazil.
const TODAY = '2026-12-15'
const ME = 'me'
const who = (id: string, name: string): AgendaWho => ({ id, name, teamId: null, teamName: null, color: '#9CA3AF' })
const ev = (id: string, a: string, title: string, s?: number, e?: number, extra: Partial<AgendaItem> = {}): AgendaItem => ({ id, k: 'event', a, b: a, s, e, title, teams: 'Everyone', ...extra })
const hol = (a: string, title: string, country = 'US'): AgendaItem => ({ id: country === 'US' ? `hol:${a}` : `hol:${country}:${a}`, k: 'hol', a, b: a, title, country })

const ITEMS: AgendaItem[] = [
  { id: 'c1', k: 'chg', a: TODAY, b: '2026-12-18', title: 'Arnaldo Oliveira: Traveling (working)', who: who(ME, 'Arnaldo Oliveira'), evType: 'schedule' },
  ev('e1', TODAY, '2026 review: Sam Rivera', 15.25, 16, { place: 'Google Meet', mine: true, evType: 'meeting' }),
  ev('e2', TODAY, 'Content sync', 20.5, 21, { teams: '3 guests', mine: true, evType: 'meeting' }),
  ev('e3', '2026-12-16', 'Weekly leadership', 10, 11, { mine: true }),
  // Not the viewer's: a company event, someone else's time off and schedule change.
  ev('x1', TODAY, 'All-hands', 11, 12),
  { id: 'pto:j', k: 'pto', a: TODAY, b: TODAY, who: who('j', 'Jordan Diaz'), type: 'Vacation' },
  { id: 'c2', k: 'chg', a: '2026-12-16', b: '2026-12-16', s: 9, e: 11, title: 'Kai Morgan: Out 9 to 11 AM', who: who('k', 'Kai Morgan') },
  hol('2026-12-25', 'Christmas Day'), hol('2026-12-25', 'Christmas Day', 'BR'),
  hol('2027-01-01', "New Year's Day"), hol('2027-01-01', "New Year's Day", 'BR'),
  hol('2027-01-18', 'Martin Luther King Jr. Day'),
  hol('2027-02-08', 'Carnival', 'BR'),
  // Another country, as an Admin's Agenda carries: never in My agenda.
  hol('2026-12-26', 'Boxing Day', 'KE'),
]

describe('My agenda, today', () => {
  const { today } = myAgenda(ITEMS, TODAY, ME, 'BR')
  it('holds only the viewer\'s own things: all day first, then in time order', () => {
    expect(today.map(r => [r.top, r.big, r.title, r.sub])).toEqual([
      ['', 'All day', 'Traveling (working)', 'Until Fri, schedule change'],
      ['PM', '3:15', '2026 review: Sam Rivera', '45 min, Google Meet'],
      ['PM', '8:30', 'Content sync', '30 min, 3 guests'],
    ])
  })
  it('keeps the kind\'s icon', () => {
    expect(today[0].d).toBeTruthy()
    expect(today[1].flags).toEqual([])
  })
  it('shows the viewer\'s own time off, never on a weekend', () => {
    const mine: AgendaItem = { id: 'pto:me', k: 'pto', a: '2026-12-18', b: '2026-12-22', who: who(ME, 'Arnaldo Oliveira'), type: 'Vacation' }
    expect(myAgenda([mine], '2026-12-18', ME, null).today.map(r => [r.title, r.sub, r.d])).toEqual([['You are out', 'Vacation, until Tue', KIND.pto.d]])
    expect(myAgenda([mine], '2026-12-19', ME, null).today).toEqual([])
  })
  it('is empty on a day with nothing of theirs, and still has Next', () => {
    const r = myAgenda(ITEMS.filter(x => !x.mine && x.who?.id !== ME), TODAY, ME, 'BR')
    expect(r.today).toEqual([])
    expect(r.next.map(x => x.title)).toEqual(['Christmas Day', "New Year's Day"])
  })
})

describe('My agenda, Next', () => {
  it('lists the next two things after today, theirs and the holidays (compact, 16 December 2026)', () => {
    const { next } = myAgenda(ITEMS, TODAY, ME, 'BR')
    expect(next.map(r => [r.top, r.big, r.title, r.sub])).toEqual([
      ['Wed', '16', 'Weekly leadership', '10:00 AM, 1 hour'],
      ['Fri', '25', 'Christmas Day', 'Company holiday (US) · Holiday in Brazil'],
    ])
    expect(next[1].flags).toEqual(['🇺🇸', '🇧🇷'])
  })
  it('names a holiday with the same name in both countries once, whatever the apostrophe', () => {
    const items = [hol('2027-01-01', "New Year's Day"), hol('2027-01-01', 'New Year\u2019s Day', 'BR')]
    expect(myAgenda(items, '2026-12-30', ME, 'BR').next[0].title).toBe("New Year's Day")
  })
})

describe('Holidays by country', () => {
  const later = (country: string | null, today = TODAY) => {
    const items = ITEMS.filter(x => x.k === 'hol')
    return myAgenda(items, today, ME, country)
  }
  it('says when one is only in their country, or only in the US', () => {
    const r = later('BR', '2027-01-02')
    expect(r.next.map(x => [x.title, x.sub, x.flags.length])).toEqual([
      ['Martin Luther King Jr. Day', 'Company holiday (US), not in Brazil', 1],
      ['Carnival', 'Holiday in Brazil, not in the US', 1],
    ])
  })
  it('shows a holiday today as an all-day row', () => {
    const r = later('BR', '2027-02-08')
    expect(r.today.map(x => [x.big, x.title, x.sub, x.flags])).toEqual([['All day', 'Carnival', 'Holiday in Brazil, not in the US', ['🇧🇷']]])
  })
  it('gives someone in the US, or with no country, the US ones only', () => {
    for (const c of ['US', null]) {
      const r = later(c)
      expect(r.next.map(x => [x.title, x.sub])).toEqual([
        ['Christmas Day', 'Company holiday'], ["New Year's Day", 'Company holiday'],
      ])
    }
  })
  it('never shows a third country', () => {
    expect(later('BR').next.some(x => x.title === 'Boxing Day')).toBe(false)
  })
})

describe('The minute in the band', () => {
  const { today } = myAgenda(ITEMS, TODAY, ME, 'BR')
  it('fades what is over and badges the next one', () => {
    const at = myAgendaNow(today, 20 + 3 / 60)
    expect([...at.past]).toEqual(['e1'])
    expect(at.badge).toEqual({ id: 'e2', text: 'in 27 min' })
  })
  it('says Now while it runs, and nothing once the day is done', () => {
    expect(myAgendaNow(today, 15.5).badge).toEqual({ id: 'e1', text: 'Now' })
    const late = myAgendaNow(today, 22)
    expect(late.badge).toBeNull()
    expect(late.past.size).toBe(2)
  })
  it('writes durations short', () => {
    expect(shortDuration(0.75)).toBe('45 min')
    expect(shortDuration(1)).toBe('1 hour')
    expect(shortDuration(2.5)).toBe('2 hours 30 min')
    expect(inLabel(1 + 20 / 60)).toBe('in 1 hour 20 min')
  })
})
