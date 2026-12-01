import { describe, expect, it } from 'vitest'
import { hoursWords, parseHours } from './contractor-invoice-rules'

describe('hours as people type them (Benjamin, 1 December 2026)', () => {
  it('reads decimals, and hours and minutes', () => {
    expect(parseHours('40.25')).toBe(40.25)
    expect(parseHours('40,25')).toBe(40.25)
    expect(parseHours('40:15')).toBe(40.25)
    expect(parseHours('40h 15m')).toBe(40.25)
    expect(parseHours('40h15')).toBe(40.25)
    expect(parseHours('40h')).toBe(40)
    expect(parseHours('80')).toBe(80)
    expect(parseHours('')).toBeNull()
    expect(parseHours('forty')).toBeNull()
    expect(parseHours('40:75')).toBeNull()
  })
  it('says how the number was read, so 40.15 is seen to be 40h 09m', () => {
    expect(hoursWords(parseHours('40.15')!)).toBe('40h 09m')
    expect(hoursWords(parseHours('40:15')!)).toBe('40h 15m')
  })
})

describe('hours stated before the field took 40:15 (Benjamin, November 2026)', () => {
  it('reads 40.15 as 40h 15m only when that is exactly the timesheet', async () => {
    const { statedHoursMeant } = await import('./contractor-invoice-rules')
    expect(statedHoursMeant(40.15, 40.25)).toBe(40.25)
    // As typed when the decimal is right, or when neither reading is the timesheet.
    expect(statedHoursMeant(80, 80)).toBe(80)
    expect(statedHoursMeant(40.15, 40.5)).toBe(40.15)
    expect(statedHoursMeant(40.75, 41.25)).toBe(40.75)
    expect(statedHoursMeant(null, 10)).toBeNull()
  })
})
