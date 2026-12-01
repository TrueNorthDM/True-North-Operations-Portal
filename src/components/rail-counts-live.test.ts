import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Counts change the moment an action changes them, everywhere (owner, 1 December 2026).
const read = (p: string) => readFileSync(join(__dirname, p), 'utf8')

describe('the rail and its panels read their counts again after every action', () => {
  it('the layout stamps each render, and the rail asks again when the stamp changes', () => {
    expect(read('../app/(app)/layout.tsx')).toMatch(/<Sidebar\s+rail=\{rail\}\s+renderedAt=\{stamp\}/)
    expect(read('../app/(app)/layout.tsx')).toMatch(/const stamp = await renderStamp\(\)/)
    expect(read('Sidebar.tsx')).toMatch(/\}, \[countKeys, fixed, realPath, asked, renderedAt\]\)/)
  })
})

describe('a decision on a timesheet or an invoice goes back to Approvals (owner, 1 December 2026)', () => {
  const page = read('clocky/approvals/TimesheetReviewPage.tsx')
  it('shows the result, then goes back 2 seconds later; Reopen stays', () => {
    expect(page).toMatch(/if \(back\) setTimeout\(\(\) => router\.push\(withViewAs\(APPROVALS_HREF\)\), BACK_AFTER_MS\)/)
    expect(page).toMatch(/const BACK_AFTER_MS = 2000/)
    expect(page).toMatch(/api\.approve\(note\.trim\(\) \|\| undefined\), undefined, true\)/)
    expect(page).toMatch(/api\.approveHours!\(\), undefined, true\)/)
    expect(page).toMatch(/api\.sendBack!\(a\.sendBack!, reason\.trim\(\)\), \(\) => setModal\(null\), true\)/)
    expect(page).toMatch(/\(\) => setModal\(null\), modal === 'return'\)/)
  })
})
