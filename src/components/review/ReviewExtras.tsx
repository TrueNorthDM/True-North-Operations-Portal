'use client'

/**
 * Two blocks of the annual review (owner, 6 December 2026; mockup "APR blocks"):
 *
 *   Expected in <year> that didn't happen  anything planned or promised in
 *       the year that did not happen, a goal or not: what, the year's goal it
 *       comes from (or nothing), what it depended on, still wanted or not,
 *       and optionally a goal for next year made from it. The year's goals
 *       marked Not met or Partly met are offered to add.
 *   Questions for the meeting  the person's box and each reviewer's, written
 *       ahead so both can prepare; each writes only in their own.
 */

import { useState } from 'react'
import { BTN, BTN_ICON } from '@/lib/ui/buttons'
import { FIELD_LABEL } from '@/lib/ui/type'
import { INPUT, TEXTAREA } from '@/lib/ui/fields'
import { Pill } from '@/components/ui/Pill'
import { Segmented } from '@/components/ui/Segmented'
import { Select } from '@/components/ui/Select'
import { GOAL_RESULT } from '@/lib/review/rules'
import type { ExpectedView, ReviewView } from '@/lib/review/view'
import { Section, useAutosave } from './parts'

type Res = { ok: true; toast?: string; savedAt?: string; id?: number } | { ok: false; error: string }
export interface ExtrasApi {
  saveQuestions(i: { reviewId: number; part?: 0 | 1; body: string }): Promise<Res>
  addExpected(i: { reviewId: number; fromGoalId?: number | null }): Promise<Res>
  saveExpected(i: { id: number; what?: string; fromGoalId?: number | null; dependedOn?: ExpectedView['dependedOn']; status?: ExpectedView['status'] }): Promise<Res>
  removeExpected(i: { id: number }): Promise<Res>
  expectedToGoal(i: { id: number }): Promise<Res>
}

const PLUS = 'M12 5v14M5 12h14'
const Plus = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={BTN_ICON.white} strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d={PLUS} /></svg>

export function ExpectedSection({ v, editable, api, run, onSaved, onError, open, onToggle }: {
  v: ReviewView; editable: boolean; api: ExtrasApi; open?: boolean; onToggle?: () => void
  run: (go: () => Promise<Res>, after?: (r: Res) => void) => Promise<void>; onSaved: (at: string) => void; onError: (e: string) => void
}) {
  const first = v.person.name.split(' ')[0]
  const reviewer = v.parts.map(p => p.reviewer.name.split(' ')[0]).join(' or ')
  if (!editable && !v.expected.length) return null
  return (
    <Section id="expected" title={`Expected in ${v.year} that didn't happen`}
      sub={`Anything planned or promised this year that did not happen, a goal or not, so it is not lost. ${first} and ${reviewer} can both add to it. Connect an item to a ${v.year} goal or leave it free, and mark each one still wanted or no longer needed.`}
      right={<span className="text-[12.5px] font-bold text-tn-teal whitespace-nowrap">{v.expected.length} {v.expected.length === 1 ? 'item' : 'items'}</span>} open={open} onToggle={onToggle}>
      <div className="flex flex-col gap-2.5">
        {v.expected.map(e => <ExpectedItem key={e.id} v={v} e={e} editable={editable} api={api} run={run} onSaved={onSaved} onError={onError} />)}
        {!v.expected.length && <p className="m-0 text-[13px] text-muted">Nothing yet.</p>}
        {editable && v.expectedFrom.map(g => (
          <div key={g.id} className="flex flex-wrap items-center gap-3 rounded-[12px] bg-subtle px-3.5 py-3">
            <span className="flex-1 min-w-[220px] flex flex-col gap-0.5">
              <span className={FIELD_LABEL}>From the {v.year} goals</span>
              <span className="text-[13.5px] font-bold text-tn-ink">{v.year} goal {g.n}, &ldquo;{g.what}&rdquo;, was marked {GOAL_RESULT.find(r => r.key === g.result)?.label}.</span>
              <span className="text-[12px] text-muted">Add it here to keep track of what is left.</span>
            </span>
            <button type="button" className={BTN.smallWhite} onClick={() => run(() => api.addExpected({ reviewId: v.id, fromGoalId: g.id }))}><Plus />Add it to the list</button>
          </div>
        ))}
        {editable && <div><button type="button" className={BTN.smallWhite} onClick={() => run(() => api.addExpected({ reviewId: v.id }))}><Plus />Add something expected</button></div>}
        <p className="m-0 text-[12px] text-muted">Items still wanted come back at the 6-month check-in, to see whether they happened.</p>
      </div>
    </Section>
  )
}

const DEPENDED: { value: string; label: string }[] = [
  { value: '', label: 'Not said' }, { value: 'person', label: 'The person' }, { value: 'reviewer', label: 'The reviewer' },
  { value: 'team', label: 'Another team' }, { value: 'company', label: 'The company' },
]

function ExpectedItem({ v, e, editable, api, run, onSaved, onError }: {
  v: ReviewView; e: ExpectedView; editable: boolean; api: ExtrasApi
  run: (go: () => Promise<Res>, after?: (r: Res) => void) => Promise<void>; onSaved: (at: string) => void; onError: (e: string) => void
}) {
  const what = useAutosave(e.what, b => api.saveExpected({ id: e.id, what: b }), onSaved, onError)
  const [dep, setDep] = useState(e.dependedOn ?? '')
  const save = async (p: Parameters<ExtrasApi['saveExpected']>[0]) => { const r = await api.saveExpected(p); if (r.ok) onSaved(r.savedAt ?? new Date().toISOString()); else onError(r.error) }
  const goals = v.pastGoals.map(g => ({ value: String(g.id), label: `${v.year} goal ${g.n}: ${g.what || 'Untitled'}` }))
  const result = e.fromGoal?.result ? GOAL_RESULT.find(r => r.key === e.fromGoal!.result) : null
  if (!editable) return (
    <div className="rounded-[12px] border border-[var(--panel-border)] px-3.5 py-3 flex flex-col gap-1.5">
      <span className="text-[14px] font-bold text-tn-ink">{e.what || 'Not written yet'}</span>
      <span className="flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
        Added by {e.addedBy}
        {e.fromGoal && <> · {v.year} goal {e.fromGoal.n}{result && <Pill tone={result.tone} text={result.label} />}</>}
        {e.dependedOn && <> · depended on {DEPENDED.find(d => d.value === e.dependedOn)?.label.toLowerCase()}</>}
        · <Pill tone={e.status === 'wanted' ? 'blue' : 'gray'} text={e.status === 'wanted' ? 'Still wanted' : 'No longer needed'} />
        {e.goal && <Pill tone="green" text={`Now ${v.year + 1} goal ${e.goal.n}`} />}
      </span>
    </div>
  )
  return (
    <div className="rounded-[12px] border border-[var(--panel-border)] bg-white px-3.5 py-3 grid gap-3 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,.8fr)_auto] items-start">
      <label className="flex flex-col gap-1.5 min-w-0"><span className={FIELD_LABEL}>What was expected</span>
        <input value={what.value} onChange={x => what.change(x.target.value)} onBlur={what.blur} maxLength={1000} placeholder="Create content for the Academy" className={`${INPUT} w-full font-semibold`} />
        <span className="text-[11.5px] text-muted">Added by {e.addedBy}</span></label>
      <div className="flex flex-col gap-1.5 min-w-0"><span className={FIELD_LABEL}>Connected to</span>
        <Select value={e.fromGoal ? String(e.fromGoal.id) : ''} fullWidth ariaLabel="Connected to" className={INPUT}
          options={[{ value: '', label: 'Not a goal: something else' }, ...goals]} onChange={x => void run(() => api.saveExpected({ id: e.id, fromGoalId: x ? Number(x) : null }))} />
        {result && <span><Pill tone={result.tone} text={result.label} /></span>}</div>
      <div className="flex flex-col gap-1.5 min-w-0"><span className={FIELD_LABEL}>It depended on</span>
        <Select value={dep} fullWidth ariaLabel="It depended on" className={INPUT} options={DEPENDED}
          onChange={x => { setDep(x); void save({ id: e.id, dependedOn: (x || null) as ExpectedView['dependedOn'] }) }} /></div>
      <div className="flex flex-col gap-1.5"><span className={FIELD_LABEL}>And now</span>
        <Segmented label="And now" value={e.status} options={[{ key: 'wanted', label: 'Still wanted' }, { key: 'dropped', label: 'No longer needed' }]} onChange={x => void run(() => api.saveExpected({ id: e.id, status: x }))} />
        <span className="flex flex-wrap items-center gap-3">
          {e.goal ? <Pill tone="green" text={`Now ${v.year + 1} goal ${e.goal.n}`} />
            : e.status === 'wanted' && <button type="button" className={BTN.link} onClick={() => run(() => api.expectedToGoal({ id: e.id }))}>+ Make it a {v.year + 1} goal (optional)</button>}
          <button type="button" className={`${BTN.link} text-[var(--bdg-red-fg)]`} onClick={() => run(() => api.removeExpected({ id: e.id }))}>Remove</button>
        </span>
      </div>
    </div>
  )
}

export function QuestionsSection({ v, api, onSaved, onError, open: shown, onToggle }: {
  v: ReviewView; api: ExtrasApi; onSaved: (at: string) => void; onError: (e: string) => void; open?: boolean; onToggle?: () => void
}) {
  const first = v.person.name.split(' ')[0]
  const isPerson = v.role === 'person'
  // When the page opened: a meeting over by then has its questions closed (the server checks again on saving).
  const [now] = useState(() => Date.now())
  const open = (p: { step: string; meeting: { endsAt: string | null } }) => p.step === 'review' || (p.step === 'meeting' && !(p.meeting.endsAt && Date.parse(p.meeting.endsAt) <= now))
  // Also while the review is with them for adjustments (owner, 10 December 2026).
  const personOpen = isPerson && (v.step === 'self' || v.parts.some(open) || v.parts.some(p => p.adjusting))
  return (
    <Section id="questions" title="Questions for the meeting" sub={`What each of you wants to talk about, written ahead so both can prepare. Each writes in their own box and reads the other's.`} open={shown} onToggle={onToggle}>
      <div className="grid gap-4 grid-cols-[minmax(0,1fr)] md:grid-cols-2">
        {v.parts.map(p => {
          const mine = !isPerson && p.mine
          const writes = mine && open(p)
          return (
            <QuestionBox key={p.no} title={mine ? 'Your questions' : `${p.reviewer.name}'s questions`}
              note={mine ? `${first} sees them when you save the review${writes ? '; you can add more until the meeting' : ''}` : p.questions === null ? `${p.reviewer.name.split(' ')[0]} shares them when they save the review.` : (v.parts.length > 1 && p.area ? p.area : '')}
              initial={p.questions ?? ''} editable={writes} empty={p.questions === null ? 'Not shared yet.' : 'No questions.'}
              save={b => api.saveQuestions({ reviewId: v.id, part: p.no, body: b })} onSaved={onSaved} onError={onError} />
          )
        })}
        <QuestionBox title={isPerson ? 'Your questions' : `${first}'s questions`}
          note={isPerson ? (personOpen ? 'Your reviewer sees them as they write your review; you can add more until the meeting' : '') : ''}
          initial={v.personQuestions} editable={personOpen} empty="No questions."
          save={b => api.saveQuestions({ reviewId: v.id, body: b })} onSaved={onSaved} onError={onError} />
      </div>
    </Section>
  )
}

function QuestionBox({ title, note, initial, editable, empty, save, onSaved, onError }: {
  title: string; note: string; initial: string; editable: boolean; empty: string
  save: (b: string) => Promise<Res>; onSaved: (at: string) => void; onError: (e: string) => void
}) {
  const a = useAutosave(initial, save, onSaved, onError)
  return (
    <div className={`rounded-[12px] border border-[var(--panel-border)] px-3.5 py-3 flex flex-col gap-2 ${editable ? 'bg-white' : 'bg-subtle'}`}>
      <span className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink">{title}</span>
      {note && <span className="text-[12px] text-muted">{note}</span>}
      {editable
        ? <textarea value={a.value} onChange={e => a.change(e.target.value)} onBlur={a.blur} rows={6} placeholder="1. Your first question" className={`${TEXTAREA} w-full text-[13.5px] leading-[1.55]`} />
        : <p className={`m-0 text-[13.5px] leading-[1.6] whitespace-pre-wrap ${initial.trim() ? 'text-[#435066]' : 'text-muted italic'}`}>{initial.trim() || empty}</p>}
    </div>
  )
}
