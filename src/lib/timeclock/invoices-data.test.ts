import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))

const { quarterHours } = await import('./invoices-data')

describe('invoice hours on the quarter hour (owner, 1 December 2026)', () => {
  it('rounds each client to the nearest 15 minutes, as every screen shows it', () => {
    // Ashery, November 2026: 19 TSheets entries to the minute, 80h 05m exactly.
    expect(quarterHours(new Map([['COE Group', 288300]]))).toEqual([{ client: 'COE Group', seconds: 80 * 3600 }])
    // 7 minutes rounds down, 8 rounds up; biggest first.
    expect(quarterHours(new Map([['A', 3600 + 7 * 60], ['B', 7200 + 8 * 60]]))).toEqual([{ client: 'B', seconds: 7200 + 900 }, { client: 'A', seconds: 3600 }])
  })
})
