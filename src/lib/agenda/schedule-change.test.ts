import { describe, it, expect } from 'vitest'
import { autoTitle, changeKind, changeLines, changeOf, changeSentence, checkChange, reasonsFor, shortSpan, zoneShort } from './schedule-change'

describe('Schedule change (Tina and owner, 10 December 2026)', () => {
  it('offers Away to contractors only', () => {
    expect(reasonsFor(false).map(r => r.id)).toEqual(['travel', 'zone', 'partial', 'other'])
    expect(reasonsFor(true).map(r => r.id)).toEqual(['travel', 'zone', 'partial', 'away', 'other'])
  })
  it('writes the title after the name from what changes', () => {
    expect(autoTitle({ reason: 'travel' })).toBe('Traveling (working)')
    expect(autoTitle({ reason: 'zone', zone: 'America/Los_Angeles' })).toBe('On Pacific time')
    expect(autoTitle({ reason: 'zone', zone: 'Africa/Lagos' })).toBe('On Lagos time')
    expect(autoTitle({ reason: 'partial', from: 840, to: 1020 })).toBe('Out 2 to 5 PM ET')
    expect(autoTitle({ reason: 'away' })).toBe('Away')
    expect(shortSpan(660, 870)).toBe('11 AM to 2:30 PM')
    expect(zoneShort('America/New_York')).toBe('Eastern time')
  })
  it('says where, the zone and hours in the viewer\'s own time, and how a part of a day is made up', () => {
    const zone = changeOf({ change_reason: 'zone', change_zone: 'America/Los_Angeles', change_zone_from: 540, change_zone_to: 1020 })
    expect(changeLines(zone, '2026-12-14', 'America/New_York')).toEqual(['On Pacific time (PT), Los Angeles, 9:00 AM to 5:00 PM there (12:00 PM to 8:00 PM your time)'])
    expect(changeLines(zone, '2026-12-14', 'America/Los_Angeles')).toEqual(['On Pacific time (PT), Los Angeles, 9:00 AM to 5:00 PM there'])
    expect(changeLines(changeOf({ change_reason: 'travel', change_place: 'Orlando' }), '2026-12-14', 'America/New_York')).toEqual(['Working from Orlando'])
    expect(changeLines(changeOf({ change_reason: 'partial', change_hours: 'pto' }), '2026-12-14', 'America/New_York')).toEqual(['Using PTO for these hours, asked for in Time off'])
  })
  it('tells the supervisor in one line, in the person\'s own words, without the name twice', () => {
    const other = (hours: string | null) => changeOf({ change_reason: 'other', change_hours: hours })
    expect(changeSentence('Alyssa Ramos', 'Alyssa Ramos: only working 1/2 days', other('makeup'), { start: '2026-12-28', end: '2026-12-30' }))
      .toBe('Alyssa Ramos posted a schedule change: only working 1/2 days, Mon, Dec 28 to Wed, Dec 30, making the hours up.')
    expect(changeSentence('Alyssa Ramos', 'Alyssa: out Friday afternoon', other('pto'), { start: '2027-01-08', end: '2027-01-08' }))
      .toBe('Alyssa Ramos posted a schedule change: out Friday afternoon, Fri, Jan 8, using PTO.')
    expect(changeSentence('Alyssa Ramos', 'Working from Denver', other(null), { start: '2026-12-28', end: '2026-12-28' }))
      .toBe('Alyssa Ramos posted a schedule change: Working from Denver, Mon, Dec 28.')
  })
  it('keeps making the hours up or PTO optional, and says it on the card', () => {
    expect(checkChange({ reason: 'other' }, 'range', false)).toEqual({ ok: true, change: { reason: 'other', place: null, zone: null, zoneFrom: null, zoneTo: null, hours: null } })
    expect(checkChange({ reason: 'other', hours: 'pto' }, 'day', false)).toMatchObject({ ok: true, change: { hours: 'pto' } })
    expect(changeLines(changeOf({ change_reason: 'other', change_hours: 'makeup' }), '2026-12-28', 'America/New_York')).toEqual(['Making the hours up'])
    expect(changeKind('other')).toBe('Schedule change')
    expect(changeKind('travel')).toBe('Schedule change · Traveling (working)')
  })
})
