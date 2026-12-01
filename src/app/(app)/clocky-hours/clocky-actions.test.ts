import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Clocky's rules, held in the actions' source (README "Rules": enforced on the
 * server, not only in the UI). These read the files as text: they prove each
 * check is asked where it must be; the pure modules' tests prove the checks.
 */

const DIR = __dirname
const read = (f: string) => readFileSync(join(DIR, f), 'utf8')
const FILES = ['clock-actions.ts', 'entries-actions.ts', 'approvals/actions.ts', 'whos-working/actions.ts', 'safety/actions.ts', 'periods/actions.ts']

/** The body of one exported function (up to the next export). */
function body(src: string, name: string): string {
  const start = src.indexOf(`export async function ${name}(`)
  if (start < 0) throw new Error(`${name} not found`)
  const next = src.indexOf('\nexport ', start + 10)
  return src.slice(start, next < 0 ? undefined : next)
}

describe('every change to hours needs a reason (Rules 7)', () => {
  const entries = read('entries-actions.ts')
  for (const name of ['addTime', 'editEntry', 'deleteEntry', 'saveWeekGrid']) {
    it(name, () => {
      expect(body(entries, name)).toMatch(/reasonOf\(input\.reason\)/)
      expect(body(entries, name)).toMatch(/fail\(REASON_REQUIRED\)/)
    })
  }

  it('"Clock out for them" (2E)', () => {
    expect(body(read('whos-working/actions.ts'), 'clockOutFor')).toMatch(/fail\(REASON_REQUIRED\)/)
  })

  it('denying a correction or time off', () => {
    const a = read('approvals/actions.ts')
    expect(body(a, 'decideCorrection')).toMatch(/fail\(REASON_REQUIRED\)/)
    expect(body(a, 'decideTimeOff')).toMatch(/fail\(REASON_REQUIRED\)/)
  })

  it('and the trail keeps it', () => {
    for (const name of ['addTime', 'editEntry', 'deleteEntry', 'saveWeekGrid']) {
      expect(body(read('entries-actions.ts'), name), name).toMatch(/audit\([^)]*[\s\S]*?reason/)
    }
  })
})

describe('everyone adds and changes their own hours (4 November 2026)', () => {
  it('the shorten-only rule is gone, and Request to add time is retired (5 November 2026)', () => {
    const e = read('entries-actions.ts')
    expect(body(e, 'editEntry')).not.toMatch(/SHORTEN_ONLY|onlyShorter|'shorten'/)
    expect(e).not.toMatch(/noAddOwn/)
    const rc = body(e, 'requestCorrection')
    expect(rc).toMatch(/fail\(CORRECTIONS_RETIRED\)/)
    expect(rc).not.toMatch(/tc_correction_requests/)
  })

  it('the week grid needs its tab (ck-grid)', () => {
    expect(body(read('entries-actions.ts'), 'saveWeekGrid')).toMatch(/actor\('ck-grid'\)/)
  })

  it('adding checks whose hours they are, in the form and in the week grid', () => {
    const e = read('entries-actions.ts')
    expect(body(e, 'addTime')).toMatch(/canAddFor\(/)
    expect(body(e, 'saveWeekGrid')).toMatch(/canAddFor\(/)
  })
})

describe('locked periods (Rules 9)', () => {
  const e = read('entries-actions.ts')
  for (const name of ['addTime', 'editEntry', 'deleteEntry', 'saveWeekGrid']) {
    it(`${name} refuses a locked period`, () => expect(body(e, name)).toMatch(/lockedMessage\(/))
  }
  it('clocking in, approving a correction and approving time off too', () => {
    expect(body(read('clock-actions.ts'), 'clockIn')).toMatch(/lockedMessage\(/)
    expect(body(read('approvals/actions.ts'), 'decideCorrection')).toMatch(/lockedMessage\(/)
    expect(body(read('approvals/actions.ts'), 'decideTimeOff')).toMatch(/lockedMessage\(/)
  })
  it('a timesheet is decided by the owner of its step; only Super Admins reopen', () => {
    const a = read('approvals/actions.ts')
    // Approve and Return: the routing's owner of the current step, never the person themselves.
    for (const name of ['approveTimesheet', 'returnTimesheet']) {
      expect(body(a, name), name).toMatch(/(step|found)\.owner !== v\.personId \|\| t\.personId === v\.personId/)
    }
    expect(body(a, 'reopenTimesheet')).toMatch(/actor\('ck-reopen'\)/)
    expect(body(a, 'reopenTimesheet')).toMatch(/canReopen\(v\)/)
    // Returning and reopening need the reason the person reads.
    expect(body(a, 'returnTimesheet')).toMatch(/fail\(REASON_REQUIRED\)/)
    expect(body(a, 'reopenTimesheet')).toMatch(/fail\(REASON_REQUIRED\)/)
    // Over the allowance, approving the invoice needs a note.
    expect(body(a, 'approveTimesheet')).toMatch(/over the allowance were not approved in advance/)
  })
})

describe('no overlaps (Rules 8)', () => {
  it('adding, editing, and approving a correction still pending check them', () => {
    const e = read('entries-actions.ts')
    expect(body(e, 'addTime')).toMatch(/resolveOverlap\(/)
    expect(body(e, 'editEntry')).toMatch(/resolveOverlap\(/)
    expect(body(read('approvals/actions.ts'), 'decideCorrection')).toMatch(/overlapFor\(/)
  })
})

describe('writes go through the server only (migration 113)', () => {
  it('no North Time action writes with the signed-in session', () => {
    for (const f of FILES) expect(read(f), f).not.toMatch(/@\/lib\/supabase\/server/)
  })

  it('nothing saves during a View Stage preview', () => {
    for (const f of ['clock-actions.ts', 'entries-actions.ts', 'approvals/actions.ts', 'whos-working/actions.ts', 'periods/actions.ts']) {
      const s = read(f)
      expect(s, f).toMatch(/getViewAs\(\)/)
      expect(s, f).toMatch(/writerAccess\(\)/)
    }
  })
})

describe('the full audit of 20 October 2026', () => {
  const entries = read('entries-actions.ts')

  it('trims the other entry only after its own write went through', () => {
    const add = body(entries, 'addTime')
    expect(add.indexOf('trimOther?.()')).toBeGreaterThan(add.indexOf(".from('tc_entries').insert("))
    const edit = body(entries, 'editEntry')
    expect(edit.indexOf('await trimOther?.()')).toBeGreaterThan(edit.indexOf(".from('tc_entries').update("))
  })

  it('submitting checks that the period really moved', () => {
    expect(body(entries, 'submitPeriod')).toMatch(/if \(!moved\?\.length\)/)
  })

  it('the person hears when their time off is decided, or someone clocks them out', () => {
    expect(body(read('approvals/actions.ts'), 'decideTimeOff')).toMatch(/announceTimeOffDecided\(/)
    expect(body(read('whos-working/actions.ts'), 'clockOutFor')).toMatch(/announceClockedOutFor\(/)
  })

  it('a confirmed stop marks its bell row done, and Keep going names its row', () => {
    const clock = read('clock-actions.ts')
    expect(body(clock, 'confirmEnd')).toMatch(/type_key', 'clocky-stopped'\)\.eq\('dedupe_key', `stop:\$\{e\.id\}`\)/)
    expect(body(clock, 'keepGoing')).toMatch(/input\?\.notificationId/)
  })

  it('Keep going is retired: it always refuses and never moves a clock\'s window (audit, 5 November 2026)', () => {
    const k = body(read('clock-actions.ts'), 'keepGoing')
    expect(k).toMatch(/return fail\(KEEP_GOING_RETIRED\)/)
    expect(k).not.toMatch(/window_started_at/)
    expect(k).not.toMatch(/from\('tc_entries'\)/)
    expect(k).not.toMatch(/ok: true/)
  })
})

describe('the allowance is a real limit (owner, 25 October 2026)', () => {
  it('the clock does not start or switch at the limit, and stops itself past it', () => {
    const clock = read('clock-actions.ts')
    expect(body(clock, 'clockIn')).toMatch(/limitAt\(v, date, now\)/)
    expect(body(clock, 'switchTo')).toMatch(/limitAt\(v, date, now\)/)
    expect(body(clock, 'confirmEnd')).toMatch(/limitRefusal\(v\.personId, \{ add, exclude: \[e\.id\] \}/)
    // Every action that finds the running clock asks first whether it is due to stop.
    expect(clock).toMatch(/const st = await stopOwnIfDue\(c, e, now, v\)\n\s+if \(st\) return stoppedFail\(st\)/)
  })

  it('adding, lengthening, the week grid and approving a correction are refused past it, whoever does it', () => {
    const e = read('entries-actions.ts')
    for (const name of ['addTime', 'editEntry', 'saveWeekGrid']) expect(body(e, name), name).toMatch(/limitRefusal\(/)
    expect(body(read('approvals/actions.ts'), 'decideCorrection')).toMatch(/limitRefusal\(r\.person_id/)
  })

  it('the safety job stops a running clock at the allowance too', () => {
    const run = readFileSync(join(DIR, '../../../lib/timeclock/clocky-safety-run.ts'), 'utf8')
    expect(run).toMatch(/stopClockIfDue\(c, e, now, dir, catalog, allowance\)/)
    expect(run).toMatch(/announceClockStop\(/)
  })

})

describe('the 2026 structure by date (audit 2026-10-27)', () => {
  it('clock in and switch check the job against the day of the rounded start, the day the entry gets', () => {
    const clock = read('clock-actions.ts')
    for (const name of ['clockIn', 'switchTo']) {
      expect(body(clock, name), name).toMatch(/checkedChoice\(input, clockDay\(now, v\.zone\)\)/)
    }
  })
})

describe('the week grid keeps each 2026 Activity on its own row (audit 2026-10-27)', () => {
  it('a row is the job and the Activity of the job\'s structure, as the grid on screen keys it', () => {
    const b = body(read('entries-actions.ts'), 'saveWeekGrid')
    // With only the TSheets Activity, every Activity of a 2026 project was one row: saving one cell replaced the others.
    expect(b).not.toMatch(/const k = catalog\.keys\n/)
    expect(b).toMatch(/const k = keysOfJob\(catalog, catalog\.jobs\.get\(jobcode \?\? -1\)\)/)
  })
})

describe('an edit of a 2026 entry is saved (audit 2026-10-27)', () => {
  it('editEntry decides "Nothing changed" with both structures\' fields', () => {
    expect(body(read('entries-actions.ts'), 'editEntry')).toMatch(/changesBetween\([^\n]*\[catalog\.keys, catalog\.keys2026\], zone\)/)
  })
})

describe('an entry moved across the switch date takes that day\'s structure (audit 2026-10-27)', () => {
  it('editEntry keeps an entry\'s own job only on a day of the job\'s structure', () => {
    const b = body(read('entries-actions.ts'), 'editEntry')
    expect(b).toMatch(/sameJob \? day !== e\.entry_date && job\.structure !== structureOn\(day, switchDate\)/)
    // The person's switch date: the company's, moved back only for their early days (owner, 26 November 2026).
    expect(b).toMatch(/const switchDate = switchFor\(catalog\.switchDate, eStart\.earlyFrom\)/)
    // The other actions that write a job check it against the entry's day.
    const e = read('entries-actions.ts')
    expect(body(e, 'addTime')).toMatch(/offeredOn\(job, String\(input\.date/)
    expect(body(e, 'saveWeekGrid')).toMatch(/offeredOn\(job, day, switchFor\(catalog\.switchDate, ntStart\.earlyFrom\)\)/)
  })
})

describe('a 2026 project\'s Billable is the project\'s, on every row (audit 2026-10-27)', () => {
  it('entries and pending corrections alike', () => {
    const src = readFileSync(join(DIR, '../../../lib/timeclock/clocky-entries.ts'), 'utf8')
    expect(src.match(/billable: job\?\.structure === 2 \? \(job\.billable \? 'yes' : 'no'\)/g)).toHaveLength(2)
  })
})

describe('hours TSheets owns are not typed in here (audit, 5 November 2026)', () => {
  const e = read('entries-actions.ts')

  it('Add time and the week grid check the start date for anyone, before the reason', () => {
    for (const name of ['addTime', 'saveWeekGrid']) {
      const b = body(e, name)
      expect(b, name).toMatch(/const ntStart = await startOfTarget\(personId\)/)
      expect(b, name).toMatch(/startRefusal\(v, personId, dir, \[\], ntStart\)/)
      expect(b.indexOf('startRefusal('), name).toBeLessThan(b.indexOf('reasonOf(input.reason)'))
      expect(b, name).not.toMatch(/noWaveRefusal/)
    }
    // Add time: the entry's own day; the grid: every changed cell, duration-only included.
    expect(body(e, 'addTime')).toMatch(/startRefusal\(v, personId, dir, \[input\.date, /)
    const grid = body(e, 'saveWeekGrid')
    expect(grid).toMatch(/startRefusal\(v, personId, dir, \[day\], ntStart\)/)
    expect(grid.indexOf('[day], ntStart')).toBeLessThan(grid.indexOf('changes.push('))
  })

  it('one\'s own edits and deletes follow the start date; others keep their rights', () => {
    expect(body(e, 'editEntry')).toMatch(/e\.person_id === v\.personId && !fixesImported \? await startRefusal\(v, e\.person_id, dir, \[e\.entry_date, String\(input\.date/)
    expect(body(e, 'deleteEntry')).toMatch(/e\.person_id === v\.personId \? await startRefusal\(v, e\.person_id, dir, \[e\.entry_date\]\)/)
  })

  it('a TSheets entry is fixed here on its own day, once they are on North Time; it is deleted in TSheets (Justus, 1 December 2026)', () => {
    const edit = body(e, 'editEntry')
    expect(edit).toMatch(/const onNorthTime = !eStart\.unread && !eStart\.noWave && !!eStart\.startsOn/)
    expect(edit).toMatch(/const fixesImported = onNorthTime && e\.source === 'tsheets' && String\(input\.date \?\? e\.entry_date\) === e\.entry_date/)
    expect(edit).toMatch(/return fail\(IMPORTED_STAYS\)/)
    // The edit is marked, so the import never overwrites it.
    expect(edit).toMatch(/e\.source === 'tsheets' \? \{ changed_here_at: at \}/)
    expect(body(e, 'deleteEntry')).toMatch(/return e\.source === 'tsheets' \? fail\(DELETE_IN_TSHEETS\) : own/)
  })

  it('an unread start date refuses (fails closed)', () => {
    expect(e).toMatch(/return \{ startsOn: null, noWave: false, unread: true \}/)
    expect(e).not.toMatch(/loadNoWave/)
  })
})
