import { describe, it, expect } from 'vitest'
import { tapsAfterEdit } from './clocky-store'

// Clocked in at 8:36 (recorded 8:30), then the start moved by hand to 8:00 (owner, 16 December 2026).
const running = { started_at: '2026-12-16T11:30:00.000Z', ended_at: null, started_at_real: '2026-12-16T11:36:12.000Z', session_started_at: '2026-12-16T11:36:12.000Z' }

describe('the clock after a start or end is changed by hand', () => {
  it('drops the tap, so the timer counts from the edited start, and the session starts there too', () => {
    expect(tapsAfterEdit(running, '2026-12-16T11:00:00.000Z', null)).toEqual({ started_at_real: null, session_started_at: '2026-12-16T11:00:00.000Z' })
  })
  it('keeps the session of an earlier switch: only this entry moved', () => {
    expect(tapsAfterEdit({ ...running, session_started_at: '2026-12-16T10:00:00.000Z' }, '2026-12-16T11:00:00.000Z', null)).toEqual({ started_at_real: null })
  })
  it('changes nothing when the times stay (a new job or note only)', () => {
    expect(tapsAfterEdit(running, '2026-12-16T11:30:00Z', null)).toEqual({})
  })
  it('drops the end tap when the end moves', () => {
    expect(tapsAfterEdit({ ...running, ended_at: '2026-12-16T15:00:00.000Z' }, running.started_at, '2026-12-16T15:30:00.000Z')).toEqual({ ended_at_real: null })
  })
})
