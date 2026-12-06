import { describe, it, expect, vi } from 'vitest'

// The page builder is pure; its module also reads the database for the live
// page, which these tests never call.
vi.mock('./clocky-context', () => ({ db: vi.fn(), loadDirectory: vi.fn() }))
vi.mock('./clocky-entries', () => ({ loadPeriodViews: vi.fn() }))
vi.mock('./allowance-data', () => ({ loadApprovedExtra: vi.fn() }))
vi.mock('./invoice-record', () => ({ loadInvoiceRecord: vi.fn(), RECORD_ZONE: 'America/New_York' }))
vi.mock('./invoices-data', () => ({ clientFolder: (p: string) => (p ? p.split(' › ')[0] : 'Other') }))
// The real money rule (pure), with the rest of the module's reads stubbed.
vi.mock('./pay-terms', async () => {
  const real = await vi.importActual<typeof import('./pay-terms')>('./pay-terms')
  return { loadInvoiceSettings: vi.fn(), loadPayTerms: vi.fn(), seesMoney: real.seesMoney, seesAllMoney: real.seesAllMoney, isFinance: real.isFinance }
})

const { buildReview } = await import('./timesheet-review')
type Src = Parameters<typeof buildReview>[0]

const NY = 'America/New_York'
const view = (date: string, h: number, client = '2 - i7 Marketing') => ({
  kind: 'clock' as const, seconds: h * 3600, date, billable: client === '1 - True North' ? 'no' : 'yes', path: `${client} › Content`, short: '',
  start: `${date}T12:00:00Z`, end: `${date}T${String(12 + h).padStart(2, '0')}:00:00Z`, activity: 'Content: Writing', company: 'True North', project: 'In-House', code: '', notes: '', autoOut: null,
})

function src(o: Partial<Src> & { me?: string; level?: Src['viewer']['level']; state?: 'submitted' | 'hours_approved' | 'approved' | 'returned'; reportsTo?: string; allowance?: number; contractor?: boolean }): Src {
  const me = o.me ?? 'ao'
  return {
    viewer: { personId: me, level: o.level ?? 'super_admin', isSuperAdmin: (o.level ?? 'super_admin') === 'super_admin', ledTeamIds: new Set(o.level === 'team_leader' ? ['web'] : []), zone: NY, can: (k: string) => (o.level ?? 'super_admin') === 'super_admin' || (o.level === 'admin' && k === 'ck-approvals-all') },
    sub: {
      id: 1, person_id: 'p', state: o.state ?? 'submitted', submitted_at: '2026-11-01T14:00:00Z', approved_at: o.state === 'approved' || o.state === 'returned' ? '2026-11-02T14:00:00Z' : null,
      approved_by: o.state === 'approved' || o.state === 'returned' ? 'ao' : null, hours_approved_at: o.state === 'hours_approved' ? '2026-11-02T13:00:00Z' : null,
      hours_approved_by: o.state === 'hours_approved' ? 'wendy' : null, note: o.state === 'returned' ? 'Oct 12 is wrong.' : null,
      tc_periods: { start_date: '2026-10-01', end_date: '2026-10-31', kind: 'month' },
    },
    inv: o.contractor === false ? null : {
      id: 9, number: 'INV-2026-0143', submission_id: 1, person_id: 'p', total: 2000, kind: 'hourly', state: 'waiting', period_start: '2026-10-01', period_end: '2026-10-31',
      issued_on: '2026-11-01', due_on: '2026-11-15', created_at: '2026-11-01T14:00:00Z', approved_by: null, approved_at: null, paid_on: null, paid_ref: null,
      from_snapshot: { name: 'Pat', location: 'US', email: 'pat@x.org' }, to_snapshot: { name: 'True North', address: 'PO Box\nUnited States', email: 'billing@x.org' },
    },
    invLines: [{ kind: 'hours', client: '2 - i7 Marketing', description: '2 - i7 Marketing, October 2026', hours_seconds: 100 * 3600, rate: 20, amount: 2000 }],
    prev: [], rmb: 0,
    settings: { invoiceApprovers: ['ao', 'dave'], defaultApprover: 'ao', deputyDirector: 'dave', finance: ['tina'] },
    terms: {
      paysAs: o.contractor === false ? null : 'hourly', hourlyRate: 20, fixedAmount: null, allowance: o.allowance ? { hours: o.allowance, per: 'month', cadence: [], anchors: [] } : null,
      route: { personId: 'p', reportsTo: o.reportsTo ?? 'ao', isContractor: o.contractor !== false, paysAs: o.contractor === false ? null : 'hourly' },
    },
    person: { name: 'Pat Doe', teamId: 'web', team: { name: 'Web', color: '#A99BD4' }, zone: NY },
    names: { ao: 'Arnaldo Oliveira', dave: 'Dave Sharpe', wendy: 'Wendy Cacka', p: 'Pat Doe' },
    views: ['05', '06', '07', '08', '09', '12', '13', '14', '15', '16'].map(d => view(`2026-10-${d}`, 10)),
    extraHours: 0, now: new Date('2026-11-03T14:32:00Z'),
    ...o,
  }
}

describe('the 6C page (buildReview)', () => {
  it('shows the invoice, the rate and every amount only to the person, Super Admins and Finance (money lockdown, 5 November 2026)', () => {
    // Someone else's timesheet, opened by each level (an Admin opens every one with ck-approvals-all).
    const as = (level: Src['viewer']['level'], me: string) => buildReview(src({ me, level, reportsTo: level === 'team_leader' ? me : 'ao' }))
    expect(as('super_admin', 'ao')!.invoice?.number).toBe('INV-2026-0143')
    expect(as('admin', 'dave')!.invoice).toBeNull()
    expect(as('admin', 'dave')!.cadenceLine).not.toMatch(/\$/)
    expect(as('team_leader', 'wendy')!.invoice).toBeNull()
    // Finance, at the User level.
    expect(buildReview(src({ me: 'tina', level: 'user' }))!.invoice?.number).toBe('INV-2026-0143')
    // Their own: the person sees their own invoice.
    expect(buildReview(src({ me: 'p', level: 'user' }))!.invoice?.number).toBe('INV-2026-0143')
  })

  it('an invoice with no timesheet still shows the time entries recorded for its period (owner, 1 December 2026)', () => {
    const base = src({})
    const formInv = { ...base.inv!, submission_id: null, kind: 'fixed_no_timesheet', source: 'form_fixed' } as unknown as Src['inv']
    const r = buildReview({ ...base, sub: null, inv: formInv })!
    expect(r.entryCount).toBe(10)
    expect(r.totalText).not.toBe('')
    expect(r.stats[0].label).toBe('Total recorded')
    expect(r.hoursNote).toMatch(/Timesheet not sent/)
    expect(r.noTimesheet?.[0]).toMatch(/did not send the October timesheet/)
    // What Rates & Costs really says, never "Fixed monthly, no timesheet" by default.
    expect(r.payLine).toBe('Pays as "Hourly" in Rates & Costs.')
    // No entries at all: the invoice alone, and it says so.
    const none = buildReview({ ...base, sub: null, inv: formInv, views: [] })!
    expect(none.entryCount).toBe(0)
    expect(none.hoursNote).toBeNull()
    expect(none.noTimesheet?.[0]).toMatch(/recorded no time entries/)
  })

  it('one step for the invoice approver: Approve both, with the invoice', () => {
    const r = buildReview(src({}))!
    expect(r.act.kind).toBe('both')
    expect(r.act.label).toBe('Approve both')
    expect(r.invoice?.number).toBe('INV-2026-0143')
    expect(r.steps).toHaveLength(1)
  })

  it('a Team Leader approves the hours and never sees money', () => {
    const r = buildReview(src({ me: 'wendy', level: 'team_leader', reportsTo: 'wendy' }))!
    expect(r.act.kind).toBe('hours')
    expect(r.act.label).toBe('Approve hours')
    expect(r.invoice).toBeNull()
    expect(r.previous).toBeNull()
    expect(r.cadenceLine).not.toMatch(/\$/)
    expect(r.steps.map(s => s.label)).toEqual(['Hours · Wendy Cacka', 'Then · Arnaldo Oliveira'])
  })

  it('after the hours, the invoice is the invoice approver\'s', () => {
    const r = buildReview(src({ reportsTo: 'wendy', state: 'hours_approved' }))!
    expect(r.act.kind).toBe('invoice')
    expect(r.act.barNote).toMatch(/^Wendy Cacka approved the hours/)
    expect(r.steps[0].state).toBe('done')
    expect(r.steps[1].state).toBe('now')
  })

  it('someone who is not the owner of the step reads it only', () => {
    const r = buildReview(src({ me: 'dave', level: 'admin' }))!
    expect(r.act.kind).toBeNull()
    expect(r.readOnly).toBe('Read only. Hours and invoice: Arnaldo Oliveira.')
  })

  it('over the allowance, the invoice approver needs a note', () => {
    const r = buildReview(src({ allowance: 90 }))!
    expect(r.act.overWarn).toBe('10h 00m over the allowance were not approved in advance. Approve still works, with a note.')
    expect(r.attention[0].text).toBe('10h 00m over the allowance without advance approval.')
    expect(r.allowance?.over).toBe('10h 00m')
  })

  it('returned: the banner says so and nothing waits', () => {
    const r = buildReview(src({ state: 'returned' }))!
    expect(r.act.kind).toBeNull()
    expect(r.result?.tone).toBe('bad')
    expect(r.result?.text).toMatch(/"Oct 12 is wrong."/)
  })

  it('Preview invoice: their own PDF for made_by own_file, the portal sheet for the builder and the old portal invoices', () => {
    const rec = (madeBy: 'own_file' | 'builder' | null) => ({ madeBy, ownFileName: madeBy === 'own_file' ? 'inv-0142.pdf' : null, footLine: 'Invoice by Pat Doe' }) as unknown as Src['record']
    const info = (made_by: string | null, own_pdf_path: string | null = null) => ({ made_by, sent_at: '2026-11-01T15:00:00Z', sent_by: 'p', sent_from: 'portal', their_number: null, own_pdf_name: own_pdf_path ? 'inv-0142.pdf' : null, own_pdf_path })
    // Their own file: it comes first, the record after it.
    const own = buildReview(src({ record: rec('own_file'), sendInfo: info('own_file', 'p/inv.pdf') }))!.invoice!
    expect(own.ownFile).toEqual({ href: '/clocky-hours/invoices/9/own-pdf', name: 'inv-0142.pdf' })
    expect(own.record).toBeTruthy()
    // Still their file when the record could not be read.
    expect(buildReview(src({ record: null, sendInfo: info('own_file', 'p/inv.pdf') }))!.invoice!.ownFile?.href).toBe('/clocky-hours/invoices/9/own-pdf')
    // The builder and the portal's own (made_by null): the portal's sheet with its footer.
    const built = buildReview(src({ record: rec('builder'), sendInfo: info('builder') }))!.invoice!
    expect(built.ownFile).toBeUndefined()
    expect(built.foot).toEqual({ line: 'Invoice by Pat Doe', page: 'Page 1 of 2' })
    expect(buildReview(src({ record: rec(null), sendInfo: info(null) }))!.invoice!.ownFile).toBeUndefined()
    expect(buildReview(src({ me: 'wendy', level: 'team_leader', reportsTo: 'wendy', record: rec('builder') }))!.invoice).toBeNull()
  })

  it('Invoice details submitted: who sent it, when and how', () => {
    const info = (made_by: string | null, extra: Partial<NonNullable<Src['sendInfo']>> = {}) => ({ made_by, sent_at: '2026-10-01T16:47:00Z', sent_by: 'p', sent_from: 'portal', their_number: null, own_pdf_name: null, own_pdf_path: null, ...extra })
    expect(buildReview(src({ sendInfo: info('builder') }))!.sentInvoice?.sentLine).toBe('Sent by Pat Doe on Oct 1, 12:47 PM · Built in the portal')
    expect(buildReview(src({ sendInfo: info('own_file', { own_pdf_name: 'inv-0142.pdf', own_pdf_path: 'p/inv.pdf' }) }))!.sentInvoice?.sentLine).toBe('Sent by Pat Doe on Oct 1, 12:47 PM · Their own file "inv-0142.pdf"')
    expect(buildReview(src({ sendInfo: info('own_file', { sent_by: null, sent_from: 'form' }) }))!.sentInvoice?.sentLine).toBe('Sent by Pat Doe on Oct 1, 12:47 PM · Their own file · Sent with the public form')
    // An old invoice the portal made has no send on record.
    expect(buildReview(src({ sendInfo: info(null) }))!.sentInvoice?.sentLine).toBe('')
  })

  it('the button sends the hours back: its window says so', () => {
    const r = buildReview(src({}))!
    expect(r.act.returnTitle).toBe('Send the October hours back to Pat?')
    expect(r.act.barNote).toMatch(/Send the hours back sends both back/)
  })

  it('an employee: a payroll summary for Finance, nothing sent to Rippling (owner, 11 November 2026)', () => {
    const r = buildReview(src({ contractor: false, state: 'approved' }))!
    expect(r.payroll?.rip.tone).toBe('ok')
    expect(r.payroll?.rip.text).toMatch(/^Approved for payroll: .* Finance enters it in Rippling\.$/)
    expect(r.payroll?.st).toEqual({ label: 'Approved', tone: 'ok' })
    expect(r.result?.text).toMatch(/Finance takes it to payroll/)
    expect(r.invoice).toBeNull()
  })
})

// Company holidays are paid to employees (owner, 6 December 2026).
describe('an employee pay period with Thanksgiving', () => {
  const sub = (s: Src) => ({ ...s.sub!, tc_periods: { start_date: '2026-11-22', end_date: '2026-12-05', kind: 'pay_period' } })
  const vac = { ...view('2026-11-25', 8, '1 - True North'), kind: 'absence' as const, short: 'Vacation', start: null, end: null }
  it('credits the holidays, counts each kind and adds them up to what is paid', () => {
    const s = src({ contractor: false, now: new Date('2026-12-06T14:00:00Z') })
    const r = buildReview({ ...s, sub: sub(s), views: [...['23', '24', '30'].map(d => view(`2026-11-${d}`, 8)), vac] })!
    expect(r.stats.map(x => [x.label, x.val])).toEqual([['Worked', '24h 00m'], ['Time off', '8h 00m'], ['Holidays', '16h 00m'], ['To pay', '48h 00m'], ['Weekdays with no time', 'Tue, Dec 1, Wed, Dec 2, Thu, Dec 3, Fri, Dec 4']])
    expect(r.calendar.filter(c => c.kind === 'holiday').map(c => c.iso)).toEqual(['2026-11-26', '2026-11-27'])
    expect(r.payroll!.sum).toBe('24h 00m worked + 8h 00m Vacation + 16h 00m Holiday = 48h 00m to pay')
    expect(r.payroll!.rip.text).toBe('For payroll when approved: 24h 00m regular, 8h 00m Vacation and 16h 00m Holiday, by day.')
  })
  it('a shorter week is paid its share; time on a holiday is flagged', () => {
    const s = src({ contractor: false, now: new Date('2026-12-06T14:00:00Z') })
    const r = buildReview({ ...s, sub: sub(s), person: { ...s.person, dailySeconds: 6 * 3600 }, views: [view('2026-11-26', 2)] })!
    expect(r.stats.find(x => x.label === 'Holidays')?.val).toBe('12h 00m')
    expect(r.attention.some(a => /recorded on Thanksgiving Day\. Employees do not work on company holidays/.test(a.text))).toBe(true)
  })
})
