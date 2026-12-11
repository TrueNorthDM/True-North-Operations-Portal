/**
 * One review, read for the page, the PDF and the Drive copy (design handoff,
 * 3 November 2026, C3 to F1). Plain data: names instead of ids, dates as
 * stored, what the viewer may do worked out here, once.
 */

import { managerKeys, templateFor, type Template } from './template'
import {
  dueOf, isLeadPositionName, monthLabel, type GoalResult, type GoalStatus, type Step,
} from './rules'
import {
  canSeePerson, loadAllCheckins, loadAnswers, loadCycle, loadHrSettings, loadGoals, loadImports, loadLog, loadParts, loadPersonReviews, loadPriorities, loadReview, loadTeamStates,
  nameIn, prioritiesFor, type Cycle, type Goal, type ImportRow, type ReviewRow, type ReviewViewer, type Roster, type TeamPriorityState,
} from './data'
import { rdb } from './data'
import { partsOf, partWaitsFor, type PartNo, type PartStep } from './parts'
import { goalsOpen } from './schedule'

export interface PriorityView { id: number; n: number; scope: string; teamId: string | null; kind: 'company' | 'vp' | 'team'; title: string; body: string; goals: number
  /** Who wrote it, by name (owner, 6 December 2026: each group says where its priorities come from). */
  by?: string | null
  /** The goals of this review that serve it, to name on the card and jump to. */
  served?: { id: number; n: number; what: string; part: PartNo | null }[]
  /** At the 6-month check-in. */
  mid: { status: 'same' | 'changed' | 'added'; note: string } | null }
export interface GoalView {
  id: number; n: number; what: string; how: string; byMonth: string | null; byLabel: string; term: '6m' | '1y' | null
  priorityId: number | null; priorityTitle: string | null
  addedByReviewer: boolean; addedByName: string | null; changedByName: string | null
  original: { what?: string; how?: string; by_month?: string | null; term?: string | null; priority_id?: number | null } | null
  status: GoalStatus; result: GoalResult | null; resultComment: string; fromLastReview: boolean
  /** With two reviewers: the part (reviewer) it is for. */
  part: PartNo | null
  /** Adjusted or added at the 6-month check-in, and by whom; null for a goal as the annual review left it. */
  checkin: { change: 'adjusted' | 'added'; by: string } | null
  /** Changed by the person at the meeting step, when (migration 176). */
  personChangedAt: string | null
  /** Removed by the person at the meeting step: struck through until the review is approved (migration 176). */
  removed: { by: string; at: string } | null
}
/** "Expected in <year> that didn't happen" (owner, 6 December 2026): one item of the list. */
export interface ExpectedView {
  id: number; what: string
  /** The goal of the year under review it comes from, or null for anything else. */
  fromGoal: { id: number; n: number; what: string; result: GoalResult | null } | null
  dependedOn: 'person' | 'reviewer' | 'team' | 'company' | null
  status: 'wanted' | 'dropped'
  /** The goal for next year made from it. */
  goal: { id: number; n: number } | null
  addedBy: string; mine: boolean
}

export interface TeamBlock { teamId: string; teamName: string; state: TeamPriorityState['state']; reason: string | null; sentAt: string | null; /** No priorities this year (migration 179). */ skipped: boolean; priorities: { id: number; title: string; body: string; supportsId: number | null }[] }

/** One reviewer's part of the review (two reviewers, owner, 10 November 2026). */
export interface PartView {
  no: PartNo
  reviewer: { id: string | null; name: string }
  /** "Social Media", "SEO"; empty with one reviewer. */
  area: string
  lane: 1 | 2
  step: PartStep
  due: string | null
  waitsFor: string | null
  /** The viewer is this part's reviewer. */
  mine: boolean
  /** The reviewer's answers (the Manager's Feedback). */
  answers: Record<string, { body: string; copied: boolean }>
  /** Their questions for the meeting (owner, 6 December 2026); null while the person may not see them yet. */
  questions: string | null
  /**
   * finalSent: the reviewer sent the finished review to read and agree (owner, 4 December 2026). approvedBy is
   * a name only on a review a reviewer approved by hand (before that change); since then the person's
   * agreement approves it and approvedBy is null.
   */
  dates: { reviewSent: string | null; finalSent: string | null; agreed: string | null; approved: string | null; approvedBy: string | null }
  /** notes are the reviewer's; personNotes the person's own (each edits only theirs, both read both). */
  meeting: { eventId: string | null; startsAt: string | null; endsAt: string | null; notes: string; personNotes: string; held: boolean; how: 'online' | 'in_person' | null; place: string | null }
  sentBack: { at: string; by: string; reason: string; from: string | null } | null
  /** "Send for adjustments" (owner, 10 December 2026): with the person now, and the last note sent with it. */
  adjusting: boolean
  adjustNote: string | null
}

export interface ReviewView {
  id: number; year: number; cycle: Cycle; step: Step; phase: 1 | 2
  person: { id: string; name: string; title: string | null; teamName: string | null; hireDate: string | null; avatarUrl: string | null; teamLeaderName: string | null }
  reviewer: { id: string | null; name: string }
  role: 'person' | 'reviewer' | 'reader'
  waitsFor: string | null
  due: string | null
  template: Template
  answers: Record<string, { body: string; copied: boolean }>
  pastGoals: GoalView[]
  /** The person's questions for the meeting (owner, 6 December 2026). */
  personQuestions: string
  /** When the person told their reviewer(s) the goals changed at the meeting step are ready (migration 176). */
  goalsToldAt: string | null
  /** What was expected in the year and did not happen, and the year's goals not fully met, to add to it. */
  expected: ExpectedView[]
  expectedFrom: { id: number; n: number; what: string; result: GoalResult }[]
  goals: GoalView[]
  priorities: PriorityView[]
  /** The Team Leader's own review: the teams they lead, with their priorities to write. */
  teamBlocks: TeamBlock[]
  /** Who approves team priorities: the VP of Operations and the CISO, by name. */
  approvers: string[]
  /** Every reviewer's part, the first one first. reviewer, dates, meeting and sentBack above are the first part's. */
  parts: PartView[]
  /** The viewer's own part, when they are one of the reviewers. */
  myPart: PartNo | null
  /** The goals for next year can be written: the priorities are ready (schedule.ts goalsOpen). */
  goalsOpen: boolean
  /** The person has read the "approved" window. */
  approvedSeen: boolean
  /** The 6-month check-in (owner, 10 November 2026), once the VP told everyone; one entry per reviewer's part. */
  checkin: { dueBook: string | null; dueDone: string | null; parts: { no: PartNo; reviewer: string; area: string; startsAt: string | null; finishedAt: string | null; personNote: string; managerNote: string }[]
    /** The company priorities as checked mid-year. */
    priorities: { title: string; status: 'same' | 'changed' | 'added'; note: string }[] } | null
  /** HR by name and the Drive folder the approved PDF goes to, for the approval's words (design handoff, E3). */
  hr: string | null; driveFolder: string | null
  lastImport: (ImportRow & { url: string }) | null
  canCopyJob: boolean
  dates: { selfSent: string | null; reviewSent: string | null; finalSent: string | null; agreed: string | null; approved: string | null; approvedBy: string | null; opened: string | null }
  meeting: { eventId: string | null; startsAt: string | null; endsAt: string | null; notes: string; personNotes: string; held: boolean
    /** From the Agenda event: online (Google Meet) or in person, and where. */
    how: 'online' | 'in_person' | null; place: string | null }
  sentBack: { at: string; by: string; reason: string; from: string | null } | null
  pdf: { ready: boolean; name: string | null; drive: ReviewRow['drive_status']; driveError: string | null; driveLink: string | null }
  log: { text: string; at: string; who: string }[]
  updatedAt: string
}

const tidy = (g: Goal, n: number, pri: Map<number, string>, roster: Roster, fromLast: boolean): GoalView => ({
  id: g.id, n, what: g.what, how: g.how, byMonth: g.by_month, byLabel: monthLabel(g.by_month), term: g.term,
  priorityId: g.priority_id, priorityTitle: g.priority_id ? pri.get(g.priority_id) ?? null : null,
  addedByReviewer: g.added_by_reviewer, addedByName: g.added_by_reviewer ? nameIn(roster, g.added_by) : null,
  changedByName: g.changed_by ? nameIn(roster, g.changed_by) : null, original: g.original,
  status: g.status, result: g.result, resultComment: g.result_comment, fromLastReview: fromLast, part: g.part ?? null,
  checkin: g.checkin_change ? { change: g.checkin_change, by: nameIn(roster, g.checkin_by ?? g.changed_by ?? g.added_by) } : null,
  personChangedAt: g.person_changed_at ?? null, removed: g.removed_at ? { by: nameIn(roster, g.removed_by), at: g.removed_at } : null,
})

const eventPlace = async (id: string | null) => id ? (await rdb().from('agenda_events').select('how, place').eq('id', id).maybeSingle()).data as { how: string | null; place: string | null } | null : null

/** The review as `viewer` may see it, or null when it is not theirs to see. */
export async function loadReviewView(id: number, viewer: ReviewViewer | 'server', roster: Roster, now = new Date()): Promise<ReviewView | null> {
  const r = await loadReview(id)
  if (!r) return null
  if (viewer !== 'server' && !canSeePerson(viewer, r.person_id)) return null
  const cycle = (await rdb().from('review_cycles').select('*').eq('id', r.cycle_id).maybeSingle()).data as Cycle | null
  if (!cycle) return null
  const [answers, answers1, extra, nextGoals, pastGoalsAll, priorities, states, imports, history, log, expectedRows] = await Promise.all([
    loadAnswers(r.id),
    loadAnswers(r.id, 1),
    loadParts([r.id]),
    loadGoals({ reviewId: r.id, withRemoved: true }),
    loadGoals({ personId: r.person_id, years: [cycle.year] }),
    loadPriorities(cycle.id),
    loadTeamStates(cycle.id),
    loadImports({ personId: r.person_id }),
    loadPersonReviews(r.person_id),
    loadLog({ reviewId: r.id }, 30),
    rdb().from('review_expected').select('id, what, from_goal_id, depended_on, status, goal_id, added_by').eq('review_id', r.id).order('position').order('id')
      .then((x: { data: unknown }) => (x.data ?? []) as { id: number; what: string; from_goal_id: number | null; depended_on: ExpectedView['dependedOn']; status: ExpectedView['status']; goal_id: number | null; added_by: string | null }[]),
  ])
  const p = roster.people.get(r.person_id)
  const team = r.team_id ? roster.teams.get(r.team_id) : null
  const me = viewer === 'server' ? null : viewer.personId
  const firstArea = r.team_id ? roster.teams.get(r.team_id)?.name ?? '' : ''
  const rawParts = partsOf(r, extra, firstArea)
  const myPart = me ? rawParts.find(x => x.reviewerId === me)?.no ?? null : null
  const role: ReviewView['role'] = me && me === r.person_id ? 'person' : myPart !== null ? 'reviewer' : 'reader'

  // Their team's priorities: every team they are in, so someone with two reviewers sees both teams'.
  const myTeams = [r.team_id, ...roster.members.filter(m => m.personId === r.person_id).map(m => m.teamId)]
  const visible = prioritiesFor(priorities, myTeams)
  const priTitle = new Map(priorities.map(x => [x.id, x.title]))
  const goals = nextGoals.filter(g => g.goal_year === cycle.year + 1).map((g, i) => tidy(g, i + 1, priTitle, roster, false))
  const prev = history.find(h => h.year === cycle.year - 1) ?? null
  // Last year's goals: agreed in last year's review, or read from last year's file (marked_in still empty until marked).
  const pastGoals = pastGoalsAll.filter(g => g.review_id === null ? g.marked_in === r.id || g.marked_in === null : true).map((g, i) => tidy(g, i + 1, priTitle, roster, g.review_id !== null))
  const kept = goals.filter(g => !g.removed)
  const served = (pid: number) => kept.filter(g => g.priorityId === pid).length
  const expected: ExpectedView[] = expectedRows.map((e: typeof expectedRows[number]) => {
    const fg = e.from_goal_id ? pastGoals.find(g => g.id === e.from_goal_id) : undefined
    const ng = e.goal_id ? goals.find(g => g.id === e.goal_id) : undefined
    return {
      id: e.id, what: e.what, fromGoal: fg ? { id: fg.id, n: fg.n, what: fg.what, result: fg.result } : null, dependedOn: e.depended_on, status: e.status,
      goal: ng ? { id: ng.id, n: ng.n } : null, addedBy: nameIn(roster, e.added_by) || 'Someone', mine: !!me && e.added_by === me,
    }
  })
  const listed = new Set(expectedRows.map((e: typeof expectedRows[number]) => e.from_goal_id))
  const expectedFrom = pastGoals.filter(g => (g.result === 'not_met' || g.result === 'partly') && !listed.has(g.id)).map(g => ({ id: g.id, n: g.n, what: g.what, result: g.result! }))
  const prioritiesView: PriorityView[] = visible.map((x, i) => ({
    id: x.id, n: i + 1, scope: x.team_id ? roster.teams.get(x.team_id)?.name ?? 'Team' : x.kind === 'vp' ? 'Operations' : 'Whole company', teamId: x.team_id, kind: x.kind ?? (x.team_id ? 'team' : 'company'),
    title: x.title, body: x.body, goals: served(x.id), by: nameIn(roster, x.created_by) || null,
    served: kept.filter(g => g.priorityId === x.id).map(g => ({ id: g.id, n: g.n, what: g.what, part: g.part })), mid: x.mid_status ? { status: x.mid_status, note: x.mid_note ?? '' } : null,
  }))

  const leads = roster.members.filter(m => m.personId === r.person_id && isLeadPositionName(m.position)).map(m => m.teamId)
  const teamBlocks: TeamBlock[] = leads.filter(t => roster.teams.has(t)).map(t => {
    const st = states.get(t)
    return {
      teamId: t, teamName: roster.teams.get(t)!.name, state: st?.state ?? 'draft', reason: st?.state === 'returned' ? st.return_reason : null, sentAt: st?.sent_at ?? null, skipped: !!st?.skipped_at,
      priorities: priorities.filter(x => x.team_id === t).map(x => ({ id: x.id, title: x.title, body: x.body, supportsId: x.supports_id })),
    }
  })

  const lastImport = imports.filter(i => i.year === cycle.year - 1).sort((a, b) => (b.imported_at ?? '').localeCompare(a.imported_at ?? ''))[0] ?? null
  const ans: ReviewView['answers'] = {}
  for (const [k, a] of answers) ans[k] = { body: a.body, copied: a.copied }

  const teamLeader = r.phase === 2 ? nameIn(roster, r.reviewer_id) : null
  const hrSet = await loadHrSettings()
  const held = !!r.meeting_ends_at && new Date(r.meeting_ends_at) <= now
  const ev = await eventPlace(r.meeting_event_id)
  const mgr = managerKeys(templateFor(cycle.year))
  // Since 4 December 2026 the person's agreement approves the review: only an approval by hand has a name.
  const approver = (by: string | null) => (by && by !== r.person_id ? nameIn(roster, by) : null)
  const partViews: PartView[] = await Promise.all(rawParts.map(async x => {
    const pe = x.no === 0 ? ev : await eventPlace(x.meetingEventId)
    const src = x.no === 0 ? answers : answers1
    const ans: PartView['answers'] = {}
    for (const [k, a] of src) if (mgr.has(k)) ans[k] = { body: a.body, copied: a.copied }
    // The reviewer's questions reach the person once the review is saved, as the review itself does.
    const hidden = me === r.person_id && (x.step === 'waiting' || x.step === 'review')
    return {
      no: x.no, reviewer: { id: x.reviewerId, name: nameIn(roster, x.reviewerId) || 'Nobody yet' }, area: x.area, lane: x.lane, step: x.step,
      due: dueOf(x.step === 'waiting' ? 'self' : x.step, x.lane, cycle),
      waitsFor: x.step === 'waiting' ? (r.step === 'self' ? r.person_id : null) : partWaitsFor(x, r.person_id),
      mine: !!me && x.reviewerId === me,
      answers: ans,
      questions: hidden ? null : src.get('reviewer_questions')?.body ?? '',
      dates: { reviewSent: x.reviewSentAt, finalSent: x.finalSentAt, agreed: x.agreedAt, approved: x.approvedAt, approvedBy: approver(x.approvedBy) },
      meeting: { eventId: x.meetingEventId, startsAt: x.meetingStartsAt, endsAt: x.meetingEndsAt, notes: x.meetingNotes, personNotes: x.personNotes, held: !!x.meetingEndsAt && new Date(x.meetingEndsAt) <= now,
        how: pe?.how === 'online' || pe?.how === 'in_person' ? pe.how : null, place: pe?.place ?? null },
      sentBack: x.sentBack ? { at: x.sentBack.at, by: nameIn(roster, x.sentBack.by), reason: x.sentBack.reason, from: x.sentBack.from } : null,
      adjusting: x.step === 'meeting' && !!x.adjustingSince, adjustNote: x.adjustNote ?? null,
    }
  }))
  let checkin: ReviewView['checkin'] = null
  if (r.step === 'approved' && cycle.checkin_told_at) {
    const cks = await loadAllCheckins(cycle.id, [r.person_id])
    checkin = {
      dueBook: cycle.ck_book_due ?? null, dueDone: cycle.ck_done_due ?? null,
      parts: partViews.map(p => { const ck = cks.find(x => x.part === p.no); return { no: p.no, reviewer: p.reviewer.name, area: p.area, startsAt: ck?.starts_at ?? null, finishedAt: ck?.finished_at ?? null, personNote: ck?.person_note ?? '', managerNote: ck?.manager_note ?? '' } }),
      priorities: priorities.filter(x => !x.team_id && x.mid_status).map(x => ({ title: x.title, status: x.mid_status!, note: x.mid_note ?? '' })),
    }
  }
  // Who the review waits for now: the person in the self-review, else the first part still open.
  const open = partViews.find(x => x.step !== 'approved' && x.waitsFor)
  return {
    id: r.id, year: cycle.year, cycle, step: r.step, phase: r.phase,
    person: { id: r.person_id, name: p?.name ?? 'Someone', title: p?.title ?? null, teamName: team?.name ?? null, hireDate: p?.hireDate ?? null, avatarUrl: p?.avatarUrl ?? null, teamLeaderName: teamLeader },
    reviewer: { id: r.reviewer_id, name: nameIn(roster, r.reviewer_id) || 'Nobody yet' },
    role,
    waitsFor: r.step === 'self' ? r.person_id : r.step === 'approved' ? null : open?.waitsFor ?? null,
    due: r.step === 'self' ? dueOf('self', r.phase, cycle) : open?.due ?? null,
    template: templateFor(cycle.year),
    answers: ans,
    personQuestions: answers.get('person_questions')?.body ?? '',
    goalsToldAt: r.goals_told_at ?? null,
    expected,
    expectedFrom,
    pastGoals,
    goals,
    priorities: prioritiesView,
    teamBlocks,
    parts: partViews,
    myPart,
    goalsOpen: goalsOpen(cycle, todayIn(now)),
    approvedSeen: !!r.approved_seen_at,
    checkin,
    hr: hrSet.hrId ? nameIn(roster, hrSet.hrId) : null, driveFolder: hrSet.driveFolderName,
    approvers: teamBlocks.length ? await loadHrSettings().then(h => [h.vpId, h.cisoId].filter((x): x is string => !!x && x !== r.person_id).map(x => nameIn(roster, x))) : [],
    lastImport: lastImport ? { ...lastImport, url: `/human-resources/imports/${lastImport.id}/file` } : null,
    canCopyJob: !!prev || !!lastImport?.found && Object.values(lastImport.found.job ?? {}).some(Boolean),
    dates: { selfSent: r.self_sent_at, reviewSent: r.review_sent_at, finalSent: r.final_sent_at ?? null, agreed: r.agreed_at, approved: r.approved_at, approvedBy: approver(r.approved_by), opened: r.opened_at },
    meeting: { eventId: r.meeting_event_id, startsAt: r.meeting_starts_at, endsAt: r.meeting_ends_at, notes: r.meeting_notes, personNotes: r.person_notes ?? '', held, how: ev?.how === 'online' || ev?.how === 'in_person' ? ev.how : null, place: ev?.place ?? null },
    sentBack: r.sent_back_at && r.sent_back_reason ? { at: r.sent_back_at, by: nameIn(roster, r.sent_back_by), reason: r.sent_back_reason, from: r.sent_back_from } : null,
    pdf: { ready: r.step === 'approved', name: r.pdf_name, drive: r.drive_status, driveError: r.drive_error, driveLink: r.drive_file_id ? `https://drive.google.com/file/d/${r.drive_file_id}/view` : null },
    log: log.map(l => ({ text: l.text, at: l.created_at, who: nameIn(roster, l.actor_id) })),
    updatedAt: r.updated_at,
  }
}

/** How many of the person's own questions have an answer. */
export function answeredCount(v: Pick<ReviewView, 'template' | 'answers'>, which: 'own' | 'manager'): { done: number; total: number } {
  const secs = v.template.sections.filter(s => (which === 'manager' ? s.key === 'manager' : s.key !== 'manager'))
  const keys = secs.flatMap(s => s.questions.map(q => q.key))
  return { done: keys.filter(k => (v.answers[k]?.body ?? '').trim()).length, total: keys.length }
}

export { loadCycle }

const todayIn = (now: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
