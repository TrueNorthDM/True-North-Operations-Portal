/**
 * The build the server runs now, for UpdateNotice to compare with the one its
 * page was opened with (owner, 10 December 2026). Signed in only (src/proxy.ts);
 * it says nothing but Next's build id.
 */

import { NextResponse } from 'next/server'
import { buildId } from '@/lib/build-id'

export const dynamic = 'force-dynamic'

export function GET() {
  return NextResponse.json({ id: buildId() }, { headers: { 'Cache-Control': 'no-store' } })
}
