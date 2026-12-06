import { describe, it, expect } from 'vitest'
import { countsBySlug, fold, marks, search, snippetOf, termsOf, type SearchIndex } from './search'
import chunks from './search-index.json'

const page = (slug: string, title: string, group = 'Requests') => ({ slug, tab: 'guides' as const, group, title, href: `/manual/guides/${slug}` })
const INDEX: SearchIndex = {
  pages: [page('time-off', 'Time off'), page('approvals', 'Approvals'), page('agenda', 'Agenda', 'Your work')],
  chunks: [
    { slug: 'agenda', h: 'Who is away', t: 'Approved vacation shows on the Agenda.' },
    { slug: 'time-off', h: 'Ask for days off', t: 'Pick the Type (Vacation, Sick), the first and last day. Vacation is paid.' },
    { slug: 'approvals', h: 'Decide a request', t: 'The request shows the days and the type.' },
  ],
}

describe('the System manual search (owner, 6 December 2026)', () => {
  it('reads the words without case or accents, two letters or more', () => {
    expect(fold('Férias VACATION')).toBe('ferias vacation')
    expect(termsOf('  Ask a  Vacation!! ')).toEqual(['ask', 'vacation'])
  })
  it('finds the entries holding every word, a word in the title or heading first', () => {
    expect(search(INDEX, 'vacation').map(r => r.page.slug)).toEqual(['time-off', 'agenda'])
    expect(search(INDEX, 'time off').map(r => r.page.slug)).toEqual(['time-off'])
    expect(search(INDEX, 'approvals request')[0]).toMatchObject({ at: 'Decide a request', heading: 'Decide a request' })
    expect(search(INDEX, 'x')).toEqual([])
    expect(countsBySlug(search(INDEX, 'vacation'))).toEqual(new Map([['time-off', 1], ['agenda', 1]]))
  })
  it('shows the sentence around the word, marked', () => {
    expect(marks('Vacation is paid', ['vacation'])).toEqual([{ text: 'Vacation', hit: true }, { text: ' is paid', hit: false }])
    const long = `${'word '.repeat(60)}the Vacation balance ${'more '.repeat(60)}`
    const s = snippetOf(long, ['vacation'])
    expect(s.map(x => x.text).join('')).toMatch(/^….*Vacation balance.*…$/)
    expect(s.some(x => x.hit && x.text === 'Vacation')).toBe(true)
  })
  it('the index covers the manual: a step found by its words', () => {
    const real: SearchIndex = { pages: [page('time-off', 'Time off')], chunks: (chunks as SearchIndex['chunks']).filter(c => c.slug === 'time-off') }
    expect(search(real, 'request time off').length).toBeGreaterThan(0)
  })
})
