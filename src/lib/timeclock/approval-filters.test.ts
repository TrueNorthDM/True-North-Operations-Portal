import { describe, expect, it } from 'vitest'
import { inGroup, inPeriod, periodOfPaid, spanOf } from './approval-filters'

const anchors = [{ anchor: '2026-11-08', effectiveFrom: null }]

describe('the Approvals filters (Tina, 8 December 2026)', () => {
  it('finds the pay period or the month of a day, and the days before and after', () => {
    expect(periodOfPaid('2w', '2026-12-09', anchors)).toEqual({ start: '2026-12-06', end: '2026-12-19', label: 'Dec 6 to 19, 2026', prev: '2026-12-05', next: '2026-12-20' })
    expect(periodOfPaid('2w', '2026-12-05', anchors)).toMatchObject({ start: '2026-11-22', end: '2026-12-05' })
    expect(periodOfPaid('mo', '2026-12-09', anchors)).toMatchObject({ start: '2026-12-01', end: '2026-12-31', label: 'December 2026' })
  })
  it('keeps the people paid that way, then the type picked', () => {
    const emp2w = { contractor: false, cadence: 'biweekly' as const, day: '2026-11-22' }
    const con2w = { contractor: true, cadence: 'biweekly' as const, day: '2026-11-22' }
    const conMo = { contractor: true, cadence: 'monthly' as const, day: '2026-11-01' }
    expect([emp2w, con2w, conMo].filter(r => inGroup(r, '2w', 'all'))).toEqual([emp2w, con2w])
    expect([emp2w, con2w, conMo].filter(r => inGroup(r, '2w', 'con'))).toEqual([con2w])
    expect([emp2w, con2w, conMo].filter(r => inGroup(r, 'mo', 'emp'))).toEqual([])
  })
  it('keeps only the rows of the period', () => {
    const p = periodOfPaid('2w', '2026-11-25', anchors)
    expect(inPeriod({ contractor: false, cadence: 'biweekly', day: '2026-11-22' }, '2w', 'all', p)).toBe(true)
    expect(inPeriod({ contractor: false, cadence: 'biweekly', day: '2026-12-06' }, '2w', 'all', p)).toBe(false)
  })
})

describe('See all and its period (owner, 10 December 2026)', () => {
  it('takes both schedules', () => {
    expect(inGroup({ cadence: 'biweekly' }, 'all', 'all')).toBe(true)
    expect(inGroup({ cadence: 'monthly', contractor: true }, 'all', 'emp')).toBe(false)
  })
  it('covers whole months back from today', () => {
    expect(spanOf('m1', '2026-12-10')).toMatchObject({ start: '2026-12-01', end: '2026-12-31' })
    expect(spanOf('m3', '2026-12-10')).toMatchObject({ start: '2026-10-01', end: '2026-12-31' })
    expect(spanOf('m6', '2026-02-10')).toMatchObject({ start: '2025-09-01', end: '2026-02-28', label: 'Sep 1, 2025 to Feb 28, 2026' })
    expect(spanOf('y', '2026-12-10')).toMatchObject({ start: '2026-01-01', end: '2026-12-31' })
    expect(spanOf('ly', '2026-12-10')).toMatchObject({ start: '2025-01-01', end: '2025-12-31', label: 'Jan 1 to Dec 31, 2025' })
  })
  it('uses the two days picked, or this month when they do not make a period', () => {
    expect(spanOf('pick', '2026-12-10', '2026-03-05', '2026-04-20')).toMatchObject({ start: '2026-03-05', end: '2026-04-20' })
    expect(spanOf('pick', '2026-12-10', '2026-05-01', '2026-04-01')).toMatchObject({ start: '2026-12-01' })
    expect(spanOf('pick', '2026-12-10', '', '')).toMatchObject({ start: '2026-12-01' })
  })
})
