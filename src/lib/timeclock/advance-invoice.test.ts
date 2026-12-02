import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { compareInvoice, invoiceDetails, type CompareInput } from './contractor-invoice-rules'
import { invoiceDocOf } from './invoice-doc'

// Advances on invoices (owner and Finance, December 2026): an installment due is its own row of the check,
// and the expected total is hours x rate (+ reimbursements) - installments. The hours rows are untouched.

const base: CompareInput = {
  timesheet: [{ client: 'Northwind Foods', seconds: 10 * 3600 }],
  pay: { kind: 'hourly', rate: 50 },
  reimbursements: [],
  advances: [{ label: 'Advance ADV-2026-001 (1 of 1)', amount: 100 }],
  invoice: { madeBy: 'builder', byClient: [{ client: 'Northwind Foods', seconds: 10 * 3600 }], hours: 10, total: 400, reimbursements: [], advances: ['Advance ADV-2026-001 (1 of 1)'] },
}

describe('the check with an advance', () => {
  it('matches a built invoice that takes it off, the hours row untouched', () => {
    const c = compareInvoice(base)
    expect(c.matches).toBe(true)
    expect(c.total.timesheet).toBe('$400.00')
    expect(c.rows.find(r => r.label === 'Northwind Foods')?.check).toBe('match')
    expect(c.rows.find(r => r.label.startsWith('Advance'))).toMatchObject({ check: 'match', invoice: '-$100.00' })
  })

  it('says Missing on their own file when the total does not take it off', () => {
    const own: CompareInput = { ...base, invoice: { madeBy: 'own_file', byClient: [], hours: 10, total: 500, reimbursements: [] } }
    const c = compareInvoice(own)
    expect(c.matches).toBe(false)
    expect(c.rows.find(r => r.label.startsWith('Advance'))?.check).toBe('only-timesheet')
    expect(c.summary).toMatch(/does not take off advance ADV-2026-001/)
    expect(compareInvoice({ ...own, invoice: { ...own.invoice, total: 400 } }).matches).toBe(true)
  })

  it('lists each installment in the details, and leaves an invoice the portal made alone', () => {
    const d = invoiceDetails({ ...base, lines: [
      { kind: 'hours', client: 'Northwind Foods', description: 'Northwind Foods, December 2026', hoursSeconds: 36000, rate: 50, amount: 500 },
      { kind: 'advance', client: null, description: 'Less advance ADV-2026-001 (1 of 1)', hoursSeconds: null, rate: null, amount: -100 },
    ], stated: { theirNumber: null, hours: null, total: null, covers: null }, confirmed: null })
    expect(d.lines.map(l => `${l.description}: ${l.checkText}`)).toEqual(['Northwind Foods, December 2026: Matches', 'Advance ADV-2026-001 (1 of 1): Matches'])
    expect(d.total.expected).toMatch(/- \$100.00 in advance installments/)
    expect(compareInvoice({ ...base, invoice: { ...base.invoice, madeBy: null, total: 500 } }).rows.some(r => r.label.startsWith('Advance'))).toBe(false)
  })

  it('draws the line on the invoice as a negative amount', () => {
    const doc = invoiceDocOf({
      id: 1, number: 'INV-2026-150', submission_id: 1, person_id: 'p', total: 400, kind: 'hourly', state: 'waiting', period_start: '2026-12-01', period_end: '2026-12-31',
      issued_on: '2027-01-01', due_on: '2027-01-16', created_at: '2027-01-01T00:00:00Z', approved_by: null, approved_at: null, paid_on: null, paid_ref: null, from_snapshot: {}, to_snapshot: {},
    }, [{ kind: 'advance', client: null, description: 'Less advance ADV-2026-001 (1 of 1)', hours_seconds: null, rate: null, amount: -100 }], 'December 2026')
    expect(doc.lines[0]).toMatchObject({ desc: 'Less advance ADV-2026-001 (1 of 1)', rate: 'Advance', amt: '-$100.00' })
  })
})

describe('where advances touch the database (source)', () => {
  const read = (p: string) => readFileSync(join(__dirname, p), 'utf8')
  const actions = read('../../app/(app)/requests/advances/actions.ts')
  const approvals = read('../../app/(app)/clocky-hours/approvals/actions.ts')
  const invoice = read('./contractor-invoice.ts')
  const paid = read('../../app/(app)/clocky-hours/invoices/actions.ts')

  it('writes only for the person signed in, never in View Stage', () => {
    expect(actions).toMatch(/await getViewAs\(\)/)
    expect(actions).toMatch(/await writerAccess\(\)/)
    expect(actions).toMatch(/access\.can\(key\)/)
  })

  it('lets only Finance and Super Admins record, and only Finance mark paid', () => {
    expect(actions).toMatch(/if \(!isFinance\(v, settings\) && !v\.can\(MONEY_KEY\)\) return fail\('Only Finance and Super Admins record an advance\.'\)/)
    expect(actions).toMatch(/if \(!isFinance\(v, await loadInvoiceSettings\(\)\)\) return fail\('Only Finance marks advances paid\.'\)/)
    expect(actions).toMatch(/\.eq\('state', 'approved'\)\.is\('paid_with_invoice_id', null\)/)
    expect(actions).toMatch(/if \(employee\) return fail\('An employee sends no invoice/)
  })

  it('is decided by the reimbursement approvers, with a reason to decline, only while waiting', () => {
    expect(approvals).toMatch(/routedTo\(v, 'adv', a\.person_id\)/)
    expect(approvals).toMatch(/seesMoney\(v, a\.person_id, await loadInvoiceSettings\(\)\)/)
    expect(approvals).toMatch(/if \(!approve && !note\) return fail/)
    expect(approvals).toMatch(/\.eq\('id', a\.id\)\.eq\('state', 'pending'\)/)
  })

  it('takes the installments off an invoice when it is sent, and pays an advance with its invoice', () => {
    expect(invoice).toMatch(/const due = await dueOnInvoice\(x\.personId, \{ start: x\.start, end: x\.end \}, existing\?\.id \?\? null\)/)
    expect(invoice).toMatch(/kind: 'advance'[\s\S]*amount: -d\.amount/)
    expect(invoice).toMatch(/\[\.\.\.builderRows, \.\.\.rmbRows, \.\.\.bonRows, \.\.\.advRows\]/)
    expect(paid).toMatch(/await settleAdvancesPaidWith\(inv\.id, paidOn, ref, v\.personId\)/)
  })

  it('takes them off the invoice form too, and keeps them as advance lines', () => {
    const route = read('../../app/send/submit/route.ts')
    const data = read('../invoice-form/data.ts')
    const formActions = read('../../app/send/actions.ts')
    expect(route).toMatch(/const advances = await formAdvances\(sender\?\.personId \?\? null, sub\.month, month\.kind === 'again' \? month\.invoiceId : null\)/)
    expect(route).toMatch(/formInvoice\(sub, rates, advances, bonuses\)/)
    expect(route).toMatch(/writeFormInvoice\(\{[^}]*advances, bonuses \}\)/)
    expect(data).toMatch(/advance_id: l\.advance\?\.id \?\? null, advance_installment: l\.advance\?\.installment \?\? null, bonus_id: l\.bonus\?\.id \?\? null/)
    expect(data).toMatch(/const due = await dueOnInvoice\(personId, monthBounds\(ym\), againId\)/)
    expect(formActions).toMatch(/advances: due\.map\(d => \(\{ line: d\.line, amount: d\.amount \}\)\)/)
  })

  it('lists the person\'s own advances on Home, waiting first, done ones for 30 days', () => {
    const home = read('../home/needs-you.ts')
    expect(home).toMatch(/read\('own advances'[^\n]*access\.can\('rq-advances'\)[^\n]*myAdvances/)
    expect(home).toMatch(/mineRows\('\/requests\/advances'\)/)
    expect(home).toMatch(/'Approved, waiting to be paid', 'wait'/)
    expect(home).toMatch(/`Paid: \$\{a\.left\} left to repay`, 'wait'/)
    expect(home).toMatch(/'Repaid', 'done'/)
    expect(home).toMatch(/\(a\.decidedAt \?\? ''\)\.slice\(0, 10\) >= since/)
  })
})
