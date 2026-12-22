/**
 * The Approvals list as a file (Tina, 22 December 2026): Download CSV and Preview PDF export
 * exactly the rows on screen, with the filters picked, in the order shown. Plain data: the CSV
 * is made in the browser, the PDF by the print page (approvals/print) from the same rows.
 */

import type { QueueRow, QueueType } from './approval-queue'

export const QUEUE_LABEL: Record<QueueType, string> = { ts: 'Timesheet', off: 'Time off', rmb: 'Reimbursement', xh: 'Extra hours', cor: 'Added time', adv: 'Advance' }

export interface ExportLine {
  person: string
  team: string
  type: string
  /** "Vacation · 24h 00m", "October 2026 · 151h 15m". */
  what: string
  /** The days, the invoice, the period. */
  details: string
  reason: string
  asked: string
  /** Approved, Declined, Cancelled; Waiting while it is open. */
  result: string
  /** Who decided and when (with their note), or whose decision it is now. */
  by: string
}

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()

export function exportLine(r: QueueRow): ExportLine {
  return {
    person: clean(r.name), team: clean(r.team?.name), type: QUEUE_LABEL[r.type], what: clean(r.main), details: clean(r.sub),
    reason: clean(r.why).replace(/^"(.*)"$/, '$1'), asked: clean(r.asked).replace(/^(Asked|Submitted) /, ''),
    result: r.done ? clean(r.done.label) : 'Waiting', by: r.done ? clean(r.done.by) : clean(r.ownerName),
  }
}

export const EXPORT_HEAD = ['Person', 'Team', 'Type', 'What', 'Details', 'Reason', 'Asked', 'Result', 'Decided by'] as const

/** A CSV cell: quoted when it holds a comma, a quote or a line break. A leading = + - @ is kept as text. */
const cell = (v: string) => {
  const safe = /^[=+\-@]/.test(v) ? `'${v}` : v
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function approvalsCsv(rows: readonly QueueRow[]): string {
  const lines = rows.map(exportLine).map(l => [l.person, l.team, l.type, l.what, l.details, l.reason, l.asked, l.result, l.by])
  return [EXPORT_HEAD as readonly string[], ...lines].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

/** The totals under the PDF: how many of each result, and of each type. */
export function exportTotals(rows: readonly QueueRow[]): { results: [string, number][]; types: [string, number][] } {
  const count = (keys: string[]) => [...keys.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1])
  return { results: count(rows.map(r => (r.done ? clean(r.done.label) : 'Waiting'))), types: count(rows.map(r => QUEUE_LABEL[r.type])) }
}

/** The rows a print asks for, by key, in its order; keys no longer there are left out. */
export function rowsByKeys(all: readonly QueueRow[], keys: readonly string[]): QueueRow[] {
  const byKey = new Map(all.map(r => [r.key, r]))
  return keys.map(k => byKey.get(k)).filter((r): r is QueueRow => !!r)
}
