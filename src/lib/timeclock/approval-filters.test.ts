import { describe, expect, it } from 'vitest'
import { inGroup, inPeriod, periodOfPaid } from './approval-filters'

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
