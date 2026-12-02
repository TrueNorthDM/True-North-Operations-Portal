import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { compareInvoice, invoiceDetails, type CompareInput } from './contractor-invoice-rules'
import { invoiceDocOf } from './invoice-doc'
import { bonusNote, installmentNote } from './advances-data'

// Bonuses on invoices (Finance, December 2026): each bonus is its own row of the check, and the expected total is
// hours x rate + reimbursements + bonuses - advance installments. The hours rows are untouched.

const BON = 'Bonus BON-2026-001: Christmas gift'
const ADV = 'Advance ADV-2026-001 (1 of 1)'
const base: CompareInput = {
  timesheet: [{ client: 'Northwind Foods', seconds: 10 * 3600 }],
  pay: { kind: 'hourly', rate: 50 },
  reimbursements: [],
  bonuses: [{ label: BON, amount: 100 }],
  advances: [{ label: ADV, amount: 30 }],
  invoice: { madeBy: 'builder', byClient: [{ client: 'Northwind Foods', seconds: 10 * 3600 }], hours: 10, total: 570, reimbursements: [], bonuses: [BON], advances: [ADV] },
}

describe('the check with a bonus', () => {
  it('matches a built invoice that adds it, with an advance taken off too', () => {
    const c = compareInvoice(base)
    expect(c.matches).toBe(true)
    expect(c.total.timesheet).toBe('$570.00')
    expect(c.rows.find(r => r.label === BON)).toMatchObject({ check: 'match', invoice: '+$100.00' })
    expect(c.rows.find(r => r.label === 'Northwind Foods')?.check).toBe('match')
  })

  it('says Missing when their own PDF leaves it out', () => {
    const own: CompareInput = { ...base, advances: [], invoice: { madeBy: 'own_file', byClient: [], hours: 10, total: 500, reimbursements: [] } }
    const c = compareInvoice(own)
    expect(c.matches).toBe(false)
    expect(c.rows.find(r => r.label === BON)?.check).toBe('only-timesheet')
    expect(c.summary).toMatch(/leaves out bonus BON-2026-001: Christmas gift \(\+\$100\.00\)/)
    expect(compareInvoice({ ...own, invoice: { ...own.invoice, total: 600 } }).matches).toBe(true)
    const d = invoiceDetails({ ...own, lines: [], stated: { theirNumber: 'X1', hours: 10, total: 500, covers: null }, confirmed: null })
    expect(d.checks.find(r => r.label === BON)?.check).toBe('only-timesheet')
    expect(d.facts.find(f => f.label === 'Bonuses to add')?.value).toBe(`${BON} (+$100.00)`)
  })

  it('lists the bonus in the details, from True North, and draws its line', () => {
    const d = invoiceDetails({ ...base, lines: [
      { kind: 'hours', client: 'Northwind Foods', description: 'Northwind Foods, December 2026', hoursSeconds: 36000, rate: 50, amount: 500 },
      { kind: 'bonus', client: null, description: BON, hoursSeconds: null, rate: null, amount: 100 },
      { kind: 'advance', client: null, description: 'Less advance ADV-2026-001 (1 of 1)', hoursSeconds: null, rate: null, amount: -30 },
    ], stated: { theirNumber: null, hours: null, total: null, covers: null }, confirmed: null })
    expect(d.lines.map(l => `${l.description}: ${l.checkText}`)).toEqual(['Northwind Foods, December 2026: Matches', `${BON}: Matches`, `${ADV}: Matches`])
    expect(d.total.expected).toMatch(/\+ \$100\.00 in bonuses - \$30\.00 in advance installments/)
    const doc = invoiceDocOf({
      id: 1, number: 'INV-2026-150', submission_id: 1, person_id: 'p', total: 570, kind: 'hourly', state: 'waiting', period_start: '2026-12-01', period_end: '2026-12-31',
      issued_on: '2027-01-01', due_on: '2027-01-16', created_at: '2027-01-01T00:00:00Z', approved_by: null, approved_at: null, paid_on: null, paid_ref: null, from_snapshot: {}, to_snapshot: {},
    }, [{ kind: 'bonus', client: null, description: BON, hours_seconds: null, rate: null, amount: 100 }], 'December 2026')
    expect(doc.lines[0]).toMatchObject({ desc: BON, rate: 'From True North', amt: '$100.00' })
  })

  it('says it under the amount in To pay', () => {
    expect(bonusNote(100, BON)).toBe('+$100.00 bonus BON-2026-001')
    expect(installmentNote(-100, 'Less advance ADV-2026-001 (1 of 1)')).toBe('-$100.00 advance ADV-2026-001 (1 of 1)')
  })
})

describe('where bonuses touch the database (source)', () => {
  const read = (p: string) => readFileSync(join(__dirname, p), 'utf8')
  const actions = read('../../app/(app)/requests/bonuses/actions.ts')
  const invoice = read('./contractor-invoice.ts')
  const route = read('../../app/send/submit/route.ts')
  const home = read('../home/needs-you.ts')

  it('lets only Finance and Super Admins, really signed in, record, change and remove', () => {
    expect(actions).toMatch(/await getViewAs\(\)/)
    expect(actions).toMatch(/await writerAccess\(\)/)
    expect(actions).toMatch(/access\.can\('rq-bonuses'\)/)
    expect(actions).toMatch(/if \(!isFinance\(v, await loadInvoiceSettings\(\)\) && !v\.can\(MONEY_KEY\)\) return fail\('Only Finance and Super Admins record bonuses\.'\)/)
    for (const f of ['recordBonus', 'editBonus', 'removeBonus']) expect(actions).toMatch(new RegExp(`export async function ${f}\\([^\\n]*\\n  const v = await recorder\\(\\)`))
  })

  it('changes or removes a bonus only while no invoice carries it, and never deletes it', () => {
    expect(actions).toMatch(/bonusEditable\(\{ employee, periodEnd: b\.period_end, today: localDate\(new Date\(\), zone\), onInvoice: lines\.length > 0 \}\)/)
    expect(actions).toMatch(/update\(\{ removed_at: new Date\(\)\.toISOString\(\), removed_by: v\.personId \}\)/)
    expect(actions).not.toMatch(/\.delete\(\)/)
    expect(actions).toMatch(/periodContaining\(start, rules\)/)
  })

  it('adds the bonuses to an invoice when it is sent, from the portal and the form', () => {
    expect(invoice).toMatch(/const bonuses = await bonusesOnInvoice\(x\.personId, \{ start: x\.start, end: x\.end \}, existing\?\.id \?\? null\)/)
    expect(invoice).toMatch(/\+ bonCents - advCents/)
    expect(invoice).toMatch(/\[\.\.\.builderRows, \.\.\.rmbRows, \.\.\.bonRows, \.\.\.advRows\]/)
    expect(route).toMatch(/formInvoice\(sub, rates, advances, bonuses\)/)
  })

  it('lists the person\'s own bonuses on Home', () => {
    expect(home).toMatch(/read\('own bonuses'[^\n]*access\.can\('rq-bonuses'\)[^\n]*myBonuses/)
    expect(home).toMatch(/mineRows\('\/requests\/bonuses'\)/)
  })
})
