/**
 * The build the server runs: Next's own id for it (.next/BUILD_ID, written by
 * the build). A page keeps the id it was opened with, so it can tell when a new
 * version has gone out under it (UpdateNotice; owner, 10 December 2026).
 * Read once per server start. Server only.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

let cached: string | null = null

export function buildId(): string {
  if (cached) return cached
  try { cached = readFileSync(join(process.cwd(), '.next', 'BUILD_ID'), 'utf8').trim() || 'unknown' } catch { cached = 'unknown' }
  return cached
}
