/**
 * What's new (owner, 16 December 2026): the notes of the changes people can
 * notice (whats-new/*.json, see its README) and how the page groups them, one
 * block a night. Pure: the loader (data.ts) reads the files and the releases.
 */

export type NoteKind = 'new' | 'improved' | 'fixed' | 'behind'
export const KINDS: readonly { id: NoteKind; label: string }[] = [
  { id: 'new', label: 'New' },
  { id: 'improved', label: 'Improved' },
  { id: 'fixed', label: 'Fixed' },
  { id: 'behind', label: 'Behind the scenes' },
]

export interface Note {
  id: string
  /** The day it was written, YYYY-MM-DD: where it shows before it is recorded in a release. */
  date: string
  kind: NoteKind
  area: string
  title: string
  /** Plain English; **bold** for a button or a name on screen. */
  text: string
  /** Where in the portal: "Requests › Time off", "Every page". */
  where: string
  href?: string
  /** A guide of the System manual about it. */
  guide?: string
  /** Admins and Super Admins only. */
  audience?: 'everyone' | 'admins'
}

const ISO = /^\d{4}-\d{2}-\d{2}$/
const isKind = (k: unknown): k is NoteKind => KINDS.some(x => x.id === k)

/** The notes of one file, or what is wrong with them. A wrong note is left out, never the whole page. */
export function readNotes(file: string, raw: unknown): { notes: Note[]; problems: string[] } {
  const notes: Note[] = [], problems: string[] = []
  if (!Array.isArray(raw)) return { notes, problems: [`${file}: not a list of notes`] }
  raw.forEach((x, i) => {
    const n = x as Partial<Note>
    const bad = !n || typeof n.id !== 'string' || !n.id.trim() ? 'id'
      : typeof n.date !== 'string' || !ISO.test(n.date) ? 'date'
        : !isKind(n.kind) ? 'kind'
          : [n.area, n.title, n.text, n.where].some(s => typeof s !== 'string' || !s.trim()) ? 'area, title, text or where'
            : n.href !== undefined && (typeof n.href !== 'string' || !n.href.startsWith('/')) ? 'href'
              : n.audience !== undefined && n.audience !== 'everyone' && n.audience !== 'admins' ? 'audience' : null
    if (bad) { problems.push(`${file} #${i + 1}: ${bad}`); return }
    notes.push({ id: n.id!.trim(), date: n.date!, kind: n.kind!, area: n.area!.trim(), title: n.title!.trim(), text: n.text!.trim(), where: n.where!.trim(),
      ...(n.href ? { href: n.href } : {}), ...(n.guide ? { guide: n.guide } : {}), ...(n.audience === 'admins' ? { audience: 'admins' as const } : {}) })
  })
  return { notes, problems }
}

export interface Release { id: number; liveAt: string; noteIds: readonly string[]; backfilled: boolean }

export interface Night {
  key: string
  /** When it went live; null for notes not recorded yet (staging: they go live tonight). */
  liveAt: string | null
  /** The day it went live, YYYY-MM-DD in New York. */
  day: string
  backfilled: boolean
  notes: Note[]
}

const NY = 'America/New_York'
export const nyDay = (iso: string): string => new Date(iso).toLocaleDateString('en-CA', { timeZone: NY })

/**
 * One block a night, newest first: each release with its notes (as the viewer
 * may see them), then, on top, the notes not recorded in any release yet.
 * A note in no release shows only when `pending` is asked (staging).
 */
export function nights(notes: readonly Note[], releases: readonly Release[], o: { admin: boolean; pending: boolean }): Night[] {
  const seen = (n: Note) => n.audience !== 'admins' || o.admin
  const byId = new Map(notes.map(n => [n.id, n]))
  const recorded = new Set(releases.flatMap(r => r.noteIds))
  const out: Night[] = [...releases].sort((a, b) => b.liveAt.localeCompare(a.liveAt)).map(r => ({
    key: `r${r.id}`, liveAt: r.liveAt, day: nyDay(r.liveAt), backfilled: r.backfilled,
    notes: r.noteIds.map(id => byId.get(id)).filter((n): n is Note => !!n && seen(n)),
  }))
  if (o.pending) {
    const waiting = notes.filter(n => !recorded.has(n.id) && seen(n))
    if (waiting.length) out.unshift({ key: 'pending', liveAt: null, day: [...waiting].sort((a, b) => b.date.localeCompare(a.date))[0].date, backfilled: false, notes: waiting })
  }
  return out.filter(n => n.notes.length)
}

/** The notes in the build that no release holds yet: what tonight's release records. */
export const unrecorded = (notes: readonly Note[], releases: readonly Pick<Release, 'noteIds'>[]): Note[] => {
  const recorded = new Set(releases.flatMap(r => r.noteIds))
  return notes.filter(n => !recorded.has(n.id))
}

/** "**Yes, send it**" -> pieces to draw, bold or not. */
export function boldParts(text: string): { text: string; bold: boolean }[] {
  return text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map(p => (p.startsWith('**') && p.endsWith('**') ? { text: p.slice(2, -2), bold: true } : { text: p, bold: false }))
}

/** The bell's line: "4 updates to the portal last night: Time off ..., Home ...". */
export function bellLine(ns: readonly Note[]): { title: string; body: string } {
  const shown = ns.filter(n => n.kind !== 'behind')
  const list = shown.length ? shown : ns
  const n = list.length
  return {
    title: `${n} ${n === 1 ? 'update' : 'updates'} to the portal last night`,
    body: list.slice(0, 3).map(x => x.title).join(' · ') + (n > 3 ? ` · and ${n - 3} more` : ''),
  }
}
