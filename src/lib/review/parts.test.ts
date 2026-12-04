import { describe, expect, it } from 'vitest'
import { everyPartApproved, firstPartStep, meetingHeld, partBack, partsOf, partWaitsFor, type PartRow } from './parts'

const review = (over: Partial<Parameters<typeof partsOf>[0]> = {}) => ({
  id: 1, person_id: 'kathleen', reviewer_id: 'arnaldo', phase: 1 as const, step: 'review' as const,
  review_sent_at: null, meeting_event_id: null, meeting_starts_at: null, meeting_ends_at: null, meeting_notes: '',
  agreed_at: null, approved_at: null, approved_by: null, sent_back_at: null, sent_back_by: null, sent_back_reason: null, sent_back_from: null, ...over,
})
const second = (over: Partial<PartRow> = {}): PartRow => ({
  id: 9, review_id: 1, part: 1, reviewer_id: 'jeannette', area: 'SEO', step: 'review', review_sent_at: null, meeting_event_id: null, meeting_starts_at: null,
  meeting_ends_at: null, meeting_notes: '', agreed_at: null, approved_at: null, approved_by: null, sent_back_at: null, sent_back_by: null, sent_back_reason: null,
  sent_back_from: null, updated_at: '2026-11-20T00:00:00Z', ...over,
})

describe('the parts of a review', () => {
  it('reads the first part from the review row, the second from its own row', () => {
    const parts = partsOf(review(), [second()], 'Social Media')
    expect(parts.map(p => [p.no, p.reviewerId, p.area, p.lane, p.step])).toEqual([[0, 'arnaldo', 'Social Media', 1, 'review'], [1, 'jeannette', 'SEO', 2, 'review']])
    // With one reviewer the part is not named after a team.
    expect(partsOf(review(), [], 'Social Media')[0].area).toBe('')
  })
  it('keeps the first part waiting during the self-review, and approved once its approval is stamped', () => {
    expect(firstPartStep({ step: 'self', approved_at: null })).toBe('waiting')
    expect(firstPartStep({ step: 'approval', approved_at: null })).toBe('approval')
    expect(firstPartStep({ step: 'approval', approved_at: '2026-12-10T15:00:00Z' })).toBe('approved')
  })
  it('is approved only when every part is', () => {
    const half = partsOf(review({ step: 'approval', approved_at: '2026-12-10T15:00:00Z' }), [second({ step: 'approval' })])
    expect(everyPartApproved(half)).toBe(false)
    const all = partsOf(review({ step: 'approval', approved_at: '2026-12-10T15:00:00Z' }), [second({ step: 'approved' })])
    expect(everyPartApproved(all)).toBe(true)
  })
  // Owner, 4 December 2026: the reviewer sends the finished review after the meeting; the person reads and agrees.
  it('waits for the reviewer through the meeting, even once it is over, then for the person to read and agree', () => {
    const p = partsOf(review({ step: 'meeting', meeting_starts_at: '2026-12-04T15:00:00Z', meeting_ends_at: '2026-12-04T15:45:00Z' }), [])[0]
    expect(partWaitsFor({ ...p, step: 'waiting' }, 'kathleen')).toBeNull()
    expect(partWaitsFor({ ...p, step: 'review' }, 'kathleen')).toBe('arnaldo')
    expect(partWaitsFor(p, 'kathleen')).toBe('arnaldo')
    expect(partWaitsFor({ ...p, step: 'approval' }, 'kathleen')).toBe('kathleen')
    expect(partWaitsFor({ ...p, step: 'approved' }, 'kathleen')).toBeNull()
  })
  it('lets the reviewer send only once the meeting is over', () => {
    const p = partsOf(review({ step: 'meeting', meeting_starts_at: '2026-12-04T15:00:00Z', meeting_ends_at: '2026-12-04T15:45:00Z' }), [])[0]
    expect(meetingHeld(p, new Date('2026-12-04T15:30:00Z'))).toBe(false)
    expect(meetingHeld(p, new Date('2026-12-04T15:45:00Z'))).toBe(true)
    expect(meetingHeld({ meetingEndsAt: null }, new Date('2026-12-04T16:00:00Z'))).toBe(false)
  })
  it('keeps each side\'s meeting notes and when the finished review was sent, on both parts', () => {
    const parts = partsOf(
      review({ step: 'approval', meeting_notes: 'Mine', person_notes: 'Hers', final_sent_at: '2026-12-05T15:00:00Z' }),
      [second({ step: 'meeting', meeting_notes: 'SEO notes', person_notes: 'Her SEO notes' })],
    )
    expect(parts.map(p => [p.meetingNotes, p.personNotes, p.finalSentAt])).toEqual([['Mine', 'Hers', '2026-12-05T15:00:00Z'], ['SEO notes', 'Her SEO notes', null]])
    // A row from before migration 174 has neither column.
    expect(partsOf(review(), [])[0]).toMatchObject({ personNotes: '', finalSentAt: null })
  })
  it('with two reviewers, is approved only when the person has agreed to both parts', () => {
    const agreed = '2026-12-10T15:00:00Z'
    // The person agreed to the first part (its approval is stamped) while the second is still with them.
    const one = partsOf(review({ step: 'approval', agreed_at: agreed, approved_at: agreed }), [second({ step: 'approval', final_sent_at: '2026-12-09T15:00:00Z' })])
    expect(one.map(p => p.step)).toEqual(['approved', 'approval'])
    expect(everyPartApproved(one)).toBe(false)
    expect(one.map(p => partWaitsFor(p, 'kathleen'))).toEqual([null, 'kathleen'])
    const both = partsOf(review({ step: 'approval', agreed_at: agreed, approved_at: agreed }), [second({ step: 'approved', agreed_at: agreed, approved_at: agreed })])
    expect(everyPartApproved(both)).toBe(true)
  })
  it('goes back one step, from the review to the self-review', () => {
    expect(partBack('review')).toBe('self')
    expect(partBack('meeting')).toBe('review')
    expect(partBack('approval')).toBe('meeting')
    expect(partBack('approved')).toBeNull()
  })
})
