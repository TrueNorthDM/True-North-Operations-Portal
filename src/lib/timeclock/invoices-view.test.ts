import { describe, it, expect, vi } from 'vitest'

// The builders are pure; the module also reads the database for the live pages.
vi.mock('./clocky-context', () => ({ db: vi.fn(), loadDirectory: vi.fn() }))
// The money rule is the real one (pure); whose route is whose is made up per test.
const routes = new Map<string, { isContractor: boolean }>()
vi.mock('./pay-terms', async () => {
  const real = await vi.importActual<typeof import('./pay-terms')>('./pay-terms')
  return {
    isFinance: real.isFinance, seesAllMoney: real.seesAllMoney, seesMoney: real.seesMoney, loadInvoiceSettings: vi.fn(),
    loadRoutes: vi.fn(async (ids: string[]) => new Map(ids.map(id => [id, routes.get(id)]))),
  }
})

const { buildInvoiceDetail, buildInvoiceList, invoiceModeFor } = await import('./invoices-view')
const { canAs } = await import('@/lib/access/simulate')

describe('which invoice list each level gets (money lockdown, 5 November 2026)', () => {
  const settings = { finance: ['tina'] }
  const v = (level: Parameters<typeof canAs>[0], personId: string) => ({ personId, can: canAs(level), zone: 'America/New_York' })
  it('every invoice for Super Admins and Finance; their own for a contractor of any other level; none for an employee', async () => {
    routes.set('con', { isContractor: true }).set('emp', { isContractor: false }).set('tina', { isContractor: false })
    expect((await invoiceModeFor(v('super_admin', 'emp'), settings)).mode).toBe('all')
    expect((await invoiceModeFor(v('user', 'tina'), settings))).toEqual({ mode: 'all', finance: true })
    // An Admin who is not Finance: every row carries its amount, so their own list, or none.
    expect((await invoiceModeFor(v('admin', 'emp'), settings)).mode).toBe('none')
    expect((await invoiceModeFor(v('admin', 'con'), settings)).mode).toBe('mine')
    expect((await invoiceModeFor(v('team_leader', 'con'), settings)).mode).toBe('mine')
    expect((await invoiceModeFor(v('user', 'emp'), settings)).mode).toBe('none')
  })
})
type ListSrc = Parameters<typeof buildInvoiceList>[0]
type Inv = ListSrc['invoices'][number]

const SETTINGS = { invoiceApprovers: ['ao', 'dave'], defaultApprover: 'ao', deputyDirector: 'dave', finance: [] }
const NAMES: Record<string, string> = { ao: 'Arnaldo Oliveira', dave: 'Dave Sharpe', wendy: 'Wendy Cacka', sam: 'Samuel Manzi', jt: 'Justus Tsofa', tina: 'Tina Gennette' }
const route = (personId: string, reportsTo: string, paysAs: 'hourly' | 'fixed_monthly' | 'fixed_no_timesheet' = 'hourly') => ({ personId, reportsTo, isContractor: true, paysAs })
const inv = (o: Partial<Inv> & { id: number; person_id: string }): Inv => ({
  number: `INV-2026-${String(o.id).padStart(4, '0')}`, submission_id: o.id, total: 2000, kind: 'hourly', state: 'waiting',
  period_start: '2026-10-01', period_end: '2026-10-31', issued_on: '2026-11-01', due_on: '2026-11-15', created_at: '2026-11-01T07:05:00Z',
  approved_by: null, approved_at: null, paid_on: null, paid_ref: null, from_snapshot: { name: NAMES[o.person_id] }, to_snapshot: {}, ...o,
})

function list(o: Partial<ListSrc>) {
  return buildInvoiceList({
    mode: 'all', finance: false, invoices: [], rates: new Map(), subs: new Map(),
    routes: new Map([['sam', route('sam', 'wendy')], ['jt', route('jt', 'ao')]]),
    settings: SETTINGS, person: id => ({ name: NAMES[id] ?? 'Someone', team: 'Web', color: '#A99BD4' }), nameOf: id => (id ? NAMES[id] ?? 'Someone' : 'North Time'),
    today: '2026-11-03', ...o,
  })
}

describe('the Invoices list (6E)', () => {
  it('names who marks invoices paid, from Company settings', () => {
    expect(list({ settings: { ...SETTINGS, finance: ['tina'] } }).financeNames).toBe('Tina Gennette')
    expect(list({}).financeNames).toBe('')
  })
  it('says where each invoice is, as the prototype does', () => {
    const l = list({
      invoices: [
        inv({ id: 145, person_id: 'sam' }),
        inv({ id: 147, person_id: 'sam', submission_id: 147 }),
        inv({ id: 142, person_id: 'jt' }),
        inv({ id: 141, person_id: 'jt', state: 'approved', approved_at: '2026-11-02T14:00:00Z' }),
        inv({ id: 131, person_id: 'jt', state: 'paid', approved_at: '2026-10-02T14:00:00Z', paid_on: '2026-10-12', paid_ref: 'WISE-77310', period_start: '2026-09-01', period_end: '2026-09-30' }),
      ],
      subs: new Map([[145, { id: 145, state: 'submitted' }], [147, { id: 147, state: 'hours_approved' }], [142, { id: 142, state: 'submitted' }]]),
      rates: new Map([[142, 14]]),
    })
    const by = new Map(l.rows.map(r => [r.number, r]))
    expect(by.get('INV-2026-0145')).toMatchObject({ st: 'hrs', where: 'Hours with Wendy Cacka' })
    expect(by.get('INV-2026-0147')).toMatchObject({ st: 'wait', where: 'Hours approved · with Arnaldo Oliveira' })
    expect(by.get('INV-2026-0142')).toMatchObject({ st: 'wait', where: 'With Arnaldo Oliveira', pays: '$14.00/h' })
    expect(by.get('INV-2026-0141')).toMatchObject({ st: 'appr', where: 'Approved Nov 2, 2026' })
    expect(by.get('INV-2026-0131')).toMatchObject({ st: 'paid', where: 'Oct 12, 2026 · WISE-77310', period: 'September 2026' })
    expect(l.periods).toEqual(['October 2026', 'September 2026'])
    expect(l.defaultPeriod).toBe('October 2026')
    // "Paid in October", and clicking it shows September's invoices (the ones paid then).
    expect(l.paidMonth).toEqual({ label: 'October', ym: '2026-10' })
    expect(l.paidPeriod).toBe('September 2026')
  })

  it('offers Mark paid to Finance only, and only on approved invoices', () => {
    const rows = [inv({ id: 1, person_id: 'jt', state: 'approved' }), inv({ id: 2, person_id: 'jt' })]
    expect(list({ invoices: rows }).rows.map(r => r.canPay)).toEqual([false, false])
    expect(list({ invoices: rows, finance: true }).rows.map(r => r.canPay)).toEqual([true, false])
  })

  it('names how each one pays', () => {
    const l = list({
      invoices: [inv({ id: 1, person_id: 'jt', kind: 'fixed_monthly' }), inv({ id: 2, person_id: 'jt', kind: 'fixed_no_timesheet', submission_id: null })],
    })
    expect(l.rows.map(r => r.pays)).toEqual(['Fixed monthly', 'Fixed, no timesheet'])
    // No timesheet: one step, with its approver.
    expect(l.rows[1].where).toBe('With Arnaldo Oliveira')
  })
})

describe('one invoice (6F)', () => {
  const base = {
    lines: [{ kind: 'hours', client: '2 - i7 Marketing', description: '2 - i7 Marketing, October 2026', hours_seconds: 36000, rate: 14, amount: 140 }, { kind: 'reimbursement', client: 'Internet', description: 'Internet, October', hours_seconds: null, rate: null, amount: 35 }],
    sub: { id: 142, state: 'approved' }, route: route('jt', 'ao'), settings: SETTINGS, finance: false,
    nameOf: (id: string | null | undefined) => (id ? NAMES[id] ?? 'Someone' : 'North Time'), zone: 'America/New_York',
  }

  it('tells its history newest first: created, the reimbursement, approved together, paid', () => {
    const d = buildInvoiceDetail({
      ...base,
      inv: inv({ id: 142, person_id: 'jt', state: 'paid', approved_at: '2026-11-03T14:40:00Z', paid_on: '2026-11-12', paid_ref: 'WISE-88412' }),
      events: [
        { step: 'both', action: 'approve', by_person: 'ao', at: '2026-11-03T14:40:00Z', note: null },
        { step: 'paid', action: 'paid', by_person: 'tina', at: '2026-11-12T15:00:00Z', note: null },
      ],
    })
    expect(d.history.map(h => h.text)).toEqual([
      'Paid on Nov 12, 2026 by Tina Gennette, ref. WISE-88412',
      'Approved by Arnaldo Oliveira, together with the hours',
      'Reimbursement added by itself: Internet, October ($35.00)',
      'Created when the October timesheet was submitted',
    ])
    // Paid shows the day Finance wrote; the reimbursement, the invoice's date.
    expect(d.history.map(h => h.when)).toEqual(['Nov 12, 2026', 'Nov 3, 2026, 9:40 AM', 'Nov 1, 2026', 'Nov 1, 2026, 2:05 AM'])
    expect(d.doc.paid).toBe('Paid Nov 12, 2026 · WISE-88412')
    expect(d.locked).toBe('Locked. A change means reopening the timesheet, which sends this invoice back to Draft.')
    expect(d.canPay).toBe(false)
  })

  it('says an approved invoice with no timesheet does not change', () => {
    const d = buildInvoiceDetail({ ...base, sub: undefined, inv: inv({ id: 150, person_id: 'jt', state: 'approved', kind: 'fixed_no_timesheet', submission_id: null }), events: [] })
    expect(d.locked).toBe('Locked. An approved invoice with no timesheet does not change.')
  })

  it('a return sends it back to Draft, with the reason', () => {
    const d = buildInvoiceDetail({
      ...base, sub: { id: 142, state: 'returned' },
      inv: inv({ id: 142, person_id: 'jt', state: 'draft' }),
      events: [{ step: 'both', action: 'return', by_person: 'ao', at: '2026-11-02T19:30:00Z', note: 'Oct 12 has 2 entries on DDI that belong to GNA.' }],
    })
    expect(d.st).toBe('draft')
    expect(d.history[0].text).toBe('Returned by Arnaldo Oliveira with the timesheet: "Oct 12 has 2 entries on DDI that belong to GNA." Back to Draft.')
    expect(d.locked).toBeNull()
  })

  it('its approver gets "Review and approve", while it waits for them, and nobody else does', () => {
    const alone = { ...base, sub: undefined, inv: inv({ id: 14, person_id: 'jt', kind: 'fixed_no_timesheet', submission_id: null }), events: [] }
    expect(buildInvoiceDetail({ ...alone, approver: 'ao' }).review).toBe('/clocky-hours/approvals/invoice/14')
    for (const approver of ['tina', 'jt', null]) expect(buildInvoiceDetail({ ...alone, approver }).review).toBeNull()
    expect(buildInvoiceDetail({ ...alone, approver: 'ao', inv: { ...alone.inv, state: 'approved' } }).review).toBeNull()
    // With a timesheet: on the timesheet's page, once the invoice is theirs to decide.
    const withHours = { ...base, inv: inv({ id: 142, person_id: 'jt', submission_id: 77 }), events: [], approver: 'ao' }
    expect(buildInvoiceDetail({ ...withHours, sub: { id: 77, state: 'submitted' } }).review).toBe('/clocky-hours/approvals/timesheet/77')
    const led = { ...withHours, route: route('sam', 'wendy') }
    expect(buildInvoiceDetail({ ...led, sub: { id: 77, state: 'submitted' } }).review).toBeNull()
    expect(buildInvoiceDetail({ ...led, sub: { id: 77, state: 'hours_approved' } }).review).toBe('/clocky-hours/approvals/timesheet/77')
  })

  it('Finance marks an approved one paid', () => {
    const d = buildInvoiceDetail({ ...base, finance: true, inv: inv({ id: 138, person_id: 'jt', state: 'approved', approved_at: '2026-11-02T14:00:00Z' }), events: [] })
    expect(d.canPay).toBe(true)
    expect(d.pay).toEqual({ who: 'Justus Tsofa', line: 'October 2026 · approved Nov 2, 2026', total: '$2,000.00' })
  })
})

describe('one invoice the contractor sent (owner, 4 November 2026)', () => {
  const send = (at: string, theirNumber: string, total: number) => ({
    at, madeBy: 'own_file' as const, sentFrom: 'portal' as const, sentBy: 'jt', sentEmail: 'jt@example.com', confirmed: 'c',
    theirNumber, statedHours: 160.5, statedTotal: total, covers: null, ownPdfName: `Invoice ${theirNumber}.pdf`, total,
  })

  it('tells each version sent in place of "Created", and the timesheet sent as its own line', () => {
    const d = buildInvoiceDetail({
      lines: [{ kind: 'reimbursement', client: 'Internet', description: 'Internet, October', hours_seconds: null, rate: null, amount: 35 }],
      sub: { id: 142, state: 'approved' }, route: route('jt', 'ao'), settings: SETTINGS, finance: false,
      nameOf: (id: string | null | undefined) => (id ? NAMES[id] ?? 'Someone' : 'North Time'), zone: 'America/New_York',
      inv: inv({ id: 142, person_id: 'jt', state: 'approved', approved_at: '2026-11-03T15:12:00Z', created_at: '2026-11-02T14:14:00Z' }),
      events: [
        { step: 'submit', action: 'submit', by_person: 'jt', at: '2026-11-01T22:02:00Z', note: null },
        { step: 'invoice', action: 'return', by_person: 'ao', at: '2026-11-02T20:40:00Z', note: 'COE Group shows 54.5h.' },
        { step: 'invoice', action: 'approve', by_person: 'ao', at: '2026-11-03T15:12:00Z', note: null },
      ],
      sends: [send('2026-11-02T14:14:00Z', '0142', 4146.7), send('2026-11-03T13:05:00Z', '0142-B', 4096.7)],
    })
    expect(d.history.map(h => h.text)).toEqual([
      'Approved by Arnaldo Oliveira, together with the hours',
      'Sent again by Justus Tsofa: their own file "Invoice 0142-B.pdf", their number 0142-B, $4,096.70',
      'Returned by Arnaldo Oliveira with the timesheet: "COE Group shows 54.5h." Back to Draft.',
      'Sent by Justus Tsofa: their own file "Invoice 0142.pdf", their number 0142, $4,146.70',
      'October timesheet sent by Justus Tsofa',
    ])
  })
})
