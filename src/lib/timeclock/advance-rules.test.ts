import { describe, it, expect } from 'vitest'
import { advanceLineText, advancePill, advanceSchedule, cadenceOf, deductedSoFar, deductionText, deductionsTotal, payrollDeductions, expectedTotal, installmentsAllowed, installmentsDue, leftToRepay, maxInstallments, periodInvoiceLabel, schedulePeriods, splitInstallments } from './advance-rules'
import type { CadenceRules } from './periods'

const monthly: CadenceRules = { changes: [], fallback: 'monthly', anchors: [] }
const biweekly: CadenceRules = { changes: [{ cadence: 'biweekly', effectiveFrom: '2026-01-01' }], fallback: 'monthly', anchors: [{ anchor: '2026-12-20', effectiveFrom: null }] }

describe('installments', () => {
  it('splits equally in cents, the cents left over on the last one', () => {
    expect(splitInstallments(100, 3)).toEqual([33.33, 33.33, 33.34])
    expect(splitInstallments(100, 1)).toEqual([100])
    expect(splitInstallments(250.01, 2)).toEqual([125, 125.01])
    expect(splitInstallments(0.05, 6)).toEqual([0, 0, 0, 0, 0, 0.05])
    expect(splitInstallments(100, 6).reduce((n, x) => n + Math.round(x * 100), 0)).toBe(10000)
  })

  it('refuses a bad count or amount', () => {
    expect(splitInstallments(100, 0)).toEqual([])
    expect(splitInstallments(100, 1.5)).toEqual([])
    expect(splitInstallments(0, 2)).toEqual([])
  })

  it('allows 1 to 3 for monthly, 1 to 6 every 2 weeks', () => {
    expect(maxInstallments('monthly')).toBe(3)
    expect(maxInstallments('biweekly')).toBe(6)
    expect(installmentsAllowed(3, 'monthly')).toBe(true)
    expect(installmentsAllowed(4, 'monthly')).toBe(false)
    expect(installmentsAllowed(6, 'biweekly')).toBe(true)
    expect(installmentsAllowed(7, 'biweekly')).toBe(false)
    expect(installmentsAllowed(0, 'biweekly')).toBe(false)
    expect(cadenceOf('2026-12-02', biweekly)).toBe('biweekly')
    expect(cadenceOf('2026-12-02', monthly)).toBe('monthly')
  })
})

describe('the schedule', () => {
  it('starts with the first invoice whose period ends after the day it was paid', () => {
    // Saheed: paid with his November invoice, on Dec 3; $100 comes off December.
    expect(schedulePeriods('2026-12-03', 1, monthly).map(p => p.start)).toEqual(['2026-12-01'])
    // Paid on the last day of a month: that month's period does not end after it.
    expect(schedulePeriods('2026-11-30', 2, monthly).map(p => p.start)).toEqual(['2026-12-01', '2027-01-01'])
  })

  it('names each invoice: a month, or a pay period', () => {
    expect(advanceSchedule(100, 3, '2026-12-31', monthly)).toEqual([
      { n: 1, label: 'January 2027 invoice', amount: 33.33, start: '2027-01-01', end: '2027-01-31' },
      { n: 2, label: 'February 2027 invoice', amount: 33.33, start: '2027-02-01', end: '2027-02-28' },
      { n: 3, label: 'March 2027 invoice', amount: 33.34, start: '2027-03-01', end: '2027-03-31' },
    ])
    expect(advanceSchedule(100, 2, '2026-12-21', biweekly).map(r => r.label)).toEqual(['Dec 20 to Jan 2 invoice', 'Jan 3 to 16 invoice'])
    expect(periodInvoiceLabel({ start: '2027-01-01', end: '2027-01-31' })).toBe('January 2027 invoice')
  })

  it('writes the invoice line', () => {
    expect(advanceLineText('ADV-2026-001', 1, 3)).toBe('Less advance ADV-2026-001 (1 of 3)')
  })
})

describe('which installments are due on an invoice', () => {
  const adv = { id: 7, number: 'ADV-2026-001', amount: 100, installments: 3, paidOn: '2026-12-03' }

  it('takes the one of its period', () => {
    const due = installmentsDue([adv], monthly, { end: '2026-12-31' }, [])
    expect(due).toEqual([{ advanceId: 7, number: 'ADV-2026-001', installment: 1, of: 3, amount: 33.33, label: 'Advance ADV-2026-001 (1 of 3)', line: 'Less advance ADV-2026-001 (1 of 3)' }])
  })

  it('takes none before it starts, and none of an advance not paid yet', () => {
    expect(installmentsDue([adv], monthly, { end: '2026-11-30' }, [])).toEqual([])
    expect(installmentsDue([{ ...adv, paidOn: null }], monthly, { end: '2027-03-31' }, [])).toEqual([])
  })

  it('catches up an installment no invoice took, and never takes one twice', () => {
    const due = installmentsDue([adv], monthly, { end: '2027-01-31' }, [])
    expect(due.map(d => d.installment)).toEqual([1, 2])
    expect(installmentsDue([adv], monthly, { end: '2027-01-31' }, [{ advanceId: 7, installment: 1 }]).map(d => d.installment)).toEqual([2])
    expect(installmentsDue([adv], monthly, { end: '2027-06-30' }, [1, 2, 3].map(installment => ({ advanceId: 7, installment })))).toEqual([])
  })
})

describe('totals', () => {
  it('works out the expected total in cents: hours x rate + reimbursements - installments', () => {
    expect(expectedTotal(451.71, 35, [100])).toBe(386.71)
    expect(expectedTotal(1766.5, 0, [33.33, 50])).toBe(1683.17)
  })

  it('says what is left to repay', () => {
    expect(leftToRepay(100, [-33.33])).toBe(66.67)
    expect(leftToRepay(100, [33.33, 33.33, 33.34])).toBe(0)
    expect(leftToRepay(100, [])).toBe(100)
  })

  it('pills each state', () => {
    expect(advancePill({ state: 'pending', left: 100 }).label).toBe('Waiting')
    expect(advancePill({ state: 'approved', left: 100 }).label).toBe('Approved')
    expect(advancePill({ state: 'approved', left: 100, paidWithInvoice: true }).label).toBe('Paid with invoice')
    expect(advancePill({ state: 'paid', left: 66.67 }).label).toBe('Repaying')
    expect(advancePill({ state: 'paid', left: 0 }).label).toBe('Repaid')
    expect(advancePill({ state: 'declined', left: 0 }).tone).toBe('bad')
  })
})

describe('employees: taken off the pay', () => {
  // An employee paid every 2 weeks, paid $300 on Dec 21 over 4 pay periods.
  const adv = { id: 3, number: 'ADV-2026-003', amount: 300, installments: 4, paidOn: '2026-12-21' }

  it('schedules one installment a pay period, from the first that ends after it was paid', () => {
    expect(advanceSchedule(300, 4, '2026-12-21', biweekly, 'pay').map(r => `${r.label}: ${r.amount}`)).toEqual([
      'Pay period Dec 20 to Jan 2: 75', 'Pay period Jan 3 to 16: 75', 'Pay period Jan 17 to 30: 75', 'Pay period Jan 31 to Feb 13: 75',
    ])
    expect(advanceSchedule(100, 1, '2026-12-03', monthly, 'pay')[0].label).toBe('December 2026 pay')
  })

  it('puts each installment on the payroll summary of its pay period, as its own line', () => {
    expect(payrollDeductions([adv], biweekly, { from: '2026-12-20', to: '2027-01-02' })).toEqual([
      { advanceId: 3, number: 'ADV-2026-003', installment: 1, of: 4, amount: 75, text: 'Advance deduction ADV-2026-003 (1 of 4): -$75.00' },
    ])
    expect(payrollDeductions([adv], biweekly, { from: '2027-01-03', to: '2027-01-16' }).map(d => d.installment)).toEqual([2])
    expect(payrollDeductions([adv], biweekly, { from: '2026-12-06', to: '2026-12-19' })).toEqual([])
    expect(payrollDeductions([{ ...adv, paidOn: null }], biweekly, { from: '2026-12-20', to: '2027-01-02' })).toEqual([])
  })

  it('adds a month of them up, and counts what is already taken off', () => {
    const jan = payrollDeductions([adv], biweekly, { from: '2027-01-01', to: '2027-01-31' })
    expect(jan.map(d => d.installment)).toEqual([1, 2, 3])
    expect(deductionsTotal(jan)).toBe(225)
    expect(deductedSoFar(adv, biweekly, '2027-01-10')).toEqual([75])
    expect(deductionText('ADV-2026-003', 1, 4, 75)).toBe('Advance deduction ADV-2026-003 (1 of 4): -$75.00')
  })
})
