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

describe('the total is a match whether added client by client or all at once (Stephanie, 1 December 2026)', () => {
  it('120h at $28.50 over three clients: $3,420.00 is right, no cent of difference', async () => {
    const { compareInvoice } = await import('./contractor-invoice-rules')
    const H = 3600
    const timesheet = [{ client: 'COE Group', seconds: 57.25 * H }, { client: 'i7 Marketing', seconds: 48.75 * H }, { client: 'True North Internal', seconds: 14 * H }]
    const base = { timesheet, pay: { kind: 'hourly' as const, rate: 28.5 }, reimbursements: [] }
    const own = (total: number) => compareInvoice({ ...base, invoice: { madeBy: 'own_file', byClient: [], hours: 120, total, reimbursements: [] } })
    expect(own(3420).matches).toBe(true)
    expect(own(3420.01).matches).toBe(true)
    // A real difference still shows (Barack: an expense typed onto the invoice).
    expect(own(3460.65).matches).toBe(false)
  })
})

describe('builder lines typed by hand are checked as hours in all (Barack, 1 December 2026)', () => {
  it('168h on one typed line matches 168h on COE Group, with no Missing or Not on timesheet', async () => {
    const { compareInvoice, invoiceDetails } = await import('./contractor-invoice-rules')
    const H = 3600
    const input = {
      timesheet: [{ client: 'COE Group', seconds: 168 * H }],
      pay: { kind: 'hourly' as const, rate: 3.75 },
      reimbursements: [],
      invoice: { madeBy: 'builder' as const, byClient: [{ client: 'Work for True for the month of November 2026', seconds: 168 * H }], hours: 168, total: 630, reimbursements: [] },
    }
    const cmp = compareInvoice(input)
    expect(cmp.matches).toBe(true)
    const d = invoiceDetails({ ...input, lines: [{ kind: 'hours', client: 'Work for True for the month of November 2026', description: 'Work for True for the month of November 2026', hoursSeconds: 168 * H, rate: 3.75, amount: 630 }], stated: { theirNumber: null, hours: null, total: null, covers: null }, confirmed: null }, cmp)
    expect(d.lines.map(l => l.checkText)).toEqual(['-'])
    expect(d.checks.map(c => [c.label, c.check])).toEqual([['Hours in all', 'match']])
    // A wrong number of hours on a typed line still shows.
    expect(compareInvoice({ ...input, invoice: { ...input.invoice, hours: 160, total: 600 } }).matches).toBe(false)
  })
})

describe('an entry over 10 hours warns and does not stop the send (Saheed, 1 December 2026)', () => {
  it('blocks on missing fields and overlaps, not on a long day', async () => {
    const { blocksSubmit, attentionReason, OVER_TEN } = await import('./entry-rules')
    expect(attentionReason({ kind: 'clock', seconds: 15 * 3600 })).toBe(OVER_TEN)
    expect(blocksSubmit(OVER_TEN)).toBe(false)
    expect(blocksSubmit(attentionReason({ kind: 'clock', missing: ['activity'] }))).toBe(true)
    expect(blocksSubmit(attentionReason({ kind: 'clock', overlaps: true }))).toBe(true)
    expect(blocksSubmit(null)).toBe(false)
  })
})
