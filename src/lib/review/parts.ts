/**
 * A review's parts (two reviewers, owner, 10 November 2026). Every review has
 * the person's self-review and one part per reviewer: the reviewer's
 * feedback, the meeting, the read-and-agree and the approval.
 *
 * Part 0 is the first reviewer's and lives on the review row itself, as it
 * always did (most reviews have one reviewer and nothing about them changed).
 * Part 1, the second reviewer's, is a review_parts row (migration 164). The
 * review row's step is the person's self-review until it is sent, then the
 * first reviewer's part; a first part approved while the second is not keeps
 * the review at "approval" with approved_at set, and the review is approved
 * (step "approved") only when every part is.
 *
 * Since 4 December 2026 a part at "approval" is with the person, to read and
 * agree: the reviewer sent it (final_sent_at) and it is locked. Agreeing
 * approves the part at that moment; nobody approves by hand.
 *
 * Pure: the shapes and the rules. The writes are in the actions.
 */

import type { Step } from './rules'

export type PartStep = 'waiting' | 'review' | 'meeting' | 'approval' | 'approved'
export type PartNo = 0 | 1

/** A review_parts row. */
export interface PartRow {
  id: number; review_id: number; part: 1; reviewer_id: string | null; area: string; step: PartStep
  review_sent_at: string | null; meeting_event_id: string | null; meeting_starts_at: string | null; meeting_ends_at: string | null; meeting_notes: string
  /** Migration 174: the person's own meeting notes, and when the reviewer sent the finished review to read and agree. */
  person_notes?: string | null; final_sent_at?: string | null
  /** Migration 177: with the person for adjustments since (null: with the reviewer), and the last note. */
  adjusting_since?: string | null; adjust_note?: string | null
  agreed_at: string | null; approved_at: string | null; approved_by: string | null
  sent_back_at: string | null; sent_back_by: string | null; sent_back_reason: string | null; sent_back_from: string | null
  updated_at: string
}

/** The review row's fields a part reads (ReviewRow has them all). */
export interface ReviewPartFields {
  id: number; person_id: string; reviewer_id: string | null; phase: 1 | 2; step: Step
  review_sent_at: string | null; meeting_event_id: string | null; meeting_starts_at: string | null; meeting_ends_at: string | null; meeting_notes: string
  person_notes?: string | null; final_sent_at?: string | null
  adjusting_since?: string | null; adjust_note?: string | null
  agreed_at: string | null; approved_at: string | null; approved_by: string | null
  sent_back_at: string | null; sent_back_by: string | null; sent_back_reason: string | null; sent_back_from: string | null
}

export interface Part {
  no: PartNo
  reviewerId: string | null
  /** What this reviewer reviews them for: "Social Media", "SEO". Empty with one reviewer. */
  area: string
  /** 1 the leaders' lane, 2 the teams' (the due dates). A second reviewer is always a Team Leader. */
  lane: 1 | 2
  step: PartStep
  reviewSentAt: string | null
  meetingEventId: string | null; meetingStartsAt: string | null; meetingEndsAt: string | null; meetingNotes: string
  /** The person's own notes on this part's meeting, and when the reviewer sent the finished review to them. */
  personNotes: string; finalSentAt: string | null
  /**
   * "Send for adjustments" (owner, 10 December 2026): at the meeting step, with the person since then (they
   * change their goals for next year, their notes and their questions), null while with the reviewer.
   */
  adjustingSince?: string | null; adjustNote?: string | null
  agreedAt: string | null; approvedAt: string | null; approvedBy: string | null
  sentBack: { at: string; by: string | null; reason: string; from: string | null } | null
}

/** The first part's step, from the review row. */
export function firstPartStep(r: Pick<ReviewPartFields, 'step' | 'approved_at'>): PartStep {
  if (r.step === 'waiting' || r.step === 'self') return 'waiting'
  if (r.step === 'approval' && r.approved_at) return 'approved'
  return r.step
}

const sentBack = (at: string | null, by: string | null, reason: string | null, from: string | null) => (at && reason ? { at, by, reason, from } : null)

/** Every part of a review, the first one first. */
export function partsOf(r: ReviewPartFields, extra: PartRow[], firstArea = ''): Part[] {
  const out: Part[] = [{
    no: 0, reviewerId: r.reviewer_id, area: extra.length ? firstArea : '', lane: r.phase, step: firstPartStep(r),
    reviewSentAt: r.review_sent_at, meetingEventId: r.meeting_event_id, meetingStartsAt: r.meeting_starts_at, meetingEndsAt: r.meeting_ends_at, meetingNotes: r.meeting_notes,
    personNotes: r.person_notes ?? '', finalSentAt: r.final_sent_at ?? null,
    adjustingSince: firstPartStep(r) === 'meeting' ? r.adjusting_since ?? null : null, adjustNote: r.adjust_note ?? null,
    agreedAt: r.agreed_at, approvedAt: r.approved_at, approvedBy: r.approved_by,
    sentBack: sentBack(r.sent_back_at, r.sent_back_by, r.sent_back_reason, r.sent_back_from),
  }]
  for (const x of extra.filter(e => e.review_id === r.id).sort((a, b) => a.part - b.part)) {
    out.push({
      no: 1, reviewerId: x.reviewer_id, area: x.area, lane: 2, step: x.step,
      reviewSentAt: x.review_sent_at, meetingEventId: x.meeting_event_id, meetingStartsAt: x.meeting_starts_at, meetingEndsAt: x.meeting_ends_at, meetingNotes: x.meeting_notes,
      personNotes: x.person_notes ?? '', finalSentAt: x.final_sent_at ?? null,
      adjustingSince: x.step === 'meeting' ? x.adjusting_since ?? null : null, adjustNote: x.adjust_note ?? null,
      agreedAt: x.agreed_at, approvedAt: x.approved_at, approvedBy: x.approved_by,
      sentBack: sentBack(x.sent_back_at, x.sent_back_by, x.sent_back_reason, x.sent_back_from),
    })
  }
  return out
}

/**
 * Who a part waits for: the reviewer reviews, books and holds the meeting and sends the finished review; then
 * the person reads and agrees (owner, 4 December 2026).
 */
export function partWaitsFor(p: Pick<Part, 'step' | 'reviewerId'>, personId: string): string | null {
  switch (p.step) {
    case 'review': return p.reviewerId
    case 'meeting': return p.reviewerId
    case 'approval': return personId
    default: return null
  }
}

/** The meeting is over: only then the reviewer sends the finished review to read and agree. */
export const meetingHeld = (p: Pick<Part, 'meetingEndsAt'>, now: Date) => !!p.meetingEndsAt && new Date(p.meetingEndsAt) <= now

/**
 * The part back one step, with a reason: from the review to the self-review and from the meeting to the review
 * (the reviewer); from read and agree to the meeting (the person sends it back, or the reviewer takes it back).
 */
export function partBack(step: PartStep): PartStep | 'self' | null {
  return step === 'review' ? 'self' : step === 'meeting' ? 'review' : step === 'approval' ? 'meeting' : null
}

/** The review is approved when every part is. */
export const everyPartApproved = (parts: Pick<Part, 'step'>[]) => parts.length > 0 && parts.every(p => p.step === 'approved')

/** The parts of a review this person reviews. */
export const partsFor = (parts: Part[], personId: string | null) => (personId ? parts.filter(p => p.reviewerId === personId) : [])
