'use client'

/**
 * One annual review (design handoff, 3 November 2026, C3 to E5), for whoever
 * opens it: the person writes their self-review (step 1); the one they report
 * to reviews (2) and books the meeting; at the meeting step (3) both write
 * their notes, each in their own box, and the reviewer, with the final remarks
 * in theirs, sends the finished review to the person; the person reads and
 * agrees (4), which approves it, or sends it back with a reason (owner,
 * 4 December 2026: nobody approves by hand). Everyone else who may see it reads.
 *
 * The header and the four steps on top, "In this review" on the left (sticky,
 * follows the scroll, hidden below 960px), the sections in the middle, last
 * year's file beside the form at 1360px and wider (a drawer when narrower),
 * and the action bar at the end of the page (it does not float).
 */

import { PageHelp } from '@/components/manual/PageHelp'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { BTN, BTN_ICON } from '@/lib/ui/buttons'
import { CARD, FIELD_LABEL } from '@/lib/ui/type'
import { TEXTAREA, INPUT } from '@/lib/ui/fields'
import { Pill } from '@/components/ui/Pill'
import { StatusIcon } from '@/components/ui/StatusIcon'
import { PdfPreview, type PdfRequest } from '@/components/ui/PdfPreview'
import { PdfPages } from '@/components/ui/PdfPages'
import { MonthField } from '@/components/ui/DateField'
import { Modal, Toast, type ToastState } from '@/components/clocky/entries/ui'
import { EventDrawer, type DrawerApi } from '@/components/agenda/EventDrawer'
import type { StatusState } from '@/lib/ui/status-icons'
import type { Booking } from '@/lib/review/booking'
import type { ReviewView } from '@/lib/review/view'
import { STEP_LABEL, dueWords, goalsNotExplained, type GoalResult } from '@/lib/review/rules'
import { fmtDay, fmtInstantDay, fmtInstantShort, fmtShort, fmtTime, fmtWhen, hireLabel, initials } from '@/lib/review/format'
import { Count, GoalList, PastGoal, PriorityBlock, QuestionField, Section, useAutosave, type GoalApi } from './parts'
import { APR_COLORS } from '@/lib/review/colors'
import { RecordMeeting } from './RecordMeeting'
import { ExpectedSection, QuestionsSection, type ExtrasApi } from './ReviewExtras'

type Res = { ok: true; savedAt?: string; toast?: string; id?: number } | { ok: false; error: string }
type PartNo = 0 | 1
export interface ReviewApi extends GoalApi, ExtrasApi {
  saveAnswer(i: { reviewId: number; key: string; body: string; part?: PartNo }): Promise<Res>
  copyJobDescription(i: { reviewId: number }): Promise<Res>
  undoCopyJob(i: { reviewId: number }): Promise<Res>
  addGoal(i: { reviewId: number; past?: boolean; part?: PartNo }): Promise<Res>
  markGoal(i: { goalId: number; result?: GoalResult | null; comment?: string }): Promise<Res>
  submitSelf(i: { reviewId: number }): Promise<Res>
  sendBack(i: { reviewId: number; reason: string; part?: PartNo }): Promise<Res>
  finishReview(i: { reviewId: number; part?: PartNo }): Promise<Res>
  linkMeeting(i: { reviewId: number; eventId: string; part?: PartNo }): Promise<Res>
  recordMeeting(i: { reviewId: number; part?: PartNo; startsAt: string; minutes?: number; where?: string; both?: boolean }): Promise<Res>
  saveMeetingNotes(i: { reviewId: number; notes: string; part?: PartNo }): Promise<Res>
  sendToAgree(i: { reviewId: number; part?: PartNo }): Promise<Res>
  tellGoalsReady(i: { reviewId: number }): Promise<Res>
  sendForAdjustments(i: { reviewId: number; part?: PartNo; note?: string }): Promise<Res>
  returnAdjustments(i: { reviewId: number; note?: string }): Promise<Res>
  takeBackAdjustments(i: { reviewId: number; part?: PartNo }): Promise<Res>
  agreeReview(i: { reviewId: number; part?: PartNo }): Promise<Res>
  returnReview(i: { reviewId: number; reason: string; part?: PartNo }): Promise<Res>
  retryReviewDrive(i: { reviewId: number }): Promise<Res>
  markApprovedSeen(i: { reviewId: number }): Promise<Res>
  checkinGoalDone(i: { goalId: number; done: boolean }): Promise<Res>
  checkinAdjustGoal(i: { goalId: number; what?: string; how?: string; byMonth?: string | null }): Promise<Res>
  checkinAddGoal(i: { reviewId: number; part?: PartNo }): Promise<Res>
  saveCheckinNote(i: { reviewId: number; part?: PartNo; note: string }): Promise<Res>
  linkCheckin(i: { reviewId: number; eventId: string; part?: PartNo }): Promise<Res>
  recordCheckin(i: { reviewId: number; part?: PartNo; startsAt: string; where?: string }): Promise<Res>
  finishCheckin(i: { reviewId: number; part?: PartNo }): Promise<Res>
  savePriority(i: { cycleId: number; id?: number | null; teamId?: string | null; title?: string; body?: string }): Promise<Res>
  removePriority(i: { id: number }): Promise<Res>
  /** A team with no priorities this year (migration 179), or back to writing them. */
  skipTeamPriorities(i: { cycleId: number; teamId: string; skip: boolean }): Promise<Res>
}

const STEP_ORDER = ['self', 'review', 'meeting', 'approval'] as const
type PV = ReviewView['parts'][number]
const partAfter = (p: PV) => p.step === 'meeting' || p.step === 'approval' || p.step === 'approved'
const RANK: Record<PV['step'], number> = { waiting: 0, review: 1, meeting: 2, approval: 3, approved: 4 }

export function ReviewPage({ v, api, booking, drawerApi, today, zone = 'America/New_York', showApproved = false, checkinBooking = null, openCheckin = false }: { v: ReviewView; api: ReviewApi; booking: Booking | null; drawerApi: DrawerApi | null; today: string
  /** The viewer's own time zone: a meeting's day and time are said in it, as their Agenda says them (owner, 4 December 2026). */
  zone?: string
  /** Opened from Home's "Your review is approved": the window that says what comes next (owner, 10 November 2026). */
  showApproved?: boolean
  /** The Agenda drawer filled in for the 6-month check-in, when the viewer's part has none booked. */
  checkinBooking?: Booking | null
  /** Opened from Needs you's check-in row: scroll to the check-in. */
  openCheckin?: boolean }) {
  const router = useRouter()
  const [toast, setToast] = useState<ToastState | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [panel, setPanel] = useState(false)
  const [backOpen, setBackOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [sending, setSending] = useState(false)
  const [telling, setTelling] = useState(false)
  // "Send for adjustments" (owner, 10 December 2026): the reviewer's window, and the note sent with either way.
  const [adjusting, setAdjusting] = useState(false)
  const [adjustNote, setAdjustNote] = useState('')
  const [history, setHistory] = useState(true)
  const [returning, setReturning] = useState<PV | null>(null)
  const [booking2, setBooking2] = useState(false)
  // "Booked elsewhere" (owner, 6-7 December 2026): the review meeting or the check-in booked outside the portal, recorded without telling anyone.
  const [recording, setRecording] = useState<'meeting' | 'checkin' | null>(null)
  const [pdf, setPdf] = useState<PdfRequest | null>(null)
  const [editingGoal, setEditingGoal] = useState<number | null>(null)
  const [openSec, setOpenSec] = useState<Record<string, boolean>>({})
  // The meeting notes of one part can float over the page as a notepad, moved and resized at will (owner, 8 December 2026).
  const [floatNotes, setFloatNotes] = useState<number | null>(null)
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({})
  // What was saved while typing, by "part:key" (Devon Smith, 3 December 2026): the page's answers are
  // as it loaded them, so a section hidden and shown again, and the counters, read these first.
  const [typed, setTyped] = useState<Record<string, string>>({})
  // The same for what else is counted on the page (found in the test of 4 December 2026): how each of
  // the year's goals was marked, and the team priorities' titles, as they were last saved here.
  const [results, setResults] = useState<Record<number, GoalResult | null>>({})
  const [comments, setComments] = useState<Record<number, string>>({})
  // When the page opened: a meeting over by then closes the year's goals (the server checks again on saving).
  const [openedAt] = useState(() => Date.now())
  const [priTitles, setPriTitles] = useState<Record<number, string>>({})
  const [approvedOpen, setApprovedOpen] = useState(showApproved && v.role === 'person' && v.step === 'approved' && !v.approvedSeen)
  const [bookingCk, setBookingCk] = useState(false)
  useEffect(() => { if (openCheckin) setTimeout(() => document.getElementById('checkin')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150) }, [openCheckin])
  const say = (text: string, error = false) => { setToast({ text, error }); setTimeout(() => setToast(null), 5000) }
  const onSaved = (at: string) => setSavedAt(at || new Date().toISOString())
  const onError = (e: string) => say(e, true)
  const run = async (go: () => Promise<Res>, after?: (r: Res) => void) => {
    setBusy(true)
    try {
      const r = await go()
      if (r.ok) { if (r.toast) say(r.toast); after?.(r); router.refresh() } else say(r.error, true)
    } catch { say('That did not go through. Try again in a moment.', true) } finally { setBusy(false) }
  }

  const isPerson = v.role === 'person', isReviewer = v.role === 'reviewer'
  // Each reviewer works in their own part; the person sees every part (two reviewers, owner, 10 November 2026).
  const mp = v.parts.find(p => p.mine) ?? null
  const two = v.parts.length > 1
  const focus = mp ?? v.parts[0]
  const writesSelf = isPerson && v.step === 'self'
  const writesReview = isReviewer && mp?.step === 'review'
  // The person marks the year's goals from the self-review until the meeting, also after sending it (owner, 7 December 2026).
  const beforeMeeting = (p: { step: string; meeting: { endsAt: string | null } }) => p.step === 'review' || (p.step === 'meeting' && !(p.meeting.endsAt && Date.parse(p.meeting.endsAt) <= openedAt))
  const marksPast = isPerson && (v.step === 'self' || v.parts.some(beforeMeeting))
  const writesGoals = writesSelf || (isReviewer && (mp?.step === 'review' || (mp?.step === 'meeting' && !mp.adjusting)))
  // The person changes and removes their own goals at the meeting step, then tells their reviewer (owner, 8 December 2026).
  // The person changes their goals while the review is with them for adjustments (owner, 10 December 2026).
  const personMeets = isPerson && v.parts.some(p => p.adjusting)
  const goalChanges = v.goals.filter(g => g.personChangedAt || g.removed)
  const lastGoalChange = goalChanges.map(g => (g.removed?.at ?? '') > (g.personChangedAt ?? '') ? g.removed!.at : g.personChangedAt!).sort().pop() ?? null
  const tellAgain = !!lastGoalChange && (!v.goalsToldAt || lastGoalChange > v.goalsToldAt)
  const meetReviewers = v.parts.filter(p => p.adjusting).map(p => p.reviewer.name.split(' ')[0]).join(' and ')
  const first = v.person.name.split(' ')[0]
  const rFirst = focus.reviewer.name.split(' ')[0]
  const reviewerNames = v.parts.map(p => p.reviewer.name).join(' and ')
  const after = isReviewer ? !!mp && partAfter(mp) : v.step !== 'self' && v.parts.some(partAfter)
  const seesPart = (p: PV) => !isPerson || partAfter(p)
  const own = useMemo(() => v.template.sections.filter(s => s.key !== 'manager'), [v.template])
  const mgr = v.template.sections.find(s => s.key === 'manager')!
  const answerOf = (key: string, src: ReviewView['answers'] = v.answers, part: PartNo = 0) => typed[`${part}:${key}`] ?? src[key]?.body ?? ''
  const answered = (keys: string[], src: ReviewView['answers'] = v.answers, part: PartNo = 0) => keys.filter(k => answerOf(k, src, part).trim()).length
  const ownKeys = own.flatMap(s => s.questions.map(q => q.key))
  const mgrKeys = mgr.questions.map(q => q.key)
  const resultOf = (g: { id: number; result: GoalResult | null }) => (g.id in results ? results[g.id] : g.result)
  // A goal counts as marked once it has how it went and why (owner, 7 December 2026): both are needed to submit.
  const commentOf = (g: { id: number; resultComment: string }) => (g.id in comments ? comments[g.id] : g.resultComment)
  const notExplained = goalsNotExplained(v.pastGoals.map(g => ({ result: resultOf(g), comment: commentOf(g) }))).length
  const marked = v.pastGoals.length - notExplained
  const pastApi: ReviewApi = { ...api, markGoal: async i => {
    const r = await api.markGoal(i)
    if (r.ok && i.result !== undefined) setResults(s => ({ ...s, [i.goalId]: i.result ?? null }))
    if (r.ok && i.comment !== undefined) setComments(s => ({ ...s, [i.goalId]: i.comment ?? '' }))
    return r
  } }
  const priTitle = (p: { id: number; title: string }) => priTitles[p.id] ?? p.title
  const onPriTitle = (id: number, title: string) => setPriTitles(s => ({ ...s, [id]: title }))
  const opened = (k: string, dflt: boolean) => openSec[k] ?? dflt
  const toggle = (k: string, dflt: boolean) => setOpenSec(s => ({ ...s, [k]: !(s[k] ?? dflt) }))
  const youOr = (name: string, id: string | null) => (id && ((isPerson && id === v.person.id) || (isReviewer && id === mp?.reviewer.id)) ? 'You' : name)
  const ownerLabel = (p: PV) => `${p.reviewer.name}${p.area ? ` · ${p.area}` : ''}`
  const owners = two ? v.parts.map(p => ({ no: p.no, label: ownerLabel(p) })) : undefined

  // ── The sections, in the order the step shows them ──
  type Nav = { id: string; label: string; state: StatusState; count?: string }
  const nav: Nav[] = []
  const blocks: React.ReactNode[] = []
  const answerApi = (key: string, part: PartNo = 0) => async (b: string) => {
    const r = await api.saveAnswer({ reviewId: v.id, key, body: b, part })
    if (r.ok) setTyped(t => ({ ...t, [`${part}:${key}`]: b }))
    return r
  }

  const lastYear = v.year - 1
  const importCard = v.lastImport && (
    <section id="last" data-section="last" className={`${CARD} ${panel ? 'border-tn-teal' : ''} scroll-mt-[150px] px-[22px] py-[18px] flex flex-wrap items-center gap-4`} key="last">
      <span className="w-10 h-10 rounded-[10px] bg-subtle flex items-center justify-center text-muted flex-none">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5" /></svg>
      </span>
      <div className="flex-1 min-w-[220px] flex flex-col gap-0.5">
        <span className="font-(family-name:--font-display) font-extrabold text-[17px] text-tn-ink">{isPerson ? 'Your' : `${first}'s`} {lastYear} review</span>
        {isPerson && v.step === 'self' && v.pastGoals.every(g => !g.fromLastReview) && <span className="text-[14.5px] text-[#435066]">Your goals for {v.year} were read from it and are under &ldquo;Your {v.year} goals&rdquo;: mark how each one went. Open the file beside the form to check them.</span>}
        <span className="text-[13px] text-muted">{v.lastImport.file_name} · imported from Google Drive{v.lastImport.imported_at ? ` on ${fmtInstantShort(v.lastImport.imported_at)}` : ''}</span>
      </div>
      <button type="button" className={BTN.white} onClick={() => setPanel(p => !p)}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={panel ? 'M6 6l12 12M18 6 6 18' : 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5'} /></svg>{panel ? `Close the ${lastYear} review` : `Open the ${lastYear} review`}
      </button>
    </section>
  )

  const pastSection = (v.pastGoals.length > 0 || writesSelf) && (
    <Section key="past" id="past" title={isPerson ? `Your ${v.year} goals: how they went` : `${first}'s ${v.year} goals: how they went`}
      sub={marksPast && v.step !== 'self'
        ? `Mark how each of your ${v.year} goals went and say why in a sentence. You can still do it after sending your self-review, until the meeting; ${reviewerNames} ${two ? 'see' : 'sees'} it as you save.`
        : isPerson && v.step === 'self'
        ? (v.pastGoals.some(g => g.fromLastReview) ? `The goals you agreed for ${v.year} in your ${lastYear} review. Mark how each one went and say why in a sentence: both are needed before you submit.` : `The goals set for ${v.year}, from your ${lastYear} review. Mark how each one went and say why in a sentence: both are needed before you submit.`)
        : `How ${isPerson ? 'you' : first} marked the ${v.year} goals. Talk them through at the meeting.`}
      right={<span className="font-(family-name:--font-display) font-extrabold text-[12.5px] text-muted">{v.pastGoals.length ? `${marked} of ${v.pastGoals.length} marked` : 'None'}</span>}
      open={after ? opened('past', true) : undefined} onToggle={after ? () => toggle('past', true) : undefined}>
      <div className="flex flex-col">
        {v.pastGoals.map(g => <PastGoal key={g.id} g={g} year={v.year} editable={marksPast} api={pastApi} onSaved={onSaved} onError={onError} />)}
        {!v.pastGoals.length && <p className="m-0 mt-1 rounded-[12px] border-[1.5px] border-dashed border-[#d9dee6] p-[18px] text-center text-[13.5px] text-[#8593a4]">No {v.year} goals in the portal. Say how the year went in Self-Evaluation, Accomplishments.</p>}
      </div>
    </Section>
  )
  const pastNav: Nav = { id: 'past', label: `${v.year} goals`, state: !marksPast ? 'info' : !v.pastGoals.length ? 'todo' : marked === v.pastGoals.length ? 'done' : 'progress', count: v.pastGoals.length ? `${marked}/${v.pastGoals.length}` : '0' }
  const qNav = (key: string): Nav => {
    const s = own.find(x => x.key === key)!
    const keys = s.questions.map(q => q.key)
    const done = answered(keys)
    return { id: key, label: s.title, state: !writesSelf ? 'info' : done === keys.length ? 'done' : done ? 'progress' : 'todo', count: writesSelf ? `${done}/${keys.length}` : undefined }
  }

  const questionSection = (key: string) => {
    const s = own.find(x => x.key === key)!
    const keys = s.questions.map(q => q.key)
    const done = answered(keys)
    const dflt = writesSelf || (!after && !isPerson && key === 'job')
    const copyable = key === 'job' && writesSelf && v.canCopyJob
    const anyCopied = keys.some(k => v.answers[k]?.copied)
    const empty = done === 0
    return (
      <Section key={key} id={key} title={s.title} open={opened(key, dflt)} onToggle={() => toggle(key, dflt)}
        sub={!writesSelf && v.dates.selfSent ? `${youOr(v.person.name, v.person.id)} · sent ${fmtInstantShort(v.dates.selfSent)}` : undefined}
        right={<>
          {copyable && empty && <button type="button" className={BTN.smallWhite} disabled={busy} onClick={() => run(() => api.copyJobDescription({ reviewId: v.id }))}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 9h11v11H9zM5 15H4V4h11v1" /></svg>Copy from your {lastYear} review</button>}
          {copyable && anyCopied && <button type="button" className={BTN.link} onClick={() => run(() => api.undoCopyJob({ reviewId: v.id }))}>Undo</button>}
          {writesSelf && <Count done={done} total={keys.length} />}
        </>}>
        {opened(key, dflt) && (
          <div className="flex flex-col gap-4">
            {s.questions.map(q => (
              <QuestionField key={`${q.key}:${v.answers[q.key]?.copied ? 'c' : 'o'}`} label={q.label} hint={q.hint} initial={answerOf(q.key)}
                editable={writesSelf} copied={v.answers[q.key]?.copied} save={answerApi(q.key)} onSaved={onSaved} onError={onError} />
            ))}
          </div>
        )}
        {!opened(key, dflt) && <p className="m-0 text-[13px] text-muted">{keys.length} answers: {s.questions.map(q => q.label.toLowerCase()).join(', ')}.</p>}
      </Section>
    )
  }

  const prioritiesSection = (
    <PriorityBlock key="pri" id="pri" label={`Priorities for ${v.year + 1}`} items={v.priorities} showGoals owners={owners} open={opened('pri', true)} onToggle={() => toggle('pri', true)} />
  )

  const teamSections = isPerson ? v.teamBlocks.map(t => <TeamPriorities key={t.teamId} t={t} cycleId={v.cycle.id} year={v.year} editable={writesSelf} api={api} busy={busy} run={run} onSaved={onSaved} onError={onError} titleOf={priTitle} onTitle={onPriTitle} />) : []

  const goalsTitle = isPerson ? `Your goals for ${v.year + 1}` : `${first}'s goals for ${v.year + 1}`
  const proposed = v.goals.filter(g => !g.addedByReviewer).length
  const closedGoals = writesSelf && !v.goalsOpen
  const goalsSection = (
    <Section key="goals" id="goals" title={after ? `Agreed goals for ${v.year + 1}` : goalsTitle}
      sub={after ? `${proposed} goal${proposed === 1 ? '' : 's'} from ${first}${v.goals.length - proposed ? ` and ${v.goals.length - proposed} added by ${reviewerNames}` : ''}.${mp?.step === 'meeting' && isReviewer ? ' Change a goal here if the meeting changes it.' : ''}${personMeets ? ` Add, change or remove your goals as you agreed; ${meetReviewers} ${meetReviewers.includes(' and ') ? 'see' : 'sees'} every change. Then send it back at the bottom of the page.` : ''}`
        : writesReview ? `${first} proposed ${proposed}. Change or add what you need${two ? ' for your part' : ''}; every change is marked for ${first}.` : `One item each: what, how it is measured, by when (month and year), the term, and which of the priorities above it serves${two ? ', and which of your two reviewers it is for' : ''}.`}
      right={<span className="font-(family-name:--font-display) font-extrabold text-[12.5px] text-muted">{v.goals.length} {v.goals.length === 1 ? 'goal' : 'goals'}</span>}
      open={after ? opened('goals', true) : undefined} onToggle={after ? () => toggle('goals', true) : undefined}>
      {closedGoals && (
        <div className="flex items-start gap-2.5 rounded-[10px] bg-subtle px-3.5 py-[11px] text-[13px] leading-[1.55] text-tn-ink">
          <StatusIcon state="locked" />
          <span>Your goals for {v.year + 1} open when the Company Priorities and the VP of Operations&apos; priorities are ready{v.cycle.vp_due ? `, by ${fmtDay(v.cycle.vp_due)} at the latest` : ''}. Meanwhile, the look back at {v.year} above is yours to write.</span>
        </div>
      )}
      {(writesSelf || writesReview) && !closedGoals && (
        <div className="flex items-start gap-2.5 rounded-[10px] bg-[#e8effa] px-3.5 py-[11px] text-[13px] leading-[1.55] text-[#1e3a8a]">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-0.5 flex-none"><path d="M4 22V4M4 4h13l-2 4 2 4H4" /></svg>
          <div className="flex flex-col gap-1">
            <span>{writesSelf ? 'Your goals should be aligned with the priorities above and based on them as much as possible.' : `${first}'s goals should be aligned with the priorities above and based on them as much as possible. Where one is not, change it or add one that is.`}</span>
            {writesSelf && v.teamBlocks.length > 0 && <span>The people who report to you follow the same pattern: each of their goals is based on the Company Priorities and on {v.teamBlocks.length === 1 ? `${teamOf(v.teamBlocks[0].teamName)}'s` : 'their team\'s'}.</span>}
            {writesSelf && two && <span>You have two reviewers: for each goal, say which of them it is for. Each one talks through their own goals with you.</span>}
          </div>
        </div>
      )}
      <GoalList goals={v.goals} priorities={v.priorities} api={api} editable={(writesGoals || personMeets) && !closedGoals} mode={writesSelf ? 'person' : writesGoals ? 'reviewer' : personMeets ? 'personMeeting' : 'read'} who={v.person.name}
        onSaved={onSaved} onError={onError} onChanged={() => router.refresh()} editingId={editingGoal} setEditingId={setEditingGoal} owners={owners} myPart={mp?.no ?? null} />
      {(writesGoals || personMeets) && !closedGoals && <div><button type="button" disabled={busy} className={BTN.smallWhite} onClick={() => run(() => api.addGoal({ reviewId: v.id, part: mp?.no }), r => { if (r.ok && r.id && !writesSelf) setEditingGoal(r.id) })}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>Add a goal</button></div>}
    </Section>
  )
  const priNav: Nav = { id: 'pri', label: 'Priorities', state: 'info', count: String(v.priorities.length) }
  const teamNavs: Nav[] = writesSelf ? v.teamBlocks.map(t => ({ id: `team-${t.teamId}`, label: v.teamBlocks.length > 1 ? `Team priorities · ${t.teamName}` : 'Team priorities', state: t.skipped || t.priorities.some(p => priTitle(p).trim()) ? 'done' : 'todo', count: t.skipped ? '0' : String(t.priorities.length) })) : []

  // ── Each reviewer's feedback: one block per part ──
  const mgrTitle = (p: PV) => (two ? `Review by ${p.reviewer.name}` : "Manager's Feedback")
  const managerSection = (p: PV) => {
    const id = two ? `mgr-${p.no}` : 'mgr'
    const editing = writesReview && p.mine
    const done = answered(mgrKeys, p.answers, p.no)
    const dflt = editing || (isPerson && partAfter(p))
    if (!seesPart(p)) return (
      <section key={id} id={id} data-section={id} className="scroll-mt-[150px] rounded-[14px] border-[1.5px] border-dashed border-[#d9dee6] px-5 py-4 flex items-center gap-3.5">
        <span className="w-[34px] h-[34px] rounded-[9px] bg-[#f1f3f6] text-[#8593a4] flex items-center justify-center flex-none"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4" /></svg></span>
        <div className="flex flex-col gap-0.5"><h2 className="m-0 font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">{mgrTitle(p)}</h2><span className="text-[13px] text-[#8593a4]">{p.reviewer.name} writes this part after your self-review{two && p.area ? `, for ${p.area}` : ''}. You read it at the meeting step.</span></div>
      </section>
    )
    return (
      <Section key={id} id={id} title={mgrTitle(p)}
        sub={editing ? `Your part${two && p.area ? `, for ${p.area}` : ''}. ${first} reads it at the meeting step.` : [two && p.area ? p.area : '', p.dates.reviewSent ? `${youOr(p.reviewer.name, p.reviewer.id)} · sent ${fmtInstantShort(p.dates.reviewSent)}` : ''].filter(Boolean).join(' · ') || undefined}
        open={opened(id, dflt)} onToggle={() => toggle(id, dflt)}
        right={editing ? <Count done={done} total={mgrKeys.length} /> : undefined}>
        {opened(id, dflt) && (
          <div className="flex flex-col gap-4">
            {mgr.questions.map(q => <QuestionField key={q.key} label={q.label} hint={q.hint} initial={answerOf(q.key, p.answers, p.no)} editable={editing} save={answerApi(q.key, p.no)} onSaved={onSaved} onError={onError} />)}
          </div>
        )}
        {!opened(id, dflt) && <p className="m-0 text-[13px] text-muted">{mgrKeys.length} answers: {mgr.questions.map(q => q.label.toLowerCase()).join(', ')}.</p>}
      </Section>
    )
  }
  const mgrNav = (p: PV): Nav => {
    const done = answered(mgrKeys, p.answers, p.no)
    const editing = writesReview && p.mine
    return { id: two ? `mgr-${p.no}` : 'mgr', label: two ? `Review by ${p.reviewer.name.split(' ')[0]}` : "Manager's Feedback", state: !seesPart(p) ? 'locked' : editing ? (done === mgrKeys.length ? 'done' : 'progress') : 'info', count: editing ? `${done}/${mgrKeys.length}` : undefined }
  }
  // The reviewer's own part first.
  const mgrParts = mp ? [mp, ...v.parts.filter(p => p !== mp)] : v.parts

  // ── The meetings, the notes, read and agree, and the PDF (steps 3 and 4) ──
  // One meeting for both reviewers shows once.
  const meetParts = v.parts.filter(partAfter).filter((p, i, all) => !p.meeting.eventId || all.findIndex(x => x.meeting.eventId === p.meeting.eventId) === i)
  const meetingSection = (p: PV) => {
    const id = two ? `meet-${p.no}` : 'meet'
    const joint = two && !!p.meeting.eventId && v.parts.every(x => x.meeting.eventId === p.meeting.eventId)
    const who = joint ? reviewerNames : p.reviewer.name
    const mineHere = !!mp && (mp === p || (joint && mp.meeting.eventId === p.meeting.eventId))
    return (
      <Section key={id} id={id} title={<span className="inline-flex items-center gap-2.5">{two && !joint ? `The meeting with ${p.reviewer.name}` : 'The meeting'}{p.meeting.held ? <Pill tone="green" text="Held" /> : p.meeting.startsAt ? <Pill tone="blue" text="Booked" /> : null}</span>}>
        {p.meeting.startsAt ? (
          <div className="flex items-center gap-4 flex-wrap">
            <span className="flex-none w-14 rounded-[10px] bg-subtle text-center py-1.5 font-(family-name:--font-display) font-extrabold text-tn-ink leading-tight">
              <span className="block text-[10px] tracking-[.08em] uppercase text-[#c8323d]">{new Date(p.meeting.startsAt).toLocaleDateString('en-US', { weekday: 'short', timeZone: zone })}</span>
              <span className="block text-[20px]">{new Date(p.meeting.startsAt).toLocaleDateString('en-US', { day: 'numeric', timeZone: zone })}</span>
              <span className="block text-[10px] tracking-[.08em] uppercase text-muted">{new Date(p.meeting.startsAt).toLocaleDateString('en-US', { month: 'short', timeZone: zone })}</span>
            </span>
            <div className="flex-1 min-w-[200px] text-[13.5px] text-[#435066]">
              <span className="block font-(family-name:--font-display) font-extrabold text-[14.5px] text-tn-ink">{timeRange(p.meeting.startsAt, p.meeting.endsAt, zone)}{p.meeting.how === 'online' ? ', Google Meet' : p.meeting.how === 'in_person' && p.meeting.place ? `, ${p.meeting.place}` : ''}</span>
              {who} and {v.person.name}.{p.meeting.eventId ? ' On the Agenda and on the Google Calendars.' : ''}
            </div>
            {mineHere && mp!.step === 'meeting' && !p.meeting.held && <span className="flex gap-2 flex-wrap">
              {booking && drawerApi && <button type="button" className={BTN.smallWhite} onClick={() => setBooking2(true)}>Book another time</button>}
              <button type="button" className={BTN.smallWhite} onClick={() => setRecording('meeting')}>{booking && drawerApi ? 'Change it by hand' : 'Change the day or time'}</button>
            </span>}
          </div>
        ) : p.mine && p.step === 'meeting' ? (
          <div className="flex items-center gap-4 flex-wrap">
            <p className="m-0 flex-1 min-w-[220px] text-[13.5px] text-[#435066]">Meet with {first}{p.due ? ` before ${fmtDay(p.due)}` : ''} to agree the goals.{two ? ` Invite ${v.parts.find(x => x !== p)?.reviewer.name} too to make it one meeting for both reviews.` : ''} Book it in the Agenda, or, if you booked it elsewhere, record the day and time here for the portal (nobody is notified).</p>
            <span className="flex gap-2 flex-wrap">
              {booking && drawerApi && <button type="button" className={BTN.navy} onClick={() => setBooking2(true)}>Book in the Agenda</button>}
              <button type="button" className={booking && drawerApi ? BTN.white : BTN.navy} onClick={() => setRecording('meeting')}>Booked elsewhere</button>
            </span>
          </div>
        ) : <p className="m-0 text-[13.5px] text-muted">{p.reviewer.name} books it.</p>}
      </Section>
    )
  }
  // Both write, each in their own box, while the part is at the meeting step (owner, 4 December 2026).
  const notesSection = (p: PV) => <MeetingNotes key={`notes-${p.no}`} v={v} p={p} two={two} isPerson={isPerson} api={api} onSaved={onSaved} onError={onError}
    onTyped={n => setTyped(t => ({ ...t, [`notes:${p.no}`]: n }))}
    floating={floatNotes === p.no} onFloat={on => setFloatNotes(on ? p.no : null)}
    drafts={noteDrafts} onDraft={(k, n) => setNoteDrafts(d => ({ ...d, [`${k}:${p.no}`]: n }))} />

  const notesOf = (p: PV) => (typed[`notes:${p.no}`] ?? p.meeting.notes).trim()

  // The two blocks of 6 December 2026: what was expected and did not happen, and the questions for the meeting.
  const expEditable = writesSelf || (isReviewer && (mp?.step === 'review' || (mp?.step === 'meeting' && !mp.adjusting)))
  const expectedSection = <ExpectedSection key="expected" v={v} editable={expEditable} api={api} run={run} onSaved={onSaved} onError={onError}
    open={after ? opened('expected', true) : undefined} onToggle={after ? () => toggle('expected', true) : undefined} />
  const showExpected = expEditable || v.expected.length > 0
  const expectedNav: Nav = { id: 'expected', label: `Expected in ${v.year}, not done`, state: 'info', count: v.expected.length ? String(v.expected.length) : undefined }
  const hasQuestions = !!v.personQuestions.trim() || v.parts.some(p => (p.questions ?? '').trim())
  const showQuestions = v.step !== 'approved' || hasQuestions
  const questionsSection = <QuestionsSection key="questions" v={v} api={api} onSaved={onSaved} onError={onError}
    open={after ? opened('questions', true) : undefined} onToggle={after ? () => toggle('questions', true) : undefined} />
  const questionsNav: Nav = { id: 'questions', label: 'Questions for the meeting', state: 'info' }

  // ── Order ──
  const goalsNav: Nav = { id: 'goals', label: after ? `Agreed goals for ${v.year + 1}` : goalsTitle, state: after ? 'info' : v.goals.length ? (writesGoals ? 'progress' : 'done') : 'todo', count: String(v.goals.length) }
  if (!after) {
    if (importCard) { blocks.push(importCard); nav.push({ id: 'last', label: `${lastYear} review`, state: 'info' }) }
    if (pastSection) { blocks.push(pastSection); nav.push(pastNav) }
    blocks.push(...teamSections, questionSection('job'), questionSection('self'), ...(showExpected ? [expectedSection] : []), prioritiesSection, goalsSection, questionSection('feedback'), ...mgrParts.map(managerSection), ...(showQuestions ? [questionsSection] : []))
    nav.push(...teamNavs, qNav('job'), qNav('self'), ...(showExpected ? [expectedNav] : []), priNav, goalsNav, qNav('feedback'), ...mgrParts.map(mgrNav), ...(showQuestions ? [questionsNav] : []))
  } else {
    if (v.checkin) {
      const mine = v.checkin.parts.find(p => p.no === mp?.no) ?? (isPerson ? null : v.checkin.parts[0])
      const allDone = v.checkin.parts.every(p => p.finishedAt)
      nav.push({ id: 'checkin', label: '6-month check-in', state: allDone ? 'done' : (isPerson || (mine && !mine.finishedAt)) ? 'turn' : 'progress' })
      blocks.push(<CheckinSection key="checkin" v={v} api={api} isPerson={isPerson} myPart={mp?.no ?? null} busy={busy} run={run} onSaved={onSaved} onError={onError} zone={zone} onChanged={() => router.refresh()} canBook={!!checkinBooking && !!drawerApi} onBook={() => setBookingCk(true)} onRecord={() => setRecording('checkin')} editingId={editingGoal} setEditingId={setEditingGoal} owners={owners} />)
    }
    if (v.step === 'approved') {
      nav.push({ id: 'pdf', label: 'The PDF', state: 'done' })
      blocks.push(<PdfBox key="pdf" v={v} busy={busy} onOpen={() => setPdf({ url: `/human-resources/reviews/${v.id}/pdf`, title: `${v.year} review, ${v.person.name}`, fallbackName: v.pdf.name ?? 'review.pdf', sheets: true })} onRetry={() => run(() => api.retryReviewDrive({ reviewId: v.id }))} />)
    }
    // From the meeting on (owner, 8 December 2026): the meeting first, then the notes, then everything else,
    // each with Show and Hide, and the bar at the end of the page.
    const shownParts = isReviewer && mp ? [mp] : v.parts.filter(partAfter)
    for (const p of shownParts.filter(partAfter)) {
      if (p === mp || meetParts.includes(p)) {
        blocks.push(meetingSection(p))
        nav.push({ id: two ? `meet-${p.no}` : 'meet', label: two ? `Meeting · ${p.reviewer.name.split(' ')[0]}` : 'The meeting', state: p.meeting.held ? 'done' : p.meeting.startsAt ? 'progress' : p.mine ? 'turn' : 'todo' })
      }
    }
    for (const p of shownParts.filter(partAfter)) {
      blocks.push(notesSection(p))
      nav.push({ id: two ? `notes-${p.no}` : 'notes', label: two ? `Notes · ${p.reviewer.name.split(' ')[0]}` : 'Meeting notes', state: p.step !== 'meeting' ? 'info' : p.mine ? (notesOf(p) ? 'done' : 'todo') : isPerson ? 'progress' : 'info' })
    }
    blocks.push(questionSection('job'), questionSection('self'), questionSection('feedback'), ...mgrParts.map(managerSection), ...(showExpected ? [expectedSection] : []))
    nav.push(qNav('job'), qNav('self'), qNav('feedback'), ...mgrParts.map(mgrNav), ...(showExpected ? [expectedNav] : []))
    if (pastSection) { blocks.push(pastSection); nav.push(pastNav) }
    blocks.push(goalsSection)
    nav.push(goalsNav)
    if (showQuestions) { blocks.push(questionsSection); nav.push(questionsNav) }
  }

  // ── Step strip: a step is done when every part is past it ──
  const low = Math.min(...v.parts.map(p => RANK[p.step]))
  const high = Math.max(...v.parts.map(p => RANK[p.step]))
  const stepState = (s: (typeof STEP_ORDER)[number]) => {
    if (s === 'self') return v.step === 'self' || v.step === 'waiting' ? 'now' : 'done'
    if (v.step === 'self' || v.step === 'waiting') return 'next'
    const r = s === 'review' ? 1 : s === 'meeting' ? 2 : 3
    return low > r ? 'done' : high >= r ? 'now' : 'next'
  }
  const fp = focus
  const stepLine = (s: (typeof STEP_ORDER)[number]) => {
    const st = stepState(s)
    if (s === 'self') return st === 'done' ? `Sent ${fmtInstantShort(v.dates.selfSent)}` : `Due ${fmtDay(v.cycle.self_due)}${st === 'now' && v.due ? ` · ${dueWords(v.due, today)}` : ''}`
    if (s === 'review') return st === 'done' ? `Sent ${fmtInstantShort(fp.dates.reviewSent)}` : st === 'now' ? `Due ${fmtDay(v.cycle.review_due)}${fp.due && fp.step === 'review' ? ` · ${dueWords(fp.due, today)}` : ''}` : `By ${fmtShort(v.cycle.review_due)}`
    const meetDue = fp.lane === 1 ? v.cycle.leaders_meeting_due ?? v.cycle.meeting_due : v.cycle.meeting_due
    const apprDue = fp.lane === 1 ? v.cycle.leaders_approval_due ?? v.cycle.approval_due : v.cycle.approval_due
    // The meeting step ends when the reviewer sends the finished review; a review from before 4 December 2026 has no such date.
    if (s === 'meeting') return st === 'done' ? (fp.dates.finalSent ? `Sent ${fmtInstantShort(fp.dates.finalSent)}` : `Agreed ${fmtInstantShort(fp.dates.agreed)}`) : st === 'now' ? (fp.step === 'approval' ? `Sent ${fmtInstantShort(fp.dates.finalSent)}` : fp.meeting.held ? 'Held. Final remarks, then send.' : fp.meeting.startsAt ? `Booked ${fmtInstantShort(fp.meeting.startsAt, zone)}` : `Book by ${fmtDay(meetDue)}`) : `By ${fmtShort(meetDue)}`
    return st === 'done' ? `Approved ${fmtInstantShort(v.parts.map(p => p.dates.approved).filter((x): x is string => !!x).sort().pop() ?? v.dates.approved)}` : st === 'now' ? `Due ${fmtDay(apprDue)}${fp.due && fp.step === 'approval' ? ` · ${dueWords(fp.due, today)}` : ''}` : `By ${fmtShort(apprDue)}`
  }
  const names = isReviewer && mp ? mp.reviewer.name : reviewerNames
  // Read and agree is the person's step.
  const stepWho = (s: (typeof STEP_ORDER)[number]) => s === 'self' || s === 'approval' ? v.person.name : s === 'meeting' ? `${isReviewer && mp ? rFirst : v.parts.map(p => p.reviewer.name.split(' ')[0]).join(', ')} and ${first}` : names

  // ── Follow the scroll in "In this review" ──
  const [here, setHere] = useState<string | null>(null)
  const main = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const els = main.current?.querySelectorAll<HTMLElement>('[data-section]')
    if (!els?.length || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(es => {
      const vis = es.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (vis[0]) setHere((vis[0].target as HTMLElement).dataset.section ?? null)
    }, { rootMargin: '-140px 0px -55% 0px' })
    els.forEach(e => io.observe(e))
    return () => io.disconnect()
  })
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  // What the submit window warns about (design handoff, C6): empty questions, and last year's goals not marked yet.
  // Counted from what is on the page now, not from how it loaded.
  const emptyQuestions = own.flatMap(s => s.questions).filter(q => !answerOf(q.key).trim()).map(q => q.label)
  const unmarked = notExplained
  const noTeamPriorities = v.teamBlocks.filter(t => !t.priorities.some(p => priTitle(p).trim())).map(t => t.teamName)
  const warning = [
    emptyQuestions.length && `${emptyQuestions.length} ${emptyQuestions.length === 1 ? 'question is' : 'questions are'} empty: ${emptyQuestions.join(', ')}.`,
    !v.goals.length && v.goalsOpen && `You have no goals for ${v.year + 1} yet.`,
  ].filter(Boolean).join(' ')

  // ── The bar at the bottom ──
  const ownDone = answered(ownKeys)
  // The parts their reviewer sent to the person to read and agree (owner, 4 December 2026).
  const toAgree = isPerson ? v.parts.filter(p => p.step === 'approval') : []
  let bar: { text: string; sub: string; actions: React.ReactNode } | null = null
  if (writesSelf) bar = {
    text: `${ownDone} of ${ownKeys.length} questions answered · ${v.goals.length} ${v.goals.length === 1 ? 'goal' : 'goals'}`,
    sub: noTeamPriorities.length ? `Write ${noTeamPriorities.length === 1 ? `the ${noTeamPriorities[0]}'s` : 'your teams\''} priorities first: your team builds its goals on them.` : `Saved as you type. Submit sends it to ${reviewerNames} and locks your part.`,
    actions: <button type="button" disabled={busy} className={`${BTN.navy} disabled:opacity-50`} onClick={() => setSubmitting(true)}><Send />Submit to {reviewerNames}</button>,
  }
  else if (writesReview && mp) {
    const added = v.goals.filter(g => g.addedByReviewer).length, changed = v.goals.filter(g => !g.addedByReviewer && g.changedByName).length
    const mgrDone = answered(mgrKeys, mp.answers, mp.no)
    bar = {
      text: `${two ? 'Your review' : "Manager's Feedback"}: ${mgrDone} of ${mgrKeys.length} answered${added || changed ? ` · ${[added && `${added} goal${added === 1 ? '' : 's'} added`, changed && `${changed} changed`].filter(Boolean).join(', ')}` : ''}`,
      sub: `Saved as you type. Save the review when it is finished: ${first} is told and can read it, and you book the meeting next.`,
      actions: <>
        <button type="button" disabled={busy} className={BTN.white} onClick={() => setBackOpen(true)}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3" /></svg>Send back to {first}</button>
        <button type="button" disabled={busy} className={`${BTN.navy} disabled:opacity-50`} onClick={() => run(() => api.finishReview({ reviewId: v.id, part: mp.no }))}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.navy} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>Save the review</button>
      </>,
    }
  } else if (isReviewer && mp?.step === 'meeting' && mp.adjusting) bar = {
    text: `With ${first} for adjustments`,
    sub: `${first} can change the ${v.year + 1} goals, the meeting notes and the questions. You are told when it comes back; until then you only read.`,
    actions: <button type="button" disabled={busy} className={BTN.white} onClick={() => run(() => api.takeBackAdjustments({ reviewId: v.id, part: mp.no }))}><Back />Take it back</button>,
  }
  else if (isReviewer && mp?.step === 'meeting') bar = {
    text: mp.meeting.held ? `Add your final remarks, then send it to ${first}` : mp.meeting.startsAt ? `Meeting booked for ${fmtWhen(mp.meeting.startsAt, zone)}` : 'Book the meeting',
    sub: `You and ${first} each write your own meeting notes. After the meeting, add your final remarks to yours, change what the meeting changed, and send the review to ${first} to read and agree.`,
    actions: <>
      <button type="button" disabled={busy} className={BTN.white} onClick={() => setBackOpen(true)}>Send back to the review</button>
      <button type="button" disabled={busy} className={BTN.white} onClick={() => { setAdjustNote(''); setAdjusting(true) }}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>Send for adjustments</button>
      <button type="button" disabled={busy || !mp.meeting.startsAt} title={mp.meeting.startsAt ? undefined : 'Book the meeting first'} className={`${BTN.navy} disabled:opacity-50`} onClick={() => setSending(true)}><Send />Send to {first} to read and agree</button>
    </>,
  }
  else if (isReviewer && mp?.step === 'approval') bar = {
    text: `With ${first} to read and agree`,
    sub: `${mp.dates.finalSent ? `You sent it on ${fmtInstantDay(mp.dates.finalSent)}. ` : ''}Nothing can be changed now. When ${first} agrees, ${two ? 'your part is approved' : 'the review is approved: the PDF is made and saved to Google Drive, and HR is told'}. To change something first, take it back.`,
    actions: <button type="button" disabled={busy} className={BTN.white} onClick={() => setBackOpen(true)}><Back />Take it back</button>,
  }
  else if (toAgree.length) bar = {
    text: 'Read and agree',
    sub: `${toAgree.map(p => p.reviewer.name).join(' and ')} sent you the finished review: the feedback, the goals and the meeting notes do not change any more. Agreeing approves ${two && v.parts.some(p => p.step !== 'approved' && !toAgree.includes(p)) ? 'this part of your review' : 'your review'}. If something is not right, send it back with a reason.`,
    actions: <>
      {toAgree.map(p => <button key={p.no} type="button" disabled={busy} className={BTN.white} onClick={() => setReturning(p)}><Back />Send back to {p.reviewer.name.split(' ')[0]}</button>)}
      <button type="button" disabled={busy} className={`${BTN.navy} disabled:opacity-50`} onClick={() => run(() => api.agreeReview({ reviewId: v.id }))}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.navy} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>I have read and agree</button>
    </>,
  }

  else if (personMeets) {
    const n = goalChanges.length
    const note = v.parts.find(p => p.adjusting && p.adjustNote)?.adjustNote
    bar = {
      text: `${meetReviewers} sent it to you for adjustments`,
      sub: `${note ? `"${note}" ` : ''}Change your ${v.year + 1} goals, your meeting notes and your questions${n ? ` (${n} ${n === 1 ? 'change' : 'changes'} so far)` : ''}, then send it back to ${meetReviewers}. Saved as you go.`,
      actions: <button type="button" disabled={busy} className={BTN.navy} onClick={() => { setAdjustNote(''); setTelling(true) }}><Send />Send back to {meetReviewers}</button>,
    }
  }


  const savedLabel = savedAt ? `Saved · ${fmtTime(savedAt)}` : null
  const stepPill = toAgree.length ? STEP_LABEL.approval : v.step === 'approved' ? STEP_LABEL.approved : v.step === 'self' ? STEP_LABEL.self : isReviewer && mp ? STEP_LABEL[mp.step === 'waiting' ? 'self' : mp.step] : STEP_LABEL[v.step]
  // What came back, with its reason: the self-review to the person; the finished review to the meeting step
  // (the person sent it back, or the reviewer took it back), for both of them while it is there.
  const backNotes: NonNullable<PV['sentBack']>[] = []
  if (v.step !== 'approved') {
    if (isPerson && v.step === 'self') {
      const s = v.parts.map(p => p.sentBack).filter((x): x is NonNullable<PV['sentBack']> => !!x && x.from !== 'approval' && x.from !== 'meeting').sort((a, b) => b.at.localeCompare(a.at))[0]
      if (s) backNotes.push(s)
    }
    if (isPerson) for (const p of v.parts) if (p.step === 'meeting' && p.sentBack?.from === 'approval') backNotes.push(p.sentBack)
    if (isReviewer && mp?.sentBack?.from && mp.step !== mp.sentBack.from) backNotes.push(mp.sentBack)
  }

  return (
    <div className="flex flex-col gap-4 pb-8">
      {/* Header */}
      <div className={`${CARD} overflow-hidden`}>
        <div className="bg-tn-primary px-6 md:px-7 pt-6 pb-5 flex flex-col gap-4">
          <div className="flex items-start gap-4 flex-wrap">
            <span className="w-14 h-14 rounded-full bg-[#F2C40A] text-tn-primary flex items-center justify-center font-(family-name:--font-display) font-black text-[18px] flex-none">{initials(v.person.name)}</span>
            <div className="flex-1 min-w-[220px] flex flex-col gap-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="m-0 font-(family-name:--font-display) font-black text-[28px] leading-tight text-[#ffffff]">{v.person.name}<PageHelp /></h1>
                <span className="rounded-full bg-[#ffffff] text-tn-primary px-2 py-[2px] font-(family-name:--font-display) font-extrabold text-[10px] tracking-[.08em] uppercase">{stepPill}</span>
              </div>
              <span className="text-[14px] text-[rgba(255,255,255,.78)]">{isPerson ? 'Your' : ''} {v.year} review · {[v.person.title, v.person.teamName].filter(Boolean).join(', ')}</span>
            </div>
            {savedLabel && <span className="text-[12.5px] text-[rgba(255,255,255,.72)] flex items-center gap-1.5"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#5fd39b" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>{savedLabel}</span>}
          </div>
          <div className="rounded-[12px] border border-[rgba(255,255,255,.14)] bg-[rgba(255,255,255,.05)] px-4 py-3 grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))] items-center">
            {[['Position', v.person.title ?? 'Not set'], ['Team', v.person.teamName ?? 'No team'], [two ? 'Reviewers' : v.person.teamLeaderName ? 'Team Leader' : 'Reviewer', two ? v.parts.map(ownerLabel).join(', ') : v.person.teamLeaderName ?? v.reviewer.name], ['Date of hire', hireLabel(v.person.hireDate, today)]].map(([k, val]) => (
              <div key={k} className="flex flex-col gap-0.5 min-w-0"><span className="font-(family-name:--font-display) font-extrabold text-[10.5px] tracking-[.08em] uppercase text-[#94C4C5]">{k}</span><span className="text-[14px] font-bold text-[#ffffff] truncate" title={val}>{val}</span></div>
            ))}
            <span className="text-[12px] text-[rgba(255,255,255,.66)] flex items-center gap-1.5"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4" /></svg>From the Directory</span>
          </div>
        </div>
        <ol className="m-0 list-none px-6 md:px-7 py-4 grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))] overflow-x-auto">
          {STEP_ORDER.map((s, i) => {
            const st = stepState(s)
            return (
              <li key={s} className="flex flex-col gap-1 min-w-[140px]">
                <div className="flex items-center gap-2">
                  <span className={`w-[26px] h-[26px] rounded-full flex-none flex items-center justify-center border-[1.5px] font-(family-name:--font-display) font-black text-[12px] ${st === 'done' ? 'bg-[#1E9E6A] border-[#1E9E6A]' : st === 'now' ? 'bg-tn-ink border-tn-ink text-[#F2C40A] shadow-[0_0_0_4px_rgba(242,196,10,.28)]' : 'bg-[#ffffff] border-[#cbd2da] text-[#8593a4]'}`}>
                    {st === 'done' ? <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg> : i + 1}
                  </span>
                  {i < STEP_ORDER.length - 1 ? <span className={`flex-1 h-0.5 rounded-[2px] ${st === 'done' ? 'bg-[#1E9E6A]' : 'bg-[#e4e7ec]'}`} /> : <span className="flex-1" />}
                </div>
                <span className={`mt-[3px] font-(family-name:--font-display) font-extrabold text-[13.5px] ${st === 'next' ? 'text-[#8593a4]' : 'text-tn-ink'}`}>{STEP_LABEL[s]}</span>
                <span className="text-[12.5px] text-[#5b6b82]">{stepWho(s)}</span>
                <span className={`text-[12px] font-bold ${st === 'now' ? 'text-tn-ink' : st === 'done' ? 'text-[#0d7a4f]' : 'text-[#8593a4]'}`}>{stepLine(s)}</span>
              </li>
            )
          })}
        </ol>
      </div>

      {isReviewer && mp?.step === 'meeting' && goalChanges.length > 0 && (
        <div className="rounded-[12px] border border-[#b9d7d8] bg-[#eaf4f4] px-4 py-3 flex flex-col gap-2 text-[13.5px] text-tn-ink">
          <div className="flex items-start gap-3 flex-wrap">
            <strong className="flex-1 min-w-[220px] font-(family-name:--font-display) text-[14.5px]">
              {(() => { const ch = goalChanges.filter(g => !g.removed).length, rm = goalChanges.filter(g => g.removed).length
                return `${first} ${[ch && `changed ${ch} ${ch === 1 ? 'goal' : 'goals'}`, rm && `removed ${rm}`].filter(Boolean).join(' and ')} after the meeting${v.goalsToldAt ? `, and told you on ${fmtWhen(v.goalsToldAt, zone)}` : ''}${tellAgain && v.goalsToldAt ? '. More changes since' : ''}.` })()}
            </strong>
            <button type="button" className={BTN.link} onClick={() => setHistory(h => !h)}>{history ? 'Hide the history' : 'Show the history'}</button>
          </div>
          {history && (
            <ol className="m-0 p-0 list-none flex flex-col">
              {[...goalChanges.flatMap(g => [
                ...(g.personChangedAt ? [{ at: g.personChangedAt, text: `${first} changed goal ${g.n}, \u201c${g.what || 'Untitled goal'}\u201d.` }] : []),
                ...(g.removed ? [{ at: g.removed.at, text: `${first} removed goal ${g.n}, \u201c${g.what || 'Untitled goal'}\u201d.` }] : []),
              ]), ...(v.goalsToldAt ? [{ at: v.goalsToldAt, text: `${first} told you the goals are ready.` }] : [])]
                .sort((a, b) => a.at.localeCompare(b.at)).map((h, i) => (
                  <li key={i} className="grid grid-cols-[150px_minmax(0,1fr)] max-[560px]:grid-cols-[minmax(0,1fr)] gap-x-3 py-1.5 border-t border-dashed border-[#b9d7d8] first:border-t-0">
                    <time className="text-[12.5px] font-bold text-tn-teal tabular-nums">{fmtWhen(h.at, zone)}</time><span>{h.text}</span>
                  </li>
                ))}
            </ol>
          )}
        </div>
      )}

      {backNotes.map(s => (
        <div key={s.at} className="rounded-[12px] border border-[var(--bdg-orange-fg)] bg-[var(--bdg-orange-bg)] px-4 py-3 text-[13.5px] text-tn-ink">
          <strong className="font-(family-name:--font-display)">{s.by} sent it back{s.from === 'approval' ? ' to the meeting step' : ''} on {fmtInstantDay(s.at)}:</strong> {s.reason}
        </div>
      ))}

      <div className="flex gap-4 items-start">
        {/* In this review */}
        <nav aria-label="In this review" className={`${CARD} hidden min-[960px]:flex flex-col gap-0.5 w-[200px] flex-none sticky top-[calc(var(--chrome-top,64px)+16px)] px-2 py-3 max-h-[calc(100vh-140px)] overflow-y-auto [scrollbar-width:none]`}>
          <span className={`${FIELD_LABEL} px-2.5 pb-2`}>In this review</span>
          {nav.map(n => (
            <button key={n.id} type="button" onClick={() => jump(n.id)}
              className={`flex items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left cursor-pointer border-0 ${here === n.id ? 'bg-[#eaf4f4]' : 'bg-transparent hover:bg-subtle'}`}>
              <StatusIcon state={n.state} title />
              <span className={`flex-1 min-w-0 text-[13px] font-bold leading-[1.3] ${here === n.id ? 'text-tn-teal' : 'text-tn-ink'}`}>{n.label}</span>
              {n.count && <span className="text-[11.5px] text-muted tabular-nums">{n.count}</span>}
            </button>
          ))}
        </nav>

        <div ref={main} className="flex-1 min-w-0 flex flex-col gap-4">
          {blocks}
          {/* The bar closes the form column, at the end of the page: it does not float over the page while scrolling (owner, 8 December 2026). */}
          {bar && (
            <div className={`${CARD} px-5 py-3.5 flex flex-wrap items-center gap-3`}>
              <div className="flex-1 min-w-[220px] flex flex-col gap-0.5">
                <span className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink">{bar.text}</span>
                <span className="text-[12.5px] text-muted">{bar.sub}</span>
              </div>
              <div className="flex flex-wrap gap-2.5">{bar.actions}</div>
            </div>
          )}
        </div>

        {/* Last year's file beside the form, wide screens */}
        {panel && v.lastImport && (
          <aside className="bg-white border border-tn-ink rounded-[16px] hidden min-[1360px]:flex flex-col w-[460px] flex-none sticky top-[calc(var(--chrome-top,64px)+16px)] h-[calc(100vh-140px)] overflow-hidden">
            <LastFile v={v} onClose={() => setPanel(false)} />
          </aside>
        )}
      </div>

      {/* Narrower: a drawer from the right */}
      {panel && v.lastImport && (
        <div className="min-[1360px]:hidden fixed inset-0 z-[60] flex justify-end bg-[rgba(1,35,88,.35)]" onClick={() => setPanel(false)}>
          <aside className="bg-white w-full max-w-[520px] h-full flex flex-col shadow-[-18px_0_40px_rgba(1,35,88,.18)]" onClick={e => e.stopPropagation()}>
            <LastFile v={v} onClose={() => setPanel(false)} />
          </aside>
        </div>
      )}


      {submitting && (
        <Modal label={`Submit your self-review to ${reviewerNames}?`} width={476} gap={12} alert onClose={() => setSubmitting(false)}><div className="contents" style={APR_COLORS}>
          <h2 className="m-0 font-(family-name:--font-display) font-extrabold text-[18px] text-tn-ink">Submit your self-review to {reviewerNames}?</h2>
          <p className="m-0 text-[13.5px] leading-[1.6] text-[#8593a4]">Your part locks once it is sent. If something needs changing, {two ? 'either of them' : rFirst} can send it back to you with a reason.</p>
          {unmarked > 0 && (
            <div role="alert" className="flex gap-2.5 rounded-[10px] bg-[#fdf0ef] border border-[#f3c9c4] px-3 py-2.5 text-[13px] leading-[1.5] text-[#a2382c]">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="flex-none mt-px" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></svg>
              <p className="m-0">{unmarked} of your {v.year} goals {unmarked === 1 ? 'still needs' : 'still need'} how it went and why. Mark each one and say why in a sentence, then submit.</p>
            </div>
          )}
          {warning && (
            <div className="flex gap-2.5 rounded-[10px] bg-[#fdf8e7] border border-[#f0e2a8] px-3 py-2.5 text-[13px] leading-[1.5] text-[#8a6d1a]">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="flex-none mt-px" aria-hidden="true"><path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
              <p className="m-0">{warning}</p>
            </div>
          )}
          <div className="flex justify-end gap-2.5 pt-1">
            <button type="button" className={BTN.white} onClick={() => setSubmitting(false)}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>Keep writing</button>
            {unmarked > 0
              ? <button type="button" className={BTN.navy} onClick={() => { setSubmitting(false); jump('past') }}>Go to the {v.year} goals</button>
              : <button type="button" disabled={busy} className={`${BTN.navy} disabled:opacity-50`} onClick={() => { setSubmitting(false); void run(() => api.submitSelf({ reviewId: v.id })) }}><Send />Submit</button>}
          </div>
        </div></Modal>
      )}

      {telling && (
        <Modal label={`Send it back to ${meetReviewers}?`} width={500} gap={12} onClose={() => setTelling(false)}><div className="contents" style={APR_COLORS}>
          <h2 className="m-0 font-(family-name:--font-display) font-extrabold text-[18px] text-tn-ink">Send it back to {meetReviewers}?</h2>
          <p className="m-0 text-[13.5px] leading-[1.6] text-[#435066]">{meetReviewers} {meetReviewers.includes(' and ') ? 'get' : 'gets'} an email and a note in the bell{goalChanges.length ? ', and sees what changed:' : '.'}</p>
          {goalChanges.length > 0 && <ul className="m-0 pl-5 text-[13.5px] leading-[1.6] text-tn-ink">
            {goalChanges.map(g => <li key={g.id}>Goal {g.n} {g.removed ? 'removed' : 'changed'}: {g.what || 'Untitled goal'}</li>)}
          </ul>}
          <label className="flex flex-col gap-1.5"><span className="font-(family-name:--font-display) font-extrabold text-[10.5px] tracking-[.08em] uppercase text-muted">A note (optional)</span>
            <textarea value={adjustNote} onChange={e => setAdjustNote(e.target.value)} maxLength={2000} rows={3} className="rounded-[10px] border border-[#e4e7ec] px-3 py-2 text-[13.5px] text-tn-ink outline-none focus:border-tn-teal" /></label>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={BTN.white} onClick={() => setTelling(false)}>Keep changing</button>
            <button type="button" disabled={busy} className={`${BTN.navy} disabled:opacity-50`} onClick={() => { setTelling(false); void run(() => api.returnAdjustments({ reviewId: v.id, note: adjustNote })) }}><Send />Send back to {meetReviewers}</button>
          </div>
        </div></Modal>
      )}
      {adjusting && mp && (
        <Modal label={`Send it to ${first} for adjustments?`} width={500} gap={12} onClose={() => setAdjusting(false)}><div className="contents" style={APR_COLORS}>
          <h2 className="m-0 font-(family-name:--font-display) font-extrabold text-[18px] text-tn-ink">Send it to {first} for adjustments?</h2>
          <p className="m-0 text-[13.5px] leading-[1.6] text-[#435066]">{first} can change the {v.year + 1} goals, the meeting notes and the questions; the rest stays as it is. You only read until {first} sends it back, and you can send it again as often as needed. {first} gets an email and a note in the bell.</p>
          <label className="flex flex-col gap-1.5"><span className="font-(family-name:--font-display) font-extrabold text-[10.5px] tracking-[.08em] uppercase text-muted">A note for {first} (optional)</span>
            <textarea value={adjustNote} onChange={e => setAdjustNote(e.target.value)} maxLength={2000} rows={3} placeholder="What to adjust" className="rounded-[10px] border border-[#e4e7ec] px-3 py-2 text-[13.5px] text-tn-ink outline-none focus:border-tn-teal" /></label>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={BTN.white} onClick={() => setAdjusting(false)}>Cancel</button>
            <button type="button" disabled={busy} className={`${BTN.navy} disabled:opacity-50`} onClick={() => { setAdjusting(false); void run(() => api.sendForAdjustments({ reviewId: v.id, part: mp.no, note: adjustNote })) }}><Send />Send for adjustments</button>
          </div>
        </div></Modal>
      )}

      {sending && mp && (
        <Modal label={`Send the review to ${first} to read and agree?`} width={500} gap={12} alert onClose={() => setSending(false)}><div className="contents" style={APR_COLORS}>
          <h2 className="m-0 font-(family-name:--font-display) font-extrabold text-[18px] text-tn-ink">Send the review to {first} to read and agree?</h2>
          <p className="m-0 text-[13.5px] leading-[1.6] text-[#8593a4]">{first} reads your feedback, the goals and the meeting notes, then agrees or sends it back to you with a reason. Nothing can be changed after this, by you or by {first}, unless it is sent back. When {first} agrees, {two ? 'your part is approved' : 'the review is approved'}.</p>
          {!notesOf(mp) && (
            <div className="flex gap-2.5 rounded-[10px] bg-[#fdf8e7] border border-[#f0e2a8] px-3 py-2.5 text-[13px] leading-[1.5] text-[#8a6d1a]">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="flex-none mt-px" aria-hidden="true"><path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
              <p className="m-0">Your meeting notes are empty. Your final remarks go there.</p>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={BTN.white} onClick={() => setSending(false)}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>Keep editing</button>
            <button type="button" disabled={busy} className={`${BTN.navy} disabled:opacity-50`} onClick={() => { setSending(false); void run(() => api.sendToAgree({ reviewId: v.id, part: mp.no })) }}><Send />Send to {first}</button>
          </div>
        </div></Modal>
      )}

      {backOpen && mp && (mp.step === 'approval'
        ? <SendBackDialog title="Take it back?" body={`The review comes back to your meeting step, so you can change it. ${first} is told, with your reason. Send it again when it is ready.`}
            reasonLabel={`Reason (${first} sees it)`} button="Take it back" onClose={() => setBackOpen(false)} onSend={async reason => { setBackOpen(false); await run(() => api.sendBack({ reviewId: v.id, reason, part: mp.no })) }} />
        : <SendBackDialog title={`Send back to ${mp.step === 'review' ? v.person.name : 'the review step'}?`}
            body={mp.step === 'review' ? `${first}'s self-review opens again for ${first}, with your reason at the top. Your changes to the goals and your feedback stay.` : 'The review goes back one step, with your reason.'}
            reasonLabel={mp.step === 'review' ? `Reason (${first} sees it)` : 'Reason'} button="Send back" onClose={() => setBackOpen(false)} onSend={async reason => { setBackOpen(false); await run(() => api.sendBack({ reviewId: v.id, reason, part: mp.no })) }} />)}

      {returning && (
        <SendBackDialog title={`Send back to ${returning.reviewer.name}?`} body={`Your review goes back to the meeting step, with your reason. ${returning.reviewer.name.split(' ')[0]} changes what is needed and sends it to you again to read and agree.`}
          reasonLabel={`Reason (${returning.reviewer.name.split(' ')[0]} sees it)`} button="Send back" onClose={() => setReturning(null)}
          onSend={async reason => { const part = returning.no; setReturning(null); await run(() => api.returnReview({ reviewId: v.id, reason, part })) }} />
      )}

      {recording && mp && (() => {
        const other = two ? v.parts.find(x => x.no !== mp.no) : null
        const shareable = recording === 'meeting' && other && other.step === 'meeting' && !other.meeting.held ? other.reviewer.name : null
        return (
          <RecordMeeting title={recording === 'checkin' ? 'The 6-month check-in' : `Your meeting with ${first}`} who={first} zone={zone} other={shareable} length={recording === 'meeting'} busy={busy}
            onClose={() => setRecording(null)}
            onSave={m => { const what = recording; setRecording(null); void run(() => what === 'checkin'
              ? api.recordCheckin({ reviewId: v.id, part: mp.no, startsAt: m.startsAt, where: m.where })
              : api.recordMeeting({ reviewId: v.id, part: mp.no, startsAt: m.startsAt, minutes: m.minutes, where: m.where, both: m.both })) }} />
        )
      })()}
      {booking2 && booking && drawerApi && (
        <EventDrawer setup={booking.setup} preset={booking.preset} note={booking.note} free={booking.free} today={today} api={drawerApi}
          onClose={() => setBooking2(false)}
          onDone={async (t, id) => {
            setBooking2(false)
            if (id) await run(() => api.linkMeeting({ reviewId: v.id, eventId: String(id), part: mp?.no }))
            else say(t)
          }} />
      )}

      {bookingCk && checkinBooking && drawerApi && (
        <EventDrawer setup={checkinBooking.setup} preset={checkinBooking.preset} note={checkinBooking.note} free={checkinBooking.free} today={today} api={drawerApi}
          onClose={() => setBookingCk(false)}
          onDone={async (t, id) => {
            setBookingCk(false)
            if (id) await run(() => api.linkCheckin({ reviewId: v.id, eventId: String(id), part: mp?.no }))
            else say(t)
          }} />
      )}

      {approvedOpen && (
        <Modal label={`Your ${v.year} review is approved`} width={520} gap={12} onClose={() => { setApprovedOpen(false); void api.markApprovedSeen({ reviewId: v.id }) }}><div className="contents" style={APR_COLORS}>
          <h2 className="m-0 font-(family-name:--font-display) font-extrabold text-[19px] text-tn-ink">Your {v.year} review is approved</h2>
          <p className="m-0 text-[13.5px] leading-[1.6] text-[#435066]">Thank you, {first}. This is what happens with it:</p>
          <ul className="m-0 pl-5 flex flex-col gap-1.5 text-[13.5px] leading-[1.55] text-[#435066]">
            <li>Your goals for {v.year + 1} are recorded on your profile and in Human Resources, My reviews.</li>
            <li>A copy of the review is kept in the company&apos;s Google Drive folder.</li>
            <li>In 6 months{v.cycle.checkins_by ? `, around ${fmtDay(v.cycle.checkins_by, true)}` : ''}, there is a check-in to look at your goals again: tick what is done and change what needs changing.</li>
          </ul>
          <p className="m-0 rounded-[10px] bg-[#eaf4f4] px-3.5 py-2.5 text-[13px] text-tn-ink">You will see &ldquo;Your 6-month check-in&rdquo; on Needs you when it is time.</p>
          <div className="flex justify-end gap-2.5 pt-1">
            <button type="button" className={BTN.navy} onClick={() => { setApprovedOpen(false); void run(() => api.markApprovedSeen({ reviewId: v.id })) }}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.navy} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>Got it</button>
          </div>
        </div></Modal>
      )}
      <PdfPreview request={pdf} onClose={() => setPdf(null)} />
      <Toast toast={toast} />
    </div>
  )
}

const Back = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3" /></svg>
const Send = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.navy} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z" /></svg>

function LastFile({ v, onClose }: { v: ReviewView; onClose: () => void }) {
  const f = v.lastImport!
  const [full, setFull] = useState(false)
  const title = `${v.role === 'person' ? 'Your' : `${v.person.name.split(' ')[0]}'s`} ${v.year - 1} review`
  const ICON = 'flex-none w-8 h-8 rounded-[8px] flex items-center justify-center text-[rgba(255,255,255,.8)] hover:bg-[rgba(255,255,255,.1)] border-0 bg-transparent cursor-pointer'
  return (
    <>
      <div className="flex-none bg-tn-ink px-4 py-3.5 flex items-center gap-3">
        <span className="w-[34px] h-[34px] rounded-[9px] bg-[rgba(255,255,255,.12)] text-[#F2C40A] flex items-center justify-center flex-none">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5" /></svg>
        </span>
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-[#ffffff]">{title}</span>
          <span className="text-[12px] text-[rgba(255,255,255,.72)] truncate">{f.file_name} · from Google Drive</span>
        </div>
        <button type="button" onClick={() => setFull(true)} aria-label="Full screen" title="Full screen" className={ICON}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>
        </button>
        <button type="button" onClick={onClose} aria-label="Close" title="Close" className={ICON}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      {/* Read only: pdf.js draws the pages, so there is nothing to edit, mark or download. */}
      <div className="flex-1 min-h-0 overflow-auto [scrollbar-width:none] bg-[#f4f2ec] p-[18px]"><PdfPages url={f.url} title={title} /></div>
      {full && (
        <Modal label={title} width={900} gap={0} onClose={() => setFull(false)}>
          <div className="-m-[22px] flex flex-col max-h-[calc(100vh-40px)] rounded-[16px] overflow-hidden">
            <div className="flex-none bg-tn-ink px-4 py-3.5 flex items-center gap-3">
              <div className="flex-1 min-w-0 flex flex-col gap-0.5"><span className="font-(family-name:--font-display) font-extrabold text-[15px] text-[#ffffff]">{title}</span><span className="text-[12px] text-[rgba(255,255,255,.72)] truncate">{f.file_name} · from Google Drive</span></div>
              <button type="button" onClick={() => setFull(false)} aria-label="Close" className={ICON}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
            </div>
            <div className="flex-1 min-h-0 overflow-auto bg-[#f4f2ec] p-6"><PdfPages url={f.url} title={title} /></div>
          </div>
        </Modal>
      )}
    </>
  )
}

// "the Writing Team", "the Leadership team": how a sentence names a team.
const teamOf = (name: string) => `the ${name}${/\bteam$/i.test(name) ? '' : ' team'}`

/** A Team Leader's team priorities, first thing in their self-review (owner, 10 November 2026): no approval step. */
function TeamPriorities({ t, cycleId, year, editable, api, busy, run, onSaved, onError, titleOf, onTitle }: {
  t: ReviewView['teamBlocks'][number]; cycleId: number; year: number; editable: boolean; api: ReviewApi; busy: boolean
  run: (go: () => Promise<Res>) => Promise<void>; onSaved: (a: string) => void; onError: (e: string) => void
  /** A priority's title as last saved on this page, and the page told of each save: "N written" counts what is there now. */
  titleOf: (p: { id: number; title: string }) => string; onTitle: (id: number, title: string) => void
}) {
  const written = t.priorities.filter(p => titleOf(p).trim()).length
  // A team with nothing to prioritise (Tina and owner, 11 December 2026): said once, and the self-review can go without them.
  if (t.skipped && !written) return (
    <Section id={`team-${t.teamId}`} title={`${t.teamName}: priorities for ${year + 1}`}
      sub={`No team priorities this year. ${teamOf(t.teamName).replace(/^the/, 'The')} builds its goals on the Company Priorities and the VP of Operations'.`}
      right={<Pill tone="gray" text="None this year" />}>
      {editable && <div><button type="button" disabled={busy} className={BTN.smallWhite} onClick={() => run(() => api.skipTeamPriorities({ cycleId, teamId: t.teamId, skip: false }))}>Write priorities after all</button></div>}
    </Section>
  )
  return (
    <Section id={`team-${t.teamId}`} tone={editable ? 'teal' : undefined} title={`${t.teamName}: priorities for ${year + 1}`}
      sub={`Write these first. ${teamOf(t.teamName).replace(/^the/, 'The')} sees them at the top of their reviews, with the Company Priorities and the VP of Operations', and builds their goals on them.`}
      right={written ? <Pill tone="green" text={`${written} written`} /> : <Pill tone="amber" text="None yet" />}>
      <div className="flex flex-col gap-3">
        {t.priorities.map((p, i) => <TeamPriority key={p.id} n={i + 1} p={p} editable={editable} cycleId={cycleId} api={api} onSaved={onSaved} onError={onError} run={run} onTitle={onTitle} />)}
        {!t.priorities.length && <p className="m-0 text-[13px] text-muted">No team priorities yet.</p>}
      </div>
      {editable && (
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" disabled={busy} className={BTN.smallWhite} onClick={() => run(() => api.savePriority({ cycleId, teamId: t.teamId, title: '', body: '' }))}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>Add a priority</button>
          {!written && <button type="button" disabled={busy} className={BTN.smallWhite} onClick={() => run(() => api.skipTeamPriorities({ cycleId, teamId: t.teamId, skip: true }))}>No team priorities this year</button>}
        </div>
      )}
    </Section>
  )
}

function TeamPriority({ n, p, editable, cycleId, api, onSaved, onError, run, onTitle }: {
  n: number; p: { id: number; title: string; body: string }; editable: boolean; cycleId: number; api: ReviewApi
  onSaved: (a: string) => void; onError: (e: string) => void; run: (go: () => Promise<Res>) => Promise<void>; onTitle: (id: number, title: string) => void
}) {
  const title = useAutosave(p.title, async x => { const r = await api.savePriority({ cycleId, id: p.id, title: x }); if (r.ok) onTitle(p.id, x); return r }, onSaved, onError)
  const body = useAutosave(p.body, x => api.savePriority({ cycleId, id: p.id, body: x }), onSaved, onError)
  if (!editable) return (
    <div className="rounded-[12px] bg-subtle px-4 py-3 flex flex-col gap-1">
      <span className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink">{n}. {p.title || 'Untitled'}</span>
      {p.body && <span className="text-[13px] text-muted">{p.body}</span>}
    </div>
  )
  return (
    <div className="rounded-[12px] border border-[#e4e7ec] px-4 py-3.5 grid grid-cols-[30px_minmax(0,1fr)_32px] gap-3">
      <span className="w-7 h-7 rounded-full bg-tn-ink text-[#F2C40A] font-(family-name:--font-display) font-black text-[13px] flex items-center justify-center">{n}</span>
      <div className="min-w-0 flex flex-col gap-2.5">
        <label className="flex flex-col gap-1.5"><span className={FIELD_LABEL}>Title</span>
          <input value={title.value} onChange={e => title.change(e.target.value)} onBlur={title.blur} maxLength={200} className={`${INPUT} w-full font-bold`} /></label>
        <label className="flex flex-col gap-1.5"><span className={FIELD_LABEL}>What it means</span>
          <textarea value={body.value} onChange={e => body.change(e.target.value)} onBlur={body.blur} rows={2} maxLength={2000} className={`${TEXTAREA} w-full`} /></label>
      </div>
      <button type="button" aria-label="Remove this priority" className={BTN.icon} onClick={() => run(() => api.removePriority({ id: p.id }))}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>
      </button>
    </div>
  )
}

/**
 * The meeting notes of one reviewer's part (owner, 4 December 2026): two boxes, the reviewer's (with their
 * final remarks) and the person's own. Each writes only in theirs while the part is at the meeting step, both
 * read both, and both lock when the reviewer sends the finished review. A review from before that change has
 * only the reviewer's notes, and shows only those.
 */
function MeetingNotes({ v, p, two, isPerson, api, onSaved, onError, onTyped, floating, onFloat, drafts, onDraft }: {
  v: ReviewView; p: ReviewView['parts'][number]; two: boolean; isPerson: boolean; api: ReviewApi; onSaved: (a: string) => void; onError: (e: string) => void; onTyped: (notes: string) => void
  floating: boolean; onFloat: (on: boolean) => void; drafts: Record<string, string>; onDraft: (k: 'r' | 'p', n: string) => void
}) {
  const first = v.person.name.split(' ')[0], rFirst = p.reviewer.name.split(' ')[0]
  const open = p.step === 'meeting'
  const mine = p.mine && open && !p.adjusting, own = isPerson && open
  const showPerson = !(p.step === 'approved' && !p.dates.finalSent && !p.meeting.personNotes)
  const save = (n: string) => api.saveMeetingNotes({ reviewId: v.id, notes: n, part: p.no })
  const sub = mine ? `You and ${first} each write in your own box, during or after the meeting. Your final remarks go in yours, before you send the review to ${first}.`
    : own ? `You and ${rFirst} each write in your own box. ${rFirst} adds the final remarks to theirs, then sends you the finished review to read and agree.`
    : p.step === 'approval' ? `Final. ${p.reviewer.name} sent the finished review${p.dates.finalSent ? ` on ${fmtInstantDay(p.dates.finalSent)}` : ''}; the notes are locked.`
    : open ? `${p.reviewer.name} and ${v.person.name} each write their own notes.`
    : showPerson ? `Written by ${p.reviewer.name} and ${v.person.name} at the meeting.` : `Written by ${p.reviewer.name} after the meeting.`
  const title = two ? `Meeting notes · ${p.reviewer.name}` : 'Meeting notes'
  // What was typed is kept by the page, so moving the notes between the page and the notepad loses nothing.
  const boxes = (rows: number) => (
    <div className="flex flex-col gap-3.5">
      <NoteBox label={p.mine ? 'Your notes and final remarks' : `${p.reviewer.name}'s notes and final remarks`} initial={drafts[`r:${p.no}`] ?? p.meeting.notes} editable={mine} rows={rows + 1} max={20000} placeholder="Write the meeting notes, and your final remarks after the meeting"
        save={async n => { const r = await save(n); if (r.ok) onTyped(n); return r }} onSaved={onSaved} onError={onError} onChange={n => onDraft('r', n)} />
      {showPerson && <NoteBox label={isPerson ? 'Your notes' : `${v.person.name}'s notes`} initial={drafts[`p:${p.no}`] ?? p.meeting.personNotes} editable={own} rows={rows} max={20000} placeholder="Write your own notes on the meeting" save={save} onSaved={onSaved} onError={onError} onChange={n => onDraft('p', n)} />}
    </div>
  )
  const canFloat = open
  return (
    <Section id={two ? `notes-${p.no}` : 'notes'} title={title} sub={sub}
      right={canFloat && !floating ? <button type="button" className={BTN.smallWhite} onClick={() => onFloat(true)}><FloatIcon />Open as a notepad</button> : undefined}>
      {floating ? (
        <div className="flex items-center gap-3 flex-wrap rounded-[10px] bg-subtle px-3.5 py-3 text-[13.5px] text-[#435066]">
          <span className="flex-1 min-w-[200px]">The notes are open as a notepad over the page. Move it by its top bar and resize it from its corner.</span>
          <button type="button" className={BTN.smallWhite} onClick={() => onFloat(false)}>Put it back here</button>
        </div>
      ) : boxes(4)}
      {floating && <FloatingPad title={title} onDock={() => onFloat(false)}>{boxes(8)}</FloatingPad>}
    </Section>
  )
}

const FloatIcon = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3h7v7M21 3l-9 9M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" /></svg>

/**
 * A notepad that floats over the page (owner, 8 December 2026): dragged by its top bar anywhere on the
 * screen, resized from its bottom right corner, kept inside the window.
 */
function FloatingPad({ title, onDock, children }: { title: string; onDock: () => void; children: React.ReactNode }) {
  const [pos, setPos] = useState(() => ({ x: Math.max(16, window.innerWidth - 500), y: 96 }))
  const drag = useRef<{ dx: number; dy: number } | null>(null)
  const clamp = (x: number, y: number) => ({ x: Math.min(Math.max(0, x), window.innerWidth - 160), y: Math.min(Math.max(0, y), window.innerHeight - 48) })
  return createPortal(
    <div role="dialog" aria-label={title} style={{ left: pos.x, top: pos.y }}
      className="fixed z-40 w-[460px] h-[440px] min-w-[300px] min-h-[220px] max-w-[calc(100vw-16px)] max-h-[calc(100vh-16px)] resize overflow-hidden flex flex-col bg-white border border-tn-ink rounded-[14px] shadow-[0_18px_50px_-12px_rgba(1,35,88,.35)]">
      <div className="flex items-center gap-2 px-4 py-2.5 bg-tn-primary cursor-move select-none touch-none"
        onPointerDown={e => { if ((e.target as HTMLElement).closest('button')) return; drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y }; e.currentTarget.setPointerCapture(e.pointerId) }}
        onPointerMove={e => { if (drag.current) setPos(clamp(e.clientX - drag.current.dx, e.clientY - drag.current.dy)) }}
        onPointerUp={e => { drag.current = null; e.currentTarget.releasePointerCapture(e.pointerId) }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#94C4C5" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M5 9h14M5 15h14" /></svg>
        <span className="flex-1 min-w-0 truncate font-(family-name:--font-display) font-extrabold text-[14px] text-[#ffffff]">{title}</span>
        <button type="button" onClick={onDock} className="rounded-[8px] px-2.5 py-1 text-[12.5px] font-bold text-[#ffffff] bg-[rgba(255,255,255,.12)] hover:bg-[rgba(255,255,255,.22)] border-0 cursor-pointer">Put it back</button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-3.5">{children}</div>
    </div>,
    document.body,
  )
}

function PdfBox({ v, busy, onOpen, onRetry }: { v: ReviewView; busy: boolean; onOpen: () => void; onRetry: () => void }) {
  // A name only on a review approved by hand, before 4 December 2026; since then the person's agreement approves it.
  const by = v.parts.map(p => p.dates.approvedBy).filter(Boolean).join(' and ')
  const approvedAt = v.parts.map(p => p.dates.approved).filter((x): x is string => !!x).sort().pop() ?? v.dates.approved
  return (
    <section id="pdf" data-section="pdf" className={`${CARD} scroll-mt-[150px] px-[22px] py-5 flex flex-col gap-3.5`}>
      <div className="flex items-center gap-3.5 flex-wrap">
        <span className="w-[42px] h-[42px] rounded-[10px] bg-[#fdeeef] text-[#c8323d] flex items-center justify-center flex-none"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5" /></svg></span>
        <div className="flex-1 min-w-[220px] flex flex-col gap-[3px]">
          <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">{v.pdf.name ?? `${v.year} review.pdf`}</span>
          <span className="text-[13px] text-[#5b6b82]">{by ? `Approved by ${by}${v.parts.length < 2 ? ` on ${fmtWhen(v.dates.approved)}` : ''}.` : `Approved on ${fmtWhen(approvedAt)}, when ${v.person.name} read and agreed.`} {v.hr ? `${v.hr} (HR)` : 'HR'} was told.</span>
        </div>
        <button type="button" className={BTN.navy} onClick={onOpen}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.navy} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /></svg>Open PDF</button>
      </div>
      <DriveLine v={v} busy={busy} onRetry={onRetry} />
    </section>
  )
}

/** The Drive copy's three states, as in the handoff (E5): one tinted row each. */
const DRIVE = {
  saved: { fg: '#0d7a4f', bg: '#e6f6ee', d: 'M5 12l5 5 9-10' },
  waiting: { fg: '#9a5a00', bg: '#fdf1e0', d: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 7v5l3 2' },
  failed: { fg: '#c8323d', bg: '#fdeeef', d: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z' },
} as const

export function DriveLine({ v, busy, onRetry }: { v: Pick<ReviewView, 'pdf' | 'year' | 'driveFolder'>; busy: boolean; onRetry: () => void }) {
  const s = v.pdf.drive === 'saved' || v.pdf.drive === 'failed' ? v.pdf.drive : 'waiting'
  const c = DRIVE[s]
  const text = s === 'saved' ? `Saved to Drive: ${v.driveFolder ?? 'Annual Performance Reviews'} / ${v.year} / ${v.pdf.name}`
    : s === 'failed' ? `Failed: ${v.pdf.driveError ?? 'Drive did not take it.'} Try again, or pick the folder again in Company settings.`
    : 'Waiting to copy to Drive. It goes as soon as Google answers; nobody needs to do anything.'
  return (
    <div className="flex items-center gap-2.5 flex-wrap rounded-[10px] px-3.5 py-2.5" style={{ background: c.bg }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={c.fg} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden="true"><path d={c.d} /></svg>
      <p className="m-0 flex-1 min-w-0 text-[13px] font-semibold leading-[1.45]" style={{ color: c.fg }}>{text}</p>
      {s === 'saved' && v.pdf.driveLink && <a href={v.pdf.driveLink} target="_blank" rel="noopener noreferrer" className="font-(family-name:--font-display) font-extrabold text-[12.5px] text-[#1E7D7F] whitespace-nowrap hover:underline">Open in Drive</a>}
      {s === 'failed' && <button type="button" disabled={busy} className={`${BTN.smallWhite} disabled:opacity-50`} onClick={onRetry}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#1E9E6A" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7M21 4v5h-5" /></svg>Try again</button>}
    </div>
  )
}

/** A step back, always with a reason: the reviewer sends back or takes back, the person sends the finished review back. */
function SendBackDialog({ title, body, reasonLabel, button, onClose, onSend }: { title: string; body: string; reasonLabel: string; button: string; onClose: () => void; onSend: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  return (
    <Modal label={title} width={500} gap={12} onClose={onClose}><div className="contents" style={APR_COLORS}>
      <h2 className="m-0 font-(family-name:--font-display) font-extrabold text-[18px] text-tn-ink">{title}</h2>
      {/* By name, never a guessed pronoun. */}
      <p className="m-0 text-[13.5px] leading-[1.6] text-[#8593a4]">{body}</p>
      <label className="flex flex-col gap-1.5"><span className={FIELD_LABEL}>{reasonLabel}</span>
        <textarea value={reason} onChange={e => setReason(e.target.value)} rows={3} autoFocus className={`${TEXTAREA} w-full min-h-[84px] text-[13.5px] leading-[1.55]`} /></label>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className={BTN.white} onClick={onClose}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>Cancel</button>
        <button type="button" disabled={!reason.trim()} className={`${BTN.navy} disabled:opacity-50`} onClick={() => onSend(reason.trim())}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.navy} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3" /></svg>{button}</button>
      </div>
    </div></Modal>
  )
}

/** "10:00 to 10:45 AM", or "11:30 AM to 12:15 PM" across noon (design handoff, E2). */
function timeRange(from: string, to: string | null, zone: string): string {
  const a = fmtTime(from, zone), b = to ? fmtTime(to, zone) : ''
  if (!b) return a
  const am = (x: string) => x.slice(-2)
  return am(a) === am(b) ? `${a.slice(0, -3)} to ${b}` : `${a} to ${b}`
}

/**
 * The 6-month check-in part of an approved review (owner, 10 November 2026):
 * the priorities as checked mid-year, the goals to tick done, adjust or add,
 * each side's notes, the meeting, and Finish. With two reviewers, one block
 * per reviewer's part.
 */
function CheckinSection({ v, api, isPerson, myPart, busy, run, onSaved, onError, zone, onChanged, canBook, onBook, onRecord, editingId, setEditingId, owners }: {
  v: ReviewView; api: ReviewApi; isPerson: boolean; myPart: 0 | 1 | null; busy: boolean
  /** The viewer's time zone, for the meeting's time; onChanged reads the page again after a goal was adjusted or added. */
  zone: string; onChanged: () => void
  run: (go: () => Promise<Res>, after?: (r: Res) => void) => Promise<void>; onSaved: (a: string) => void; onError: (e: string) => void
  canBook: boolean; onBook: () => void; /** "Booked elsewhere" (owner, 6-7 December 2026). */ onRecord: () => void; editingId: number | null; setEditingId: (id: number | null) => void; owners?: { no: 0 | 1; label: string }[]
}) {
  const ck = v.checkin!
  const two = ck.parts.length > 1
  const first = v.person.name.split(' ')[0]
  const MID = { same: ['No change', 'green'], changed: ['Changed', 'blue'], added: ['Added', 'blue'] } as const
  return (
    <Section id="checkin" title={<span className="inline-flex items-center gap-2.5">6-month check-in{ck.parts.every(p => p.finishedAt) ? <Pill tone="green" text="Done" /> : <Pill tone="amber" text="Open" />}</span>}
      sub={`Halfway through ${v.year + 1}: tick the goals done, adjust or add goals, and leave notes on each side.${ck.dueDone ? ` Due ${fmtDay(ck.dueDone)}.` : ''}`}>
      {ck.priorities.length > 0 && (
        <div className="rounded-[10px] bg-[#eaf4f4] px-3.5 py-2.5 flex flex-col gap-1.5 text-[13px] text-tn-ink">
          <span className="font-(family-name:--font-display) font-extrabold text-[12.5px]">The Company Priorities, checked mid-year</span>
          {ck.priorities.map((p, i) => <span key={i} className="flex items-center gap-2 flex-wrap"><Pill tone={MID[p.status][1]} text={MID[p.status][0]} /><span className="font-bold">{p.title}</span>{p.note && <span className="text-[#435066]">{p.note}</span>}</span>)}
        </div>
      )}
      {/* What was expected last year and is still wanted, to see whether it happened (owner, 6 December 2026). */}
      {v.expected.some(e => e.status === 'wanted' && !e.goal) && (
        <div className="rounded-[10px] bg-subtle px-3.5 py-2.5 flex flex-col gap-1.5 text-[13px] text-tn-ink">
          <span className="font-(family-name:--font-display) font-extrabold text-[12.5px]">Expected in {v.year} and still wanted: did it happen?</span>
          {v.expected.filter(e => e.status === 'wanted' && !e.goal).map(e => <span key={e.id}>· {e.what || 'Not written'}</span>)}
        </div>
      )}
      {ck.parts.map(p => {
        const mine = myPart === p.no
        const canEditGoals = mine && !p.finishedAt
        const goals = v.goals.filter(g => !two || g.part === null || g.part === p.no)
        return (
          <div key={p.no} className={`flex flex-col gap-3 ${two ? 'rounded-[12px] border border-[var(--panel-border)] px-4 py-3.5' : ''}`}>
            {two && <span className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink">With {p.reviewer}{p.area ? ` · ${p.area}` : ''}</span>}
            <div className="flex items-center gap-3 flex-wrap text-[13.5px] text-[#435066]">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none text-tn-teal"><path d="M4 5h16v16H4zM4 10h16M9 3v4M15 3v4" /></svg>
              <span className="flex-1 min-w-[200px]">{p.finishedAt ? `Finished ${fmtInstantDay(p.finishedAt)}.` : p.startsAt ? `Meeting with ${p.reviewer}, ${fmtWhen(p.startsAt, zone)}.` : `${p.reviewer} books the meeting${ck.dueBook ? ` by ${fmtDay(ck.dueBook)}` : ''}.`}</span>
              {mine && !p.finishedAt && <span className="flex gap-2 flex-wrap">
                {!p.startsAt && canBook && <button type="button" className={BTN.smallNavy} onClick={onBook}>Book in the Agenda</button>}
                <button type="button" className={!p.startsAt && !canBook ? BTN.smallNavy : BTN.smallWhite} onClick={onRecord}>{p.startsAt ? 'Change the day or time' : 'Booked elsewhere'}</button>
              </span>}
            </div>
            <div className="flex flex-col">
              {goals.map(g => (
                canEditGoals && editingId === g.id
                  ? <CheckinGoalEdit key={g.id} g={g} api={api} onSaved={onSaved} onError={onError} onDone={() => { setEditingId(null); onChanged() }} />
                  : <div key={g.id} className="flex gap-3 py-2.5 border-t border-[var(--row-rule)] first:border-t-0 items-start">
                      <input type="checkbox" className="mt-1 w-4 h-4 accent-[#012358]" checked={g.status === 'done'} disabled={busy || p.finishedAt !== null || !(isPerson || mine)} aria-label={`${g.what} done`}
                        onChange={e => void run(() => api.checkinGoalDone({ goalId: g.id, done: e.target.checked }))} />
                      <div className="flex-1 min-w-0 flex flex-col gap-1">
                        <span className={`font-(family-name:--font-display) font-extrabold text-[14.5px] ${g.status === 'done' ? 'text-muted line-through' : 'text-tn-ink'}`}>{g.what || 'Untitled goal'}</span>
                        <span className="flex flex-wrap gap-1.5 items-center text-[12.5px] text-muted">{g.byLabel && <span>By {g.byLabel}</span>}{g.checkin && <Pill tone="blue" text={`${g.checkin.change === 'added' ? 'Added' : 'Adjusted'} by ${g.checkin.by}`} />}{two && owners && <span>For {owners.find(o => o.no === (g.part ?? 0))?.label}</span>}</span>
                      </div>
                      {canEditGoals && g.status !== 'done' && <button type="button" className={BTN.link} onClick={() => setEditingId(g.id)}>Adjust</button>}
                    </div>
              ))}
              {!goals.length && <p className="m-0 text-[13px] text-muted">No goals.</p>}
            </div>
            {canEditGoals && <div><button type="button" disabled={busy} className={BTN.smallWhite} onClick={() => run(() => api.checkinAddGoal({ reviewId: v.id, part: p.no }), r => { if (r.ok && r.id) setEditingId(r.id) })}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>Add a goal</button></div>}
            <div className="grid gap-3 sm:grid-cols-2">
              <NoteBox label={`${first}'s notes`} initial={p.personNote} editable={isPerson && !p.finishedAt} save={n => api.saveCheckinNote({ reviewId: v.id, part: p.no, note: n })} onSaved={onSaved} onError={onError} />
              <NoteBox label={`${p.reviewer.split(' ')[0]}'s notes`} initial={p.managerNote} editable={mine && !p.finishedAt} save={n => api.saveCheckinNote({ reviewId: v.id, part: p.no, note: n })} onSaved={onSaved} onError={onError} />
            </div>
            {mine && !p.finishedAt && (
              <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-[#f1f3f6]">
                <span className="flex-1 min-w-[220px] text-[12.5px] text-muted">Finishing sends {first} your notes, by email and on Needs you. The goals stay on their profile.</span>
                <button type="button" disabled={busy} className={`${BTN.navy} disabled:opacity-50`} onClick={() => run(() => api.finishCheckin({ reviewId: v.id, part: p.no }))}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.navy} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>Finish the check-in</button>
              </div>
            )}
          </div>
        )
      })}
    </Section>
  )
}

/** One side's notes: a box its writer types in (saved as they type), read by everyone else who sees the review. */
function NoteBox({ label, initial, editable, save, onSaved, onError, onChange, rows = 3, max = 4000, placeholder = 'Write your notes' }: { label: string; initial: string; editable: boolean; save: (n: string) => Promise<Res>; onSaved: (a: string) => void; onError: (e: string) => void; onChange?: (n: string) => void; rows?: number; max?: number; placeholder?: string }) {
  const a = useAutosave(initial, save, onSaved, onError)
  return (
    <label className="flex flex-col gap-1.5"><span className={FIELD_LABEL}>{label}</span>
      {editable
        ? <textarea value={a.value} onChange={e => { a.change(e.target.value); onChange?.(e.target.value) }} onBlur={a.blur} rows={rows} maxLength={max} placeholder={placeholder} className={`${TEXTAREA} w-full`} />
        : <p className={`m-0 rounded-[10px] bg-[#f8f7f3] px-3.5 py-2.5 text-[13.5px] leading-[1.55] whitespace-pre-wrap min-h-[60px] ${initial ? 'text-[#435066]' : 'text-muted italic'}`}>{initial || 'No notes yet.'}</p>}
    </label>
  )
}

/**
 * A goal's fields at the check-in. "Done" waits for what was typed to be saved, then the page is read again,
 * so the goal shows its new words and date at once. A goal added at the check-in is being written, not
 * adjusted, and says so.
 */
function CheckinGoalEdit({ g, api, onSaved, onError, onDone }: { g: ReviewView['goals'][number]; api: ReviewApi; onSaved: (a: string) => void; onError: (e: string) => void; onDone: () => void }) {
  const what = useAutosave(g.what, x => api.checkinAdjustGoal({ goalId: g.id, what: x }), onSaved, onError)
  const how = useAutosave(g.how, x => api.checkinAdjustGoal({ goalId: g.id, how: x }), onSaved, onError)
  const [by, setBy] = useState(g.byMonth?.slice(0, 7) ?? '')
  const month = useRef<Promise<unknown> | null>(null)
  const done = async () => { await Promise.all([what.flush(), how.flush(), month.current]); onDone() }
  return (
    <div className="rounded-[12px] border border-tn-teal px-4 py-3.5 flex flex-col gap-3 my-2">
      <div className="flex items-center gap-2"><span className={FIELD_LABEL}>{g.checkin?.change === 'added' ? 'Add a goal' : `Adjust goal ${g.n}`}</span><span className="flex-1" /><button type="button" className={BTN.link} onClick={() => void done()}>Done</button></div>
      <label className="flex flex-col gap-1.5"><span className={FIELD_LABEL}>What</span><input value={what.value} onChange={e => what.change(e.target.value)} onBlur={what.blur} maxLength={500} className={`${INPUT} w-full font-semibold`} /></label>
      <label className="flex flex-col gap-1.5"><span className={FIELD_LABEL}>How it is measured</span><input value={how.value} onChange={e => how.change(e.target.value)} onBlur={how.blur} maxLength={1000} className={`${INPUT} w-full`} /></label>
      <div className="flex flex-col gap-1.5 max-w-[220px]"><span className={FIELD_LABEL}>By when · month and year</span>
        <MonthField value={by} onChange={v => { setBy(v); month.current = api.checkinAdjustGoal({ goalId: g.id, byMonth: v ? `${v}-01` : null }).then(r => r.ok ? onSaved(r.savedAt ?? '') : onError(r.error)) }} ariaLabel="By when" /></div>
    </div>
  )
}
