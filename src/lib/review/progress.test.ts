import { describe, expect, it } from 'vitest'
import { computeCheckinProgress, computeProgress, type ProgressInput } from './progress'
import { planFrom } from './schedule'
import type { Part } from './parts'

const part = (no: 0 | 1, reviewer: string, lane: 1 | 2, step: Part['step'], meeting: string | null = null): Part & { reviewerName: string } => ({
  no, reviewerId: reviewer, reviewerName: reviewer, area: '', lane, step, reviewSentAt: null, meetingEventId: null, meetingStartsAt: meeting, meetingEndsAt: null, meetingNotes: '', personNotes: '', finalSentAt: null,
  agreedAt: null, approvedAt: null, approvedBy: null, sentBack: null,
})
const base = (today: string, over: Partial<ProgressInput> = {}): ProgressInput => ({
  today, now: new Date(`${today}T15:00:00Z`),
  cycle: { year: 2026, started_at: '2026-11-09T14:00:00Z', leaders_open_on: '2026-11-09', ...planFrom('2026-11-09'), company_done_at: '2026-11-10T00:00:00Z', vp_done_at: null },
  reviews: [
    { id: 1, personId: 'amy', name: 'Amy', step: 'self', selfSentAt: null, parts: [part(0, 'Lead', 2, 'waiting')] },
    { id: 2, personId: 'kathleen', name: 'Kathleen', step: 'review', selfSentAt: '2026-11-15T00:00:00Z', parts: [part(0, 'Arnaldo', 1, 'meeting', '2026-11-30T15:00:00Z'), part(1, 'Jeannette', 2, 'review')] },
  ],
  leaders: [{ personId: 'kathleen', name: 'Kathleen', reviewId: 2, teams: [{ id: 's', name: 'Social Media', written: 2 }] }],
  priorities: { company: 3, vp: 0 },
  fmt: d => d,
  ...over,
})

describe('the progress block', () => {
  it('counts each step, a second reviewer once more in the reviewers\' steps', () => {
    const p = computeProgress(base('2026-11-17'))
    const row = (k: string) => p.rows.find(r => r.key === k)!
    expect([row('company').done, row('vp').done]).toEqual([1, 0])
    expect([row('team').done, row('team').total]).toEqual([1, 1])
    expect([row('self').done, row('self').total]).toEqual([1, 2])
    // Three parts: Amy's, and Kathleen's two; only Arnaldo's meeting is booked.
    expect([row('review').done, row('review').total]).toEqual([1, 3])
    expect([row('meet1').total, row('meet2').total]).toEqual([1, 2])
  })
  it('marks the late, and the step under way', () => {
    const p = computeProgress(base('2026-11-23'))
    const self = p.rows.find(r => r.key === 'self')!
    expect(self.state).toBe('late')
    expect(self.items[0]).toMatchObject({ name: 'Amy', late: true, done: false })
    expect(p.lateCount).toBeGreaterThan(0)
    expect(p.rows.find(r => r.key === 'company')!.state).toBe('done')
  })
  it('offers to move the later dates up when a step is done before its date', () => {
    const p = computeProgress(base('2026-11-17', { reviews: [{ id: 2, personId: 'k', name: 'K', step: 'review', selfSentAt: '2026-11-15T00:00:00Z', parts: [part(0, 'A', 1, 'review')] }] }))
    expect(p.rows.find(r => r.key === 'self')!.moveUp).toBe(3)
    expect(p.rows.find(r => r.key === 'review')!.moveUp).toBeNull()
  })
  it('says the week and the share done', () => {
    const p = computeProgress(base('2026-11-17'))
    expect(p.week).toBe(2)
    expect(p.weeks).toBe(6)
    expect(p.pct).toBeGreaterThan(0)
    expect(p.pct).toBeLessThan(100)
  })
})

describe('who is behind each step (owner, 4 December 2026)', () => {
  it('names the person of a one-person step, and groups the reviewers\' steps by reviewer', () => {
    const p = computeProgress(base('2026-11-20', { roles: { vp: 'Arnaldo Oliveira', ciso: 'David Sharpe' } }))
    const row = (k: string) => p.rows.find(r => r.key === k)!
    expect(row('start').owner?.name).toBe('Arnaldo Oliveira')
    expect(row('company').owner?.name).toBe('David Sharpe')
    expect(row('review').byReviewer).toBe(true)
    expect(row('self').byReviewer).toBeUndefined()
    // A reminder goes to who it waits on: the person for their self-review, the reviewer for the review.
    expect(row('self').items.find(x => x.personId === 'amy')?.to).toBe('amy')
    expect(row('review').items.find(x => x.personId === 'kathleen' && x.part === 1)?.to).toBe('Jeannette')
    expect(row('review').items.find(x => x.personId === 'amy')?.to).toBeNull()
  })
})

describe('the last steps: sent to read and agree, then agreed (owner, 4 December 2026)', () => {
  const reviews: ProgressInput['reviews'] = [
    // Held yesterday, the final remarks not sent yet: it waits on the reviewer.
    { id: 1, personId: 'amy', name: 'Amy', step: 'meeting', selfSentAt: '2026-11-15T00:00:00Z', parts: [{ ...part(0, 'Lead', 2, 'meeting', '2026-12-07T15:00:00Z'), meetingEndsAt: '2026-12-07T15:45:00Z' }] },
    // Sent to the person: the reviewer's step is done, the person's is not.
    { id: 2, personId: 'bob', name: 'Bob', step: 'approval', selfSentAt: '2026-11-15T00:00:00Z', parts: [{ ...part(0, 'Lead', 2, 'approval', '2026-12-04T15:00:00Z'), finalSentAt: '2026-12-05T15:00:00Z' }] },
    // Agreed, which approved it.
    { id: 3, personId: 'cat', name: 'Cat', step: 'approved', selfSentAt: '2026-11-15T00:00:00Z', parts: [{ ...part(0, 'Lead', 2, 'approved', '2026-12-03T15:00:00Z'), agreedAt: '2026-12-06T15:00:00Z', approvedAt: '2026-12-06T15:00:00Z' }] },
    // Two reviewers: one part agreed, the other still at the meeting.
    { id: 4, personId: 'kathleen', name: 'Kathleen', step: 'meeting', selfSentAt: '2026-11-15T00:00:00Z', parts: [{ ...part(0, 'Arnaldo', 1, 'approved', '2026-12-01T15:00:00Z'), approvedAt: '2026-12-02T15:00:00Z' }, part(1, 'Jeannette', 2, 'meeting', '2026-12-20T15:00:00Z')] },
  ]
  const p = computeProgress(base('2026-12-08', { reviews, leaders: [] }))
  const row = (k: string) => p.rows.find(r => r.key === k)!
  it('names the steps by what is done in them, with nobody approving', () => {
    expect(p.rows.map(r => r.label).slice(-4)).toEqual([
      'Leaders: meeting held and final remarks sent', 'Teams: meeting held and final remarks sent', 'Leaders: read and agreed', 'Teams: read and agreed',
    ])
    expect(p.rows.some(r => /approv/i.test(r.label))).toBe(false)
    expect([row('meet2').byReviewer, row('appr2').byReviewer]).toEqual([true, undefined])
  })
  it('counts a part as sent once it is with the person, and as agreed once approved', () => {
    expect([row('meet2').done, row('meet2').total]).toEqual([2, 4])
    expect([row('appr2').done, row('appr2').total]).toEqual([1, 4])
    expect([row('meet1').done, row('appr1').done, row('appr1').total]).toEqual([1, 1, 1])
  })
  it('waits on the reviewer until it is sent, then on the person', () => {
    const item = (k: string, id: string) => row(k).items.find(x => x.personId === id)!
    expect(item('meet2', 'amy')).toMatchObject({ where: 'Met, final remarks to send', to: 'Lead', done: false })
    expect(item('meet2', 'kathleen')).toMatchObject({ where: 'Meeting booked for 2026-12-20', to: 'Jeannette' })
    expect(item('meet2', 'bob')).toMatchObject({ done: true, to: null })
    expect(item('appr2', 'bob')).toMatchObject({ where: 'Sent, waiting to read and agree', to: 'bob', done: false })
    expect(item('appr2', 'cat')).toMatchObject({ done: true, to: null })
  })
})

describe('the 6-month check-in block', () => {
  const items = [
    { reviewId: 1, personId: 'a', name: 'Amy', reviewer: 'Lead', area: '', part: 0 as const, booked: '2027-05-18T15:00:00Z', finished: null },
    { reviewId: 2, personId: 'k', name: 'Kathleen', reviewer: 'Arnaldo', area: 'Social Media', part: 0 as const, booked: null, finished: null },
    { reviewId: 2, personId: 'k', name: 'Kathleen', reviewer: 'Jeannette', area: 'SEO', part: 1 as const, booked: '2027-05-12T15:00:00Z', finished: '2027-05-12T16:00:00Z' },
  ]
  const cycle = { checkin_started_at: '2027-05-10T14:00:00Z', checkin_told_at: '2027-05-13T14:00:00Z', ck_priorities_due: '2027-05-14', ck_book_due: '2027-05-21', ck_done_due: '2027-06-04' }
  it('has four steps and counts each reviewer\'s part', () => {
    const p = computeCheckinProgress({ today: '2027-05-17', cycle, priorities: { total: 3, checked: 3 }, items, fmt: d => d })
    expect(p.rows.map(r => [r.key, r.done, r.total, r.state])).toEqual([
      ['ck-start', 1, 1, 'done'], ['ck-pri', 1, 1, 'done'], ['ck-book', 2, 3, 'now'], ['ck-done', 1, 3, 'now'],
    ])
    expect(p.rows[2].items[0]).toMatchObject({ name: 'Kathleen', reviewer: 'Arnaldo', done: false })
  })
  it('is late after the booking date', () => {
    const p = computeCheckinProgress({ today: '2027-05-24', cycle, priorities: { total: 3, checked: 3 }, items, fmt: d => d })
    expect(p.rows[2].state).toBe('late')
    expect(p.lateCount).toBe(1)
  })
})

describe('a team with no priorities this year (Tina and owner, 11 December 2026)', () => {
  it('counts as done, and says so', () => {
    const p = computeProgress(base('2026-11-17', { leaders: [{ personId: 'tina', name: 'Tina', reviewId: 3, teams: [{ id: 'aa', name: 'Admin Assistants', written: 0, skipped: true }] }] }))
    const team = p.rows.find(r => r.key === 'team')!
    expect([team.done, team.total]).toEqual([1, 1])
    expect(team.items[0].where).toBe('No priorities this year')
  })
  it('still asks while it is neither written nor skipped', () => {
    const p = computeProgress(base('2026-11-17', { leaders: [{ personId: 'tina', name: 'Tina', reviewId: 3, teams: [{ id: 'aa', name: 'Admin Assistants', written: 0 }] }] }))
    expect(p.rows.find(r => r.key === 'team')!.items[0].where).toBe('None yet for Admin Assistants')
  })
})
