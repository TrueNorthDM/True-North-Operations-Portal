import { describe, expect, it } from 'vitest'
import { buildPayroll, expectedFor, holidayEntries, expectedHours, gapText, inTimesheetFilter, parsePayrollQuery, payPeriodsIn, payrollCsv, payrollPeriod, payrollSearch, splitName, timesheetCells, timesheetCounts, type PayrollEntry, type SubmissionFact, type TimesheetCell } from './payroll-summary'

const H = 3600
const e = (personId: string, hours: number, sort: PayrollEntry['sort'] = 'work', approved = true, ptoType?: string): PayrollEntry =>
  ({ personId, date: '2026-10-27', seconds: hours * H, sort, approved, ptoType })

describe('splitName', () => {
  it('takes the kept last name and what comes before it', () => {
    expect(splitName('Joy Deche', 'Deche')).toEqual({ fname: 'Joy', lname: 'Deche' })
    expect(splitName('Mary Ann  van Dyke', 'van Dyke')).toEqual({ fname: 'Mary Ann', lname: 'van Dyke' })
  })
  it('falls back to the last word when no last name is kept', () => {
    expect(splitName('Rock Kai', null)).toEqual({ fname: 'Rock', lname: 'Kai' })
    expect(splitName('Cher', null)).toEqual({ fname: 'Cher', lname: '' })
  })
})

describe('payrollPeriod', () => {
  const today = '2026-11-12', anchor = '2026-09-27'
  it('opens on the current pay period and steps 14 days', () => {
    const p = payrollPeriod({ kind: 'pp' }, today, anchor)
    expect(p).toEqual({ from: '2026-11-08', to: '2026-11-21', label: 'Nov 8 to 21, 2026', prev: '2026-10-25', next: '2026-11-22' })
    expect(payrollPeriod({ kind: 'pp', at: p.prev! }, today, anchor)).toMatchObject({ from: '2026-10-25', to: '2026-11-07', label: 'Oct 25 to Nov 7, 2026' })
  })
  it('opens on the current month and quarter, across the year', () => {
    expect(payrollPeriod({ kind: 'month' }, today, anchor)).toEqual({ from: '2026-11-01', to: '2026-11-30', label: 'November 2026', prev: '2026-10-01', next: '2026-12-01' })
    expect(payrollPeriod({ kind: 'month', at: '2027-01-01' }, today, anchor)).toMatchObject({ label: 'January 2027', prev: '2026-12-01' })
    expect(payrollPeriod({ kind: 'quarter' }, today, anchor)).toMatchObject({ from: '2026-10-01', to: '2026-12-31', label: 'Q4 2026 (Oct to Dec)', next: '2027-01-01' })
  })
  it('keeps the custom days, with no arrows', () => {
    expect(payrollPeriod({ kind: 'custom', from: '2026-10-01', to: '2026-10-15' }, today, anchor)).toMatchObject({ from: '2026-10-01', to: '2026-10-15', prev: null, next: null })
  })
  it('reads and writes the address', () => {
    expect(parsePayrollQuery({})).toEqual({ kind: 'pp', at: undefined, from: undefined, to: undefined })
    expect(payrollSearch({ kind: 'month', at: '2026-10-01' })).toBe('period=month&at=2026-10-01')
    expect(payrollSearch({ kind: 'custom', from: '2026-10-01', to: '2026-10-15', at: 'x' })).toBe('period=custom&from=2026-10-01&to=2026-10-15')
  })
})

describe('expectedHours', () => {
  it('is 8 for each weekday: 80 for a pay period, 176 for October 2026', () => {
    expect(expectedHours('2026-10-25', '2026-11-07')).toBe(80)
    expect(expectedHours('2026-10-01', '2026-10-31')).toBe(176)
    expect(expectedHours('2026-11-07', '2026-11-08')).toBe(0)
  })
})

describe('buildPayroll', () => {
  const people = [
    { id: 't', fullName: 'Tina Gennette', lastName: 'Gennette' },
    { id: 'c', fullName: 'Clarise Nixon', lastName: 'Nixon' },
    { id: 'd', fullName: 'David Sharpe', lastName: 'Sharpe' },
    { id: 'n', fullName: 'Nobody Here', lastName: 'Here' },
  ]
  const lines = buildPayroll(people, [
    e('c', 64), e('c', 8, 'pto', true, 'Sick'), e('c', 4, 'pto', true, 'Vacation'), e('c', 4, 'pto', true, 'Vacation'),
    e('d', 80.75),
    e('t', 70, 'work'), e('t', 2, 'work', false), e('t', 8, 'pto', true, 'Holiday'), e('t', 4, 'unpaid'),
  ], 80)

  it('sorts by first name and keeps people with no hours', () => {
    expect(lines.map(l => l.fname)).toEqual(['Clarise', 'David', 'Nobody', 'Tina'])
  })
  it('splits work and paid time off, leaves unpaid out, never tops up or caps', () => {
    const by = Object.fromEntries(lines.map(l => [l.personId, l]))
    expect(by.c).toMatchObject({ reg: 64, pto: 16, gap: 0 })
    expect(by.d).toMatchObject({ reg: 80.75, pto: 0, gap: 0.75 })
    expect(by.t).toMatchObject({ reg: 72, pto: 0, holiday: 8, pending: 2, gap: 0 })
    expect(by.n).toMatchObject({ reg: 0, pto: 0, gap: -80 })
  })
  it('says which paid time off it was, Vacation then Sick then Holiday', () => {
    const by = Object.fromEntries(lines.map(l => [l.personId, l]))
    expect(by.c.ptoTypes).toEqual([{ type: 'Vacation', hours: 8 }, { type: 'Sick', hours: 8 }])
    // Holidays are apart from paid time off (Tina, 8 December 2026).
    expect(by.t.ptoTypes).toEqual([])
    expect(by.t.holiday).toBe(8)
    expect(by.d.ptoTypes).toEqual([])
    // Unpaid time off stays out of the totals and the file, and is said apart.
    expect(by.t.unpaid).toBe(4)
    expect(by.c.unpaid).toBe(0)
  })
  it('expects less of a week shorter than 40 hours', () => {
    const [amy, full] = buildPayroll([{ id: 'a', fullName: 'Amy Prindle', lastName: 'Prindle', weeklyHours: 32 }, { id: 'b', fullName: 'Bo Full', lastName: 'Full', weeklyHours: 40 }], [e('a', 64), e('b', 64)], 80)
    expect(amy).toMatchObject({ expected: 64, gap: 0 })
    expect(full).toMatchObject({ expected: 80, gap: -16 })
    expect(expectedFor(80, null)).toBe(80)
    expect(expectedFor(80, 15)).toBe(30)
    expect(expectedFor(80, 45)).toBe(80)
  })
  it('writes the check line', () => {
    expect(gapText(-8, 80)).toBe('8 h short of 80')
    expect(gapText(0.75, 80)).toBe('0.75 h over 80')
    expect(gapText(0, 80)).toBeNull()
  })
  it('writes the file in Tina\'s shape, the PTO row under its person', () => {
    expect(payrollCsv(lines)).toBe([
      'type,hours,fname,lname,pto_type,advance_deduction,bonus,advances,bonuses',
      'REG,64,Clarise,Nixon,,,,,',
      'PTO,8,,,Vacation,,,,',
      'PTO,8,,,Sick,,,,',
      'REG,80.75,David,Sharpe,,,,,',
      'REG,0,Nobody,Here,,,,,',
      'REG,72,Tina,Gennette,,,,,',
      'HOLIDAY,8,,,,,,,',
      '',
    ].join('\n'))
  })
  it('puts the advance deductions on the REG row, as the page shows them (December 2026)', () => {
    const clarise = lines.find(l => l.fname === 'Clarise')!
    const d = { lines: ['Advance deduction ADV-2026-003 (1 of 4): -$75.00', 'Advance deduction ADV-2026-004 (1 of 1): -$50.00'], amount: 125, total: '-$125.00', items: ['ADV-2026-003 (1 of 4)', 'ADV-2026-004 (1 of 1)'] }
    const csv = payrollCsv(lines, { [clarise.personId]: d }).split('\n')
    expect(csv[1]).toBe('REG,64,Clarise,Nixon,,125.00,,ADV-2026-003 (1 of 4); ADV-2026-004 (1 of 1),')
    expect(csv[2]).toBe('PTO,8,,,Vacation,,,,')
    expect(csv[4]).toBe('REG,80.75,David,Sharpe,,,,,')
  })
  it('puts the bonuses on the REG row beside the deductions, as the page shows them (December 2026)', async () => {
    const { payrollBonusesOf } = await import('./payroll-summary')
    const { payrollBonuses } = await import('./bonus-rules')
    const b = payrollBonusesOf(payrollBonuses([{ id: 2, number: 'BON-2026-002', reason: 'Year-end bonus', amount: 250, periodStart: '2026-12-20', periodEnd: '2027-01-02' }], { from: '2026-12-20', to: '2027-01-02' }))
    expect(b).toEqual({ lines: ['Bonus BON-2026-002: Year-end bonus, +$250.00'], amount: 250, total: '+$250.00', items: ['BON-2026-002: Year-end bonus'] })
    const david = lines.find(l => l.fname === 'David')!
    expect(payrollCsv(lines, {}, { [david.personId]: b! }).split('\n')[4]).toBe('REG,80.75,David,Sharpe,,,250.00,,BON-2026-002: Year-end bonus')
  })
})

describe('advance deductions on the payroll summary (December 2026)', () => {
  it('lists each installment as its own line, with the total to take off the pay', async () => {
    const { payrollDeductionsOf } = await import('./payroll-summary')
    const { payrollDeductions } = await import('./advance-rules')
    const rules = { changes: [{ cadence: 'biweekly' as const, effectiveFrom: '2026-01-01' }], fallback: 'monthly' as const, anchors: [{ anchor: '2026-12-20', effectiveFrom: null }] }
    const advances = [
      { id: 3, number: 'ADV-2026-003', amount: 300, installments: 4, paidOn: '2026-12-21' },
      { id: 4, number: 'ADV-2026-004', amount: 50, installments: 1, paidOn: '2026-12-22' },
    ]
    const d = payrollDeductionsOf(payrollDeductions(advances, rules, { from: '2026-12-20', to: '2027-01-02' }))
    expect(d).toEqual({
      lines: ['Advance deduction ADV-2026-003 (1 of 4): -$75.00', 'Advance deduction ADV-2026-004 (1 of 1): -$50.00'],
      amount: 125, total: '-$125.00', items: ['ADV-2026-003 (1 of 4)', 'ADV-2026-004 (1 of 1)'],
    })
    expect(payrollDeductionsOf([])).toBeNull()
  })
})

describe('company holidays on the payroll summary (owner, 6 December 2026)', () => {
  it('credits each weekday holiday with the daily hours, unless a Holiday entry is there', () => {
    const people = [{ id: 'a', fullName: 'Ann Lee', lastName: 'Lee', weeklyHours: null }, { id: 'b', fullName: 'Bo Ray', lastName: 'Ray', weeklyHours: 30 }]
    const had: PayrollEntry[] = [{ personId: 'a', date: '2026-11-26', seconds: 8 * 3600, sort: 'pto', ptoType: 'Holiday', approved: true }]
    const out = holidayEntries(people, had, '2026-11-22', '2026-12-05')
    // 8 hours each, whatever the weekly hours (Tina, 8 December 2026).
    expect(out.map(e => [e.personId, e.date, e.seconds / 3600])).toEqual([['a', '2026-11-27', 8], ['b', '2026-11-26', 8], ['b', '2026-11-27', 8]])
    expect(holidayEntries(people, [], '2026-12-07', '2026-12-18')).toEqual([])
  })
  it('pays no holiday to a part-time employee (Tina, 8 December 2026)', () => {
    const people = [{ id: 'f', fullName: 'Full Time', lastName: 'Time', weeklyHours: null, schedule: 'full' }, { id: 'p', fullName: 'Part Time', lastName: 'Time', weeklyHours: 10, schedule: 'part' }]
    expect(holidayEntries(people, [], '2026-11-22', '2026-12-05').map(e => e.personId)).toEqual(['f', 'f'])
  })
})

describe('timesheets in the payroll summary (Tina, 21 December 2026)', () => {
  const pp = { from: '2026-12-06', to: '2026-12-19' }
  const sub = (state: string, extra: Partial<SubmissionFact> = {}): SubmissionFact => ({ id: 7, start: '2026-12-06', state, submittedAt: '2026-12-18T15:00:00Z', approvedAt: null, hoursApprovedAt: null, ...extra })

  it('the pay periods that touch a range', () => {
    expect(payPeriodsIn('2026-12-06', '2026-12-19', '2026-11-08')).toEqual([pp])
    expect(payPeriodsIn('2026-12-01', '2026-12-31', '2026-11-08').map(p => p.from)).toEqual(['2026-11-22', '2026-12-06', '2026-12-20'])
  })

  it('each state, with the time that goes under it and the timesheet to open', () => {
    expect(timesheetCells([pp], [])).toEqual([{ ...pp, mark: 'none', at: null, submissionId: null }])
    expect(timesheetCells([pp], [sub('submitted')])[0]).toMatchObject({ mark: 'waiting', at: '2026-12-18T15:00:00Z', submissionId: 7 })
    expect(timesheetCells([pp], [sub('approved', { approvedAt: '2026-12-21T14:00:00Z' })])[0]).toMatchObject({ mark: 'approved', at: '2026-12-21T14:00:00Z' })
    expect(timesheetCells([pp], [sub('hours_approved', { hoursApprovedAt: '2026-12-20T10:00:00Z' })])[0]).toMatchObject({ mark: 'approved', at: '2026-12-20T10:00:00Z' })
    expect(timesheetCells([pp], [sub('returned', { approvedAt: '2026-12-21T09:00:00Z' })])[0]).toMatchObject({ mark: 'back', at: '2026-12-21T09:00:00Z' })
    expect(timesheetCells([pp], [sub('recorded')])[0].mark).toBe('recorded')
    // Reopened by the person: not submitted again, nothing to open.
    expect(timesheetCells([pp], [sub('draft')])[0]).toMatchObject({ mark: 'none', submissionId: null })
    // Another period's timesheet is not this one.
    expect(timesheetCells([pp], [sub('approved', { start: '2026-11-22' })])[0].mark).toBe('none')
  })

  it('the filter and the counts', () => {
    const cells = (m: TimesheetCell['mark']): TimesheetCell[] => [{ ...pp, mark: m, at: null, submissionId: null }]
    const all = [cells('approved'), cells('recorded'), cells('waiting'), cells('back'), cells('none'), cells('none')]
    expect(timesheetCounts(all)).toEqual({ people: 6, approved: 2, waiting: 1, back: 1, none: 2 })
    expect(all.filter(c => inTimesheetFilter(c, 'none')).length).toBe(2)
    expect(all.filter(c => inTimesheetFilter(c, 'approved')).length).toBe(2)
    expect(all.filter(c => inTimesheetFilter(c, undefined)).length).toBe(6)
    // Two pay periods (a month): approved only when both are; not submitted when either is not.
    const two: TimesheetCell[] = [{ ...pp, mark: 'approved', at: null, submissionId: 1 }, { from: '2026-12-20', to: '2027-01-02', mark: 'none', at: null, submissionId: null }]
    expect(timesheetCounts([two])).toMatchObject({ approved: 0, none: 1 })
  })

  it('the filter rides in the address, and only a known one', () => {
    expect(parsePayrollQuery({ period: 'pp', at: '2026-12-06', ts: 'none' })).toEqual({ kind: 'pp', at: '2026-12-06', from: undefined, to: undefined, ts: 'none' })
    expect(parsePayrollQuery({ ts: 'whatever' }).ts).toBeUndefined()
    expect(payrollSearch({ kind: 'pp', at: '2026-12-06', ts: 'back' })).toBe('period=pp&at=2026-12-06&ts=back')
  })
})
