import { describe, it, expect } from 'vitest'
import { GUIDE_PAGE, guideTitle, helpFor, jumpsFor, partId } from './page-help'
import { PAGES } from './registry'

describe('the manual and the pages, both ways (owner, 11 December 2026)', () => {
  it('finds the guide of a page, and the part a page is about', () => {
    expect(helpFor('/agenda')).toEqual({ slug: 'agenda' })
    expect(helpFor('/agenda/settings/')).toEqual({ slug: 'agenda-settings' })
    expect(helpFor('/requests/time-off')).toEqual({ slug: 'time-off' })
    expect(helpFor('/human-resources/reviews/33')).toEqual({ slug: 'annual-review', part: 'your-self-review' })
    expect(helpFor('/human-resources/reviews')).toEqual({ slug: 'annual-review', part: 'for-reviewers' })
    expect(helpFor('/directory/0c1d')).toEqual({ slug: 'directory' })
  })
  it('has no icon where there is no guide, nor on Home', () => {
    expect(helpFor('/tickets')).toBeNull()
    expect(helpFor('/')).toBeNull()
    expect(helpFor('/manual/guides/agenda')).toBeNull()
  })
  it('only names guides that exist', () => {
    const guides = new Set(PAGES.filter(p => p.tab === 'guides').map(p => p.slug))
    expect(Object.keys(GUIDE_PAGE).filter(s => !guides.has(s))).toEqual([])
  })
  it('jumps to the parts of a guide, or to the guides next to it', () => {
    expect(partId('For the VP of Operations, the CISO and HR')).toBe('for-the-vp-of-operations-the-ciso-and-hr')
    expect(jumpsFor('annual-review').map(j => j.part)).toEqual(['your-self-review', 'for-reviewers', 'two-reviewers', 'for-the-vp-of-operations-the-ciso-and-hr', 'the-6-month-check-in'])
    expect(jumpsFor('agenda-settings').map(j => j.slug)).toEqual(['agenda', 'agenda-settings'])
    expect(jumpsFor('time-off')).toEqual([])
    expect(guideTitle('time-off')).toBe('Time off')
  })
})
