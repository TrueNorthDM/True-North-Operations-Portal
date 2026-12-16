'use server'

/** What's new opened (owner, 16 December 2026): the dot on the manual's icon goes until the next release. */

import { getViewAs } from '@/lib/auth/view-as-server'
import { requireSurface } from '@/lib/access/resolve'
import { markSeen } from '@/lib/whats-new/data'

export async function markWhatsNewSeen(): Promise<{ ok: boolean }> {
  // A View Stage preview only looks: the previewed person has not seen it.
  if (await getViewAs()) return { ok: false }
  const access = await requireSurface('manual')
  if (!access.personId) return { ok: false }
  await markSeen(access.personId)
  return { ok: true }
}
