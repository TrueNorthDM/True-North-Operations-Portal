/**
 * Opens the team calendar's own list (owner, 17 December 2026; lib/agenda/team-list.ts):
 * `?calendar=<id>@group.calendar.google.com`, the separate calendar made on office@.
 * Run once by hand through deploy/cron/run.sh; running it again moves only what is left.
 */

import { NextResponse } from 'next/server'
import { isCronRequest } from '@/lib/auth/cron-auth'
import { openTeamList } from '@/lib/agenda/team-list'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  if (!isCronRequest(request.headers.get('authorization'))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const calendar = new URL(request.url).searchParams.get('calendar')?.trim() ?? ''
    return NextResponse.json({ ok: true, ...(await openTeamList(calendar)) })
  } catch (e) {
    console.error('[cron] agenda-team-list:', e instanceof Error ? e.message : e)
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : 'The job failed.' }, { status: 500 })
  }
}
