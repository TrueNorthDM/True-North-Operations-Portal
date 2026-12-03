import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { byDue, tabCount, type HomeRow } from './needs-you-model'

// An invoice sent back to its contractor is in Needs you, in red, until it is sent again (owner, 1 December 2026).

const src = readFileSync(join(__dirname, 'needs-you.ts'), 'utf8')

describe('an invoice sent back', () => {
  it('is a Needs you row, red, with Fix and send; the plain reminder stays in Requests', () => {
    expect(src).toMatch(/key: `sentback\$\{x\.start\}`, kind: 'invoices', title: `Your \$\{x\.label\} invoice was sent back`/)
    expect(src).toMatch(/due: \{ label: 'Sent back', tone: 'late'/)
    expect(src).toMatch(/button: 'Fix and send'/)
    expect(src).toMatch(/key: `send\$\{x\.start\}`, kind: 'mine', title: `Send your invoice for \$\{x\.label\}`/)
    // Moved from Requests to Needs you.
    expect(src).toMatch(/const sentBack: Part = \{ rows: mine\.flatMap\(p => p\.rows\)\.filter\(r => r\.kind !== 'mine'\) \}/)
    expect(src).toMatch(/needs: tab\(\[system, invites, approvals, decisions, invoices, senders, payInv, payDocs, payAdv, reviews, sentBack\]/)
    expect(src).toMatch(/const t = tab\(ownOnly\)/)
  })
  it('counts in Needs you and sorts with what is late', () => {
    const row: HomeRow = { key: 'sentback2026-11-01', kind: 'invoices', title: 'Your November 2026 invoice was sent back', sub: '', due: { label: 'Sent back', tone: 'late', at: '2026-11-30T23:59:59Z' }, button: 'Fix and send', panel: null, href: '/clocky-hours/invoices/new?start=2026-11-01' }
    const later: HomeRow = { ...row, key: 'x', kind: 'approval', due: { label: 'Fri', tone: 'later', at: '2026-12-04' } }
    expect(tabCount('needs', [row])).toBe(1)
    expect([later, row].sort(byDue)[0].key).toBe('sentback2026-11-01')
  })
})
