import { describe, it, expect } from 'vitest'
import { autoTitle, changeLines, changeOf, changeSentence, reasonsFor, shortSpan, zoneShort } from './schedule-change'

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
  it('tells the supervisor in one line', () => {
    expect(changeSentence('Taylor Brooks', changeOf({ change_reason: 'travel', change_place: 'Orlando' }), { start: '2026-12-14', end: '2026-12-16' }))
      .toBe('Taylor Brooks posted a schedule change: Traveling (working), Mon, Dec 14 to Wed, Dec 16, from Orlando.')
    expect(changeSentence('Taylor Brooks', changeOf({ change_reason: 'partial', change_hours: 'makeup' }), { start: '2026-12-17', end: '2026-12-17', from: 840, to: 1020 }))
      .toBe('Taylor Brooks posted a schedule change: Part of a day, Thu, Dec 17, 2:00 PM to 5:00 PM ET, making the hours up.')
  })
})
