import { describe, expect, it } from 'vitest'
import { balanceHistory, balanceLeft, balanceLine, balanceNote, hoursText, offRefusal, sickOpensOn, vacationOpensOn, yearLater, type OffStanding } from './time-off-rules'

const H = 3600
const standing = (over: Partial<OffStanding> = {}): OffStanding => ({ employee: true, vacationFrom: null, sickFrom: null, sickUsed: {}, balances: {}, ...over })

describe('when each kind opens', () => {
  it('Vacation opens a year after they became an employee, else after the hire date', () => {
    expect(vacationOpensOn(null, '2026-02-09')).toBe('2027-02-09')
    expect(vacationOpensOn('2026-10-01', '2020-06-01')).toBe('2027-10-01')
    expect(vacationOpensOn(null, null)).toBeNull()
    expect(yearLater('2024-02-29')).toBe('2025-03-01')
  })
  it('sick leave opens on the 91st day', () => {
    expect(sickOpensOn(null, '2026-02-09')).toBe('2026-05-10')
    // A contractor since 2020, an employee since Oct 1, 2026 (Rock): the 91st day is Dec 30.
    expect(sickOpensOn('2026-10-01', '2020-06-01')).toBe('2026-12-30')
    expect(sickOpensOn(null, null)).toBeNull()
  })
})

describe('offRefusal', () => {
  it('refuses Vacation in the first year, and lets it through from the day it opens', () => {
    const s = standing({ vacationFrom: '2027-02-09' })
    expect(offRefusal('vacation', ['2026-12-21'], s)).toContain('from Tue, Feb 9, 2027')
    expect(offRefusal('vacation', ['2027-02-09'], s)).toBeNull()
    expect(offRefusal('sick', ['2026-12-21'], s)).toBeNull()
    expect(offRefusal('unpaid', ['2026-12-21'], s)).toBeNull()
  })
  it('refuses sick leave before the 91st day', () => {
    expect(offRefusal('sick', ['2026-03-02'], standing({ sickFrom: '2026-05-10' }))).toContain('91st day')
  })
  it('sets no limit on sick leave in a year (Dave, 23 November 2026)', () => {
    expect(offRefusal('sick', ['2026-12-01', '2026-12-02'], standing({ sickUsed: { '2026': 42.5 * H } }))).toBeNull()
  })
  it('leaves everyone who is not a US employee alone', () => {
    expect(offRefusal('vacation', ['2026-12-21'], standing({ employee: false, vacationFrom: '2027-02-09' }))).toBeNull()
  })
})

describe('balanceLeft', () => {
  const req = (over: object) => ({ kind: 'vacation' as const, state: 'approved' as const, days: ['2026-11-25'], hoursPerDay: 8, decidedOn: '2026-11-20', ...over })
  it('takes off the approved days after the report, and days approved after it', () => {
    const b = balanceLeft('vacation', 118.26, '2026-11-20', [
      req({}),                                                              // a later day: off
      req({ days: ['2026-11-18'], decidedOn: '2026-11-17' }),               // before the report: Rippling had it
      req({ days: ['2026-11-19'], decidedOn: '2026-11-23', hoursPerDay: 4 }), // asked after the fact: off
      req({ kind: 'sick' as const }),                                       // another kind
      req({ state: 'pending' as const, days: ['2026-12-01', '2026-12-02'], decidedOn: null }),
    ])
    expect(b.usedSince).toBe(12 * H)
    expect(b.waiting).toBe(16 * H)
    expect(hoursText(b.left)).toBe('106h 16m')
    expect(balanceNote(b)).toBe('Rippling on Nov 20, less 12h approved since')
  })
  it('writes the line for a request', () => {
    const b = balanceLeft('sick', 7.1, '2026-11-20', [])
    expect(balanceLine('Sick', b)).toBe('Sick: 7h 06m left (Rippling on Nov 20).')
    expect(balanceLine('Sick', b, 8 * H)).toContain('This asks 8h, more than is left.')
    expect(balanceLine('Vacation', undefined)).toContain('no balance loaded yet')
    expect(hoursText(-4 * H)).toBe('-4h')
  })
})

describe('the payroll a Rippling report had (Tina, 22 December 2026)', () => {
  const req = (days: string[], decidedOn: string, hoursPerDay = 8, kind: 'vacation' | 'sick' = 'vacation') => ({ kind, state: 'approved' as const, days, hoursPerDay, decidedOn, decidedBy: 'owner' })
  // Amy Prindle on Dec 14: Rippling had the payroll through Dec 5 only.
  const amy = [req(['2026-11-25'], '2026-12-04'), req(['2026-12-04'], '2026-12-07', 5), req(['2026-12-07'], '2026-12-13', 6), req(['2026-12-10'], '2026-12-13', 3), req(['2026-12-23', '2026-12-24'], '2026-12-22')]
  it('takes off every approved day after that payroll, not only after the report day', () => {
    expect(balanceLeft('vacation', 58.98, '2026-12-14', amy).usedSince).toBe(16 * H)                       // the old reading: 42h 59m left
    const b = balanceLeft('vacation', 58.98, '2026-12-14', amy, '2026-12-05')
    expect(b.usedSince).toBe(25 * H)
    expect(hoursText(b.left)).toBe('33h 59m')
    expect(b.through).toBe('2026-12-05')
  })
  it('a payroll said to end after the report day counts as the report day', () => {
    expect(balanceLeft('vacation', 58.98, '2026-12-14', amy, '2026-12-19').through).toBe('2026-12-14')
  })
  it('the history: the report, what was taken off it with the balance after, and what Rippling had', () => {
    const reports = [
      { hours: 46.67, asOf: '2026-11-20', through: '2026-11-07', loadedAt: '2026-11-23T14:28:00Z', loadedBy: 'tina' },
      { hours: 58.98, asOf: '2026-12-14', through: '2026-12-05', loadedAt: '2026-12-14T18:23:00Z', loadedBy: 'tina' },
    ]
    const h = balanceHistory('vacation', reports, [...amy, req(['2026-12-17'], '2026-12-21', 2.75, 'sick')])!
    expect(h.report.asOf).toBe('2026-12-14')
    expect(h.taken.map(t => [t.first, t.seconds / H, hoursText(t.after)])).toEqual([
      ['2026-12-07', 6, '52h 59m'], ['2026-12-10', 3, '49h 59m'], ['2026-12-23', 16, '33h 59m'],
    ])
    expect(h.inRippling.map(t => t.first)).toEqual(['2026-12-04', '2026-11-25'])
    expect(h.earlier.map(r => r.asOf)).toEqual(['2026-11-20'])
    expect(hoursText(h.left)).toBe('33h 59m')
    expect(balanceHistory('vacation', [], amy)).toBeNull()
  })
})
