import { describe, expect, it } from 'vitest'
import type { QueueRow } from './approval-queue'
import { approvalsCsv, exportLine, exportTotals, rowsByKeys } from './approvals-export'

const row = (over: Partial<QueueRow>): QueueRow => ({
  key: 'off:1', type: 'off', id: 1, personId: 'p', name: 'Amy Prindle', initials: 'AP', team: { name: 'Writers', color: null },
  main: 'Vacation · 16h 00m', sub: 'Wed, Dec 23 to Thu, Dec 24', flag: null, why: '"Christmas"', asked: 'Asked Mon, Dec 21, 9:10 AM', askedAt: '2026-12-21T14:10:00Z',
  ownerName: 'Arnaldo Oliveira', own: false, done: { label: 'Approved', tone: 'ok', by: 'Arnaldo Oliveira, Dec 22' }, href: null, card: null, request: null,
  ...over,
} as QueueRow)

describe('the Approvals list as a file (Tina, 22 December 2026)', () => {
  it('one line a row: what is on screen, the reason without its quotes', () => {
    expect(exportLine(row({}))).toEqual({
      person: 'Amy Prindle', team: 'Writers', type: 'Time off', what: 'Vacation · 16h 00m', details: 'Wed, Dec 23 to Thu, Dec 24',
      reason: 'Christmas', asked: 'Mon, Dec 21, 9:10 AM', result: 'Approved', by: 'Arnaldo Oliveira, Dec 22',
    })
    // Still open: waiting, and whose decision it is.
    expect(exportLine(row({ done: null }))).toMatchObject({ result: 'Waiting', by: 'Arnaldo Oliveira' })
  })
  it('the CSV quotes what needs it and keeps a formula as text', () => {
    const csv = approvalsCsv([row({ why: 'Trip, "family"' }), row({ key: 'off:2', name: '=HYPERLINK("x")' })])
    const lines = csv.trim().split('\r\n')
    expect(lines[0]).toBe('Person,Team,Type,What,Details,Reason,Asked,Result,Decided by')
    expect(lines[1]).toContain('"Trip, ""family"""')
    expect(lines[2].startsWith(`"'=HYPERLINK(""x"")"`)).toBe(true)
  })
  it('the PDF: the rows asked for, in that order, and the totals', () => {
    const all = [row({ key: 'a' }), row({ key: 'b', type: 'rmb', done: { label: 'Declined', tone: 'bad', by: 'x' } }), row({ key: 'c' })]
    expect(rowsByKeys(all, ['c', 'a', 'gone']).map(r => r.key)).toEqual(['c', 'a'])
    expect(exportTotals(all)).toEqual({ results: [['Approved', 2], ['Declined', 1]], types: [['Time off', 2], ['Reimbursement', 1]] })
  })
})
