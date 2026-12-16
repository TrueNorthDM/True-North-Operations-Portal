/**
 * What's new, after the nightly deploy (owner, 16 December 2026): the notes this
 * build has that no release holds become tonight's release, and everyone is told
 * in the bell (lib/whats-new/data.ts). Called by deploy/portal/nightly-deploy.sh
 * once production answers on the new build, with the commit it deployed.
 */

import { NextResponse } from 'next/server'
import { isCronRequest } from '@/lib/auth/cron-auth'
import { recordRelease } from '@/lib/whats-new/data'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  if (!isCronRequest(request.headers.get('authorization'))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const commit = new URL(request.url).searchParams.get('commit')
    return NextResponse.json({ ok: true, ...(await recordRelease(commit)) })
  } catch (e) {
    console.error('[cron] whats-new:', e instanceof Error ? e.message : e)
    return NextResponse.json({ ok: false, error: 'The job failed. The portal log has the details.' }, { status: 500 })
  }
}
