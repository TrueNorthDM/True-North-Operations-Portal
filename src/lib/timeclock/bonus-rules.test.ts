import { describe, it, expect } from 'vitest'
import { bonusBellText, bonusEditable, bonusGoesOn, bonusLine, bonusPeriodChoices, bonusPill, bonusPreview, bonusReason, bonusState, bonusesDue, defaultBonusPeriod, expectedWithBonuses, payrollBonuses } from './bonus-rules'
import type { CadenceRules } from './periods'

const monthly: CadenceRules = { changes: [], fallback: 'monthly', anchors: [] }
const biweekly: CadenceRules = { changes: [{ cadence: 'biweekly', effectiveFrom: '2026-01-01' }], fallback: 'monthly', anchors: [{ anchor: '2026-12-20', effectiveFrom: null }] }

describe('where a bonus goes', () => {
  it('goes on a contractor\'s next invoice: the period after the last one sent', () => {
    // Nohemi sent November: her December invoice.
    expect(defaultBonusPeriod('2026-12-02', monthly, false, '2026-11-30')).toMatchObject({ start: '2026-12-01', end: '2026-12-31' })
    // November not sent yet: it goes on November.
    expect(defaultBonusPeriod('2026-12-02', monthly, false, '2026-10-31')).toMatchObject({ start: '2026-11-01' })
    // Nothing sent: the period holding today.
    expect(defaultBonusPeriod('2026-12-02', monthly, false, null)).toMatchObject({ start: '2026-12-01' })
  })

  it('goes on an employee\'s pay period holding today, and can be set later', () => {
    const p = defaultBonusPeriod('2026-12-21', biweekly, true, null)
    expect(p).toMatchObject({ start: '2026-12-20', end: '2027-01-02' })
    expect(bonusPeriodChoices(p, biweekly, 3).map(x => x.start)).toEqual(['2026-12-20', '2027-01-03', '2027-01-17'])
  })

  it('says where, in the form and the bell', () => {
    const dec = { start: '2026-12-01', end: '2026-12-31' }, pp = { start: '2026-12-20', end: '2027-01-02' }
    expect(bonusPreview('Nohemi', dec, false, 100)).toBe("Nohemi's December 2026 invoice, +$100.00")
    expect(bonusPreview('Jordan', pp, true, 100)).toBe('The pay period Dec 20 to Jan 2, +$100.00 on the Payroll summary')
    expect(bonusBellText('Christmas gift', 100, dec, false)).toBe('True North added a $100.00 Christmas gift to your December invoice.')
    expect(bonusBellText('Year-end bonus', 250, pp, true)).toBe('True North added a $250.00 Year-end bonus to your pay for Dec 20 to Jan 2.')
    expect(bonusGoesOn(pp, true)).toBe('Pay period Dec 20 to Jan 2')
    expect(bonusLine('BON-2026-001', ' Christmas gift ')).toBe('Bonus BON-2026-001: Christmas gift')
  })
})

describe('bonuses on invoices and pay', () => {
  const b = { id: 1, number: 'BON-2026-001', reason: 'Christmas gift', amount: 100, periodEnd: '2026-12-31', periodStart: '2026-12-01' }

  it('is due on the invoice of its period, catches up later, and never twice', () => {
    expect(bonusesDue([b], { end: '2026-12-31' }, new Set()).map(d => d.line)).toEqual(['Bonus BON-2026-001: Christmas gift'])
    expect(bonusesDue([b], { end: '2026-11-30' }, new Set())).toEqual([])
    expect(bonusesDue([b], { end: '2027-01-31' }, new Set()).length).toBe(1)
    expect(bonusesDue([b], { end: '2027-01-31' }, new Set([1]))).toEqual([])
  })

  it('is a line of the Payroll summary of its pay period', () => {
    const y = { ...b, id: 2, number: 'BON-2026-002', reason: 'Year-end bonus', amount: 250, periodStart: '2026-12-20', periodEnd: '2027-01-02' }
    expect(payrollBonuses([y], { from: '2026-12-20', to: '2027-01-02' })).toEqual([{ bonusId: 2, number: 'BON-2026-002', amount: 250, text: 'Bonus BON-2026-002: Year-end bonus, +$250.00' }])
    expect(payrollBonuses([y], { from: '2027-01-03', to: '2027-01-16' })).toEqual([])
  })

  it('adds bonuses and takes advance installments off the expected total, in cents', () => {
    expect(expectedWithBonuses(1766.5, 35, [100], [33.33])).toBe(1868.17)
    expect(expectedWithBonuses(0, 0, [0.1, 0.2], [])).toBe(0.3)
  })

  it('tells where it is, and whether it can still change', () => {
    expect(bonusState({ employee: false, periodEnd: '2026-12-31', today: '2026-12-02', invoice: null })).toBe('waiting')
    expect(bonusState({ employee: false, periodEnd: '2026-12-31', today: '2027-01-02', invoice: { state: 'draft' } })).toBe('waiting')
    expect(bonusState({ employee: false, periodEnd: '2026-12-31', today: '2027-01-02', invoice: { state: 'approved' } })).toBe('on_invoice')
    expect(bonusState({ employee: false, periodEnd: '2026-12-31', today: '2027-01-12', invoice: { state: 'paid' } })).toBe('paid')
    expect(bonusState({ employee: true, periodEnd: '2027-01-02', today: '2026-12-21', invoice: null })).toBe('payroll')
    expect(bonusState({ employee: true, periodEnd: '2027-01-02', today: '2027-01-03', invoice: null })).toBe('paid')
    expect(bonusPill('on_invoice', 'INV-2027-002').label).toBe('On invoice INV-2027-002')
    expect(bonusEditable({ employee: false, periodEnd: '2026-12-31', today: '2027-02-01', onInvoice: false })).toBe(true)
    expect(bonusEditable({ employee: false, periodEnd: '2026-12-31', today: '2026-12-02', onInvoice: true })).toBe(false)
    expect(bonusEditable({ employee: true, periodEnd: '2027-01-02', today: '2027-01-03', onInvoice: false })).toBe(false)
    expect(bonusReason('  Christmas   gift ')).toBe('Christmas gift')
    expect(bonusReason(' ')).toBeNull()
  })
})
