import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))
const { sinceText } = await import('./approval-queue')

describe('With others says who it waits on and since when (owner, 1 December 2026)', () => {
  it("counts the days in the viewer's zone, and adds what comes next", () => {
    const now = new Date('2026-12-02T15:00:00Z')
    expect(sinceText('2026-12-01T14:59:05Z', now, 'America/New_York')).toBe('Since Dec 1 · 1 day')
    expect(sinceText('2026-12-02T13:00:00Z', now, 'America/New_York', 'then you, the invoice')).toBe('Since Dec 2 · today · then you, the invoice')
    expect(sinceText('2026-11-28T13:00:00Z', now, 'America/New_York')).toBe('Since Nov 28 · 4 days')
    expect(sinceText(null, now, 'America/New_York', 'then you, the invoice')).toBe('then you, the invoice')
  })
  it('the queue names the person for "Send the invoice", and the approver otherwise', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const src = readFileSync(join(__dirname, 'approval-queue.ts'), 'utf8')
    expect(src).toMatch(/step: inv \? 'Fix the invoice and send it again' : 'Send the invoice', self: true/)
    expect(src).toMatch(/step: 'Approve the invoice', self: false/)
    expect(src).toMatch(/'Approve the hours'/)
  })
})
