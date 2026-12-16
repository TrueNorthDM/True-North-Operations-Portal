import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { bellLine, boldParts, nights, readNotes, unrecorded, type Note } from './notes'
import { PAGES } from '@/lib/manual/registry'

const note = (id: string, more: Partial<Note> = {}): Note => ({ id, date: '2026-12-16', kind: 'new', area: 'Home', title: `Title ${id}`, text: 'Text', where: 'Home', ...more })

describe("What's new (owner, 16 December 2026)", () => {
  it('groups the notes by night, newest first, and shows notes not recorded yet only on staging', () => {
    const notes = [note('a'), note('b', { audience: 'admins' }), note('c')]
    const releases = [{ id: 1, liveAt: '2026-12-15T03:00:00Z', noteIds: ['a', 'b'], backfilled: true }]
    expect(nights(notes, releases, { admin: false, pending: false }).map(n => [n.day, n.notes.map(x => x.id)])).toEqual([['2026-12-14', ['a']]])
    expect(nights(notes, releases, { admin: true, pending: true }).map(n => [n.key, n.notes.map(x => x.id)])).toEqual([['pending', ['c']], ['r1', ['a', 'b']]])
    expect(unrecorded(notes, releases).map(n => n.id)).toEqual(['c'])
  })
  it('leaves out a wrong note, never the whole file', () => {
    const r = readNotes('x.json', [note('ok'), { id: 'bad', kind: 'other' }])
    expect(r.notes.map(n => n.id)).toEqual(['ok'])
    expect(r.problems).toEqual(['x.json #2: date'])
  })
  it('says the night in the bell, without the behind-the-scenes ones', () => {
    expect(bellLine([note('a', { title: 'One' }), note('b', { title: 'Two', kind: 'behind' })])).toEqual({ title: '1 update to the portal last night', body: 'One' })
    expect(boldParts('Click **Yes, send it** now')).toEqual([{ text: 'Click ', bold: false }, { text: 'Yes, send it', bold: true }, { text: ' now', bold: false }])
  })
})

describe("the repository's notes (whats-new/*.json)", () => {
  const dir = join(process.cwd(), 'whats-new')
  const files = readdirSync(dir).filter(f => f.endsWith('.json'))
  const all = files.flatMap(f => readNotes(f, JSON.parse(readFileSync(join(dir, f), 'utf8'))))
  const notes = all.flatMap(r => r.notes)
  it('are all well formed, with ids used once', () => {
    expect(all.flatMap(r => r.problems)).toEqual([])
    expect(notes.length).toBe(new Set(notes.map(n => n.id)).size)
  })
  it('only name guides that exist', () => {
    const guides = new Set(PAGES.filter(p => p.tab === 'guides').map(p => p.slug))
    expect(notes.filter(n => n.guide && !guides.has(n.guide)).map(n => n.id)).toEqual([])
  })
  it('hold every note the backfilled releases name (migration 180)', () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/180_whats_new.sql'), 'utf8')
    const named = [...sql.matchAll(/'([a-z0-9-]+)'/g)].map(m => m[1]).filter(s => !/^\d|^(America|anon)/.test(s) && s.includes('-') && !s.startsWith('2026'))
    const ids = new Set(notes.map(n => n.id))
    expect(named.filter(id => !ids.has(id))).toEqual([])
  })
})
