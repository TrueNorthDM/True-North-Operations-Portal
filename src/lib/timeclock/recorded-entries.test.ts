import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { RECORDED_ENTRIES } from './clocky-context'

/**
 * Reports and the Payroll summary count the same hours (21 December 2026): every entry but a
 * clock still running. Reports once read only entries with an end, and left out manual entries
 * (only the hours), such as all of David Sharpe's.
 */
describe('the hours Reports and the Payroll summary count', () => {
  it('a running clock is left out; manual entries and finished ones count', () => {
    expect(RECORDED_ENTRIES).toBe('ended_at.not.is.null,started_at.is.null')
  })
  it('both read tc_entries with that filter, never with ended_at alone', () => {
    for (const f of ['reports-data.ts', 'payroll-summary-data.ts']) {
      const src = readFileSync(join(__dirname, f), 'utf8')
      expect(src, f).toContain('.or(RECORDED_ENTRIES)')
      expect(src, f).not.toMatch(/not\('ended_at', 'is', null\)/)
    }
  })
})
