/**
 * What's new, on the server (owner, 16 December 2026): the notes in this build
 * (whats-new/*.json), the releases recorded in the database (migration 180),
 * recording tonight's release after the nightly deploy, and who has seen it.
 * Server only; every read and write goes through the privileged client.
 */

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createAdminClient } from '@/lib/supabase/admin'
import { notifyWhatsNew } from '@/lib/notifications/run'
import { IS_STAGING } from '@/lib/environment'
import { bellLine, nights, readNotes, unrecorded, type Night, type Note, type Release } from './notes'

let cache: Note[] | null = null

/** Every note in this build, read once per server start. A wrong note is logged and left out. */
export function loadNotes(): Note[] {
  if (cache) return cache
  const dir = join(process.cwd(), 'whats-new')
  const out: Note[] = []
  let files: string[] = []
  try { files = readdirSync(dir).filter(f => f.endsWith('.json')).sort() } catch { files = [] }
  for (const f of files) {
    try {
      const { notes, problems } = readNotes(f, JSON.parse(readFileSync(join(dir, f), 'utf8')))
      if (problems.length) console.error('[whats-new] notes left out:', problems.join('; '))
      out.push(...notes)
    } catch (e) { console.error(`[whats-new] ${f}:`, e instanceof Error ? e.message : e) }
  }
  const seen = new Set<string>()
  cache = out.filter(n => (seen.has(n.id) ? (console.error(`[whats-new] the id ${n.id} is used twice: the second is left out`), false) : (seen.add(n.id), true)))
  return cache
}

const db = () => createAdminClient()

export async function loadReleases(): Promise<Release[]> {
  const { data, error } = await db().from('portal_releases').select('id, live_at, note_ids, backfilled').order('live_at', { ascending: false }).limit(500)
  if (error) throw new Error(`What's new could not be read: ${error.message}`)
  return ((data ?? []) as { id: number; live_at: string; note_ids: string[] | null; backfilled: boolean }[])
    .map(r => ({ id: r.id, liveAt: r.live_at, noteIds: r.note_ids ?? [], backfilled: r.backfilled }))
}

/** The page: one block a night, as this viewer may see it. Staging also shows what goes live tonight. */
export async function loadWhatsNew(viewer: { admin: boolean }): Promise<Night[]> {
  return nights(loadNotes(), await loadReleases(), { admin: viewer.admin, pending: IS_STAGING })
}

/**
 * After the nightly deploy (deploy/portal/nightly-deploy.sh calls /api/cron/whats-new):
 * the notes this build has that no release holds become tonight's release, and
 * everyone is told in the bell. Nothing new: nothing happens.
 */
export async function recordRelease(commit: string | null): Promise<{ recorded: number; releaseId: number | null }> {
  const fresh = unrecorded(loadNotes(), await loadReleases())
  if (!fresh.length) return { recorded: 0, releaseId: null }
  const { data, error } = await db().from('portal_releases')
    .insert({ commit_sha: commit && /^[0-9a-f]{7,40}$/.test(commit) ? commit : null, note_ids: fresh.map(n => n.id) }).select('id').single()
  if (error || !data) throw new Error(`Tonight's release could not be recorded: ${error?.message ?? 'no row'}`)
  const id = data.id as number
  try {
    const line = bellLine(fresh.filter(n => n.audience !== 'admins'))
    await notifyWhatsNew({ releaseId: id, title: line.title, body: line.body })
    await db().from('portal_releases').update({ notified_at: new Date().toISOString() }).eq('id', id)
  } catch (e) { console.error('[whats-new] bell:', e instanceof Error ? e.message : e) }
  return { recorded: fresh.length, releaseId: id }
}

/** The manual menu's What's new: the changes of the newest night this person has not opened yet. */
export async function pinnedCount(personId: string | null, viewer: { admin: boolean }): Promise<number | null> {
  if (!personId || !(await hasUnseen(personId))) return null
  const latest = (await loadWhatsNew(viewer)).find(n => n.liveAt && !n.backfilled)
  return latest ? latest.notes.length : null
}

/** Opening What's new: the dot on the manual's icon goes until the next release. */
export async function markSeen(personId: string): Promise<void> {
  const at = new Date().toISOString()
  await db().from('whats_new_seen').upsert({ person_id: personId, seen_at: at }, { onConflict: 'person_id' })
  // Opening What's new reads its bell notes too, however it was opened (owner, 17 December 2026).
  const r = await db().from('notifications').update({ read_at: at }).eq('person_id', personId).eq('type_key', 'whats-new').is('read_at', null)
  if (r.error) console.error('[whats-new] bell notes:', r.error.message)
}

/** Whether a release went live after this person last opened What's new (the manual's dot). */
export async function hasUnseen(personId: string): Promise<boolean> {
  const c = db()
  const [last, seen] = await Promise.all([
    c.from('portal_releases').select('live_at').eq('backfilled', false).order('live_at', { ascending: false }).limit(1).maybeSingle(),
    c.from('whats_new_seen').select('seen_at').eq('person_id', personId).maybeSingle(),
  ])
  const liveAt = (last.data as { live_at: string } | null)?.live_at
  if (!liveAt) return false
  const seenAt = (seen.data as { seen_at: string } | null)?.seen_at
  return !seenAt || Date.parse(seenAt) < Date.parse(liveAt)
}
