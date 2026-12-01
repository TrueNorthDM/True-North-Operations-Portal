'use client'

/**
 * 3E, "Add time" / "Edit entry" (Time Entries.dc.html, frames 3E1 to 3E3):
 * the person, a combination, Start and end or a Duration, the job and its
 * fields, notes, and a required reason. From the switch date the job is picked
 * with the clock panel's own first screen (owner, 28 October 2026: the same
 * source of truth): the Client, Division, Project, Activity, Billable, Notes
 * form, My combinations, Recent and Browse, each filling the entry; before it,
 * the TSheets job. The line under the times checks as you type (end after start, 24 hours, overlaps, shorten only); Save sends it,
 * and an overlap the server finds opens 3F.
 */

import { INPUT } from '@/lib/ui/fields'
import { BTN_ICON } from '@/lib/ui/buttons'
import { Segmented } from '@/components/ui/Segmented'
import { minutesLabel } from '@/lib/timeclock/format'
import { activityNeedsNotes, askedOnJob, overlapLine, structureOn } from '@/lib/timeclock/entry-rules'
import { localMinutes } from '@/lib/timeclock/format'
import type { EntryView } from '@/lib/timeclock/clocky-types'
import type { Catalog } from './api'
import { fieldsForJob, jobsOn, optionsOf, sortedOptions } from '@/components/clocky/clock/clock-model'
import { BillableFromProject } from '@/components/clocky/clock/ClockViews'
import { EMPTY_VALUES, FIELD_ORDER, formJob, formSpan, overlapAmong, withCombination, withJob, type FormState } from './form'
import { JobPick } from './JobPick'
import { QUARTERS, checkLine, nameFor, type Check } from './model'
import { DateField } from '@/components/ui/DateField'
import { switchFor } from '@/lib/timeclock/waves'
import type { EntriesData } from '@/lib/timeclock/clocky-types'
import {
  BTN_FORM_SAVE, BTN_MODAL_WHITE, CloseButton, FieldLabel, Icon, ICON, LabeledSelect, MODAL_TITLE, Modal, ReadOnlyField, SaveError, TEXTAREA_PLAIN, TEXTAREA_WARN,
} from './ui'

const timeOption = (m: number) => ({ value: String(m), label: minutesLabel(m) })

/** The check line, with what the rows on screen say about overlaps. Why a save was refused shows at the foot (SaveError). */
export function formCheck(f: FormState, rows: readonly EntryView[], catalog: Pick<Catalog, 'combinations'>, nowMs: number): Check {
  const span = formSpan(f, nowMs)
  const o = span && Date.parse(span.end) > Date.parse(span.start)
    ? overlapAmong(span, f.personId, rows, f.id !== null ? `e${f.id}` : null, nowMs)
    : null
  const nowMinutes = localMinutes(new Date(nowMs), f.zone)
  const base = { type: f.type, start: f.start, end: f.end, nowMinutes, durText: f.dur }
  const seconds = span ? (Date.parse(span.end) - Date.parse(span.start)) / 1000 : 0
  const overlapText = o && !f.fix ? overlapLine(seconds, { start: o.start, end: o.end }, nameFor(o.row, catalog.combinations), f.zone) : null
  const c = checkLine({ ...base, overlapText })
  if (f.fixNote && !c.bad) return { ...c, text: f.fixNote }
  return c
}

export function EntryForm({ form, setForm, catalog: shared, people, pickPerson, leader, viewerId, rows, nowMs, busy, onClose, onSave, onDelete, addWindow }: {
  form: FormState
  setForm: (patch: Partial<FormState>) => void
  catalog: Catalog
  /** The Person picker (Add time in All): everyone the viewer may add for. */
  people: { id: string; name: string; zone: string }[]
  pickPerson: boolean
  leader: boolean
  viewerId: string
  rows: readonly EntryView[]
  nowMs: number
  busy: boolean
  onClose: () => void
  onSave: () => void
  onDelete: () => void
  /** The calendar's days for the viewer's own hours (EntriesData.addWindow). */
  addWindow?: EntriesData['addWindow']
}) {
  const f = form
  // One's own early days (before the start date, in the current pay period, early-window.ts) are
  // recorded in the 2026 structure: for this form the switch date moves back to the first of them.
  const own = f.personId === viewerId ? addWindow : undefined
  const catalog: Catalog = own?.earlyFrom ? { ...shared, switchDate: switchFor(shared.switchDate, own.earlyFrom) } : shared
  const check = formCheck(f, rows, catalog, nowMs)
  const job = catalog.jobs.find(j => j.id === f.jobcodeId)
  const isI7 = job?.isI7 ?? /^2 - i7/.test(f.jobPath)
  // The fields of the job's structure: a 2026 project asks only its Activity; its Billable is shown.
  const defs = fieldsForJob(catalog.fields, formJob(f, catalog.jobs))
  const shownFields = defs
    .filter(d => askedOnJob(d.key, isI7))
    .sort((a, b) => FIELD_ORDER.indexOf(a.key) - FIELD_ORDER.indexOf(b.key))
  const overlapOnly = check.bad && /Overlaps /.test(check.text)

  // The 2026 structure, from the switch date: picked on the clock panel's first screen. An entry
  // keeps its own job's structure (a TSheets entry imported after the switch date stays a TSheets one).
  const ownStructure = f.jobcodeId ? job?.structure ?? f.structure : undefined
  const s2 = (ownStructure ?? structureOn(f.date, catalog.switchDate)) === 2
  const todays = jobsOn(catalog.jobs, f.date, catalog.switchDate)
  const cleared = { jobcodeId: null, jobPath: '', values: { ...EMPTY_VALUES }, auto: {}, combo: '', error: null }
  const incomplete = s2 && (!f.values.activity || (activityNeedsNotes(f.values.activity) && !f.notes.trim()))

  const disabled = busy || !f.jobcodeId || incomplete || !(check.seconds > 0) || check.seconds > 86400 || (check.bad && !overlapOnly) || !f.reason.trim()

  // The calendar (owner, 26 November 2026): every day of the month at once, instead of the week the
  // form opened on. One's own hours: from the start date (or the early days) to today; someone
  // else's: up to their today, the server refusing what it must. An edit keeps its own day pickable.
  const today = own?.to ?? catalog.today
  const minDay = own?.from && own.from <= f.date ? own.from : own?.from ? f.date : undefined
  const maxDay = f.date > today ? f.date : today

  const times = QUARTERS.map(timeOption)
  const endTimes = f.running ? [{ value: 'now', label: 'now' }, ...times] : times

  // The jobs of the entry's day: the TSheets ones before the switch date, the 2026 projects from it.
  const jobOptions = sortedOptions(jobsOn(catalog.jobs, f.date, catalog.switchDate).map(j => ({ value: String(j.id), label: j.path })))
  if (f.jobcodeId && !job) jobOptions.unshift({ value: String(f.jobcodeId), label: f.jobPath })
  // Only the combinations whose job can be recorded on the entry's day.
  const comboOptions = sortedOptions(catalog.combinations.map((c, i) => ({ c, value: String(c.combinationId ?? `r${i}`), label: c.name ?? c.label }))
    .filter(x => todays.some(j => j.id === x.c.jobcodeId)).map(({ value, label }) => ({ value, label })))

  const first = f.personName.split(' ')[0]
  const reasonPh = f.id === null ? 'Why are you adding this time?' : f.personId !== viewerId ? `You are editing ${first}'s hours. Say why.` : 'Why are you changing this entry?'
  const types = leader ? [{ key: 'range' as const, label: 'Start and end' }, { key: 'dur' as const, label: 'Duration' }]
    : [{ key: f.type, label: f.type === 'range' ? 'Start and end' : 'Duration' }]

  return (
    <Modal label={f.id === null ? 'Add time' : 'Edit entry'} width={580} onClose={onClose}>
      <div className="flex items-center justify-between gap-2.5">
        <h2 className={MODAL_TITLE} style={{ letterSpacing: 'normal' }}>{f.id === null ? 'Add time' : 'Edit entry'}</h2>
        <CloseButton onClick={onClose} />
      </div>

      {/* From the switch date the combinations are in the blocks below, as on the clock panel. */}
      <div className={s2 ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-2 gap-3'}>
        {pickPerson && f.id === null
          ? <LabeledSelect label="Person" value={f.personId} search options={sortedOptions(people.map(p => ({ value: p.id, label: p.name })))}
              onChange={v => { const p = people.find(x => x.id === v); setForm({ personId: v, personName: p?.name ?? '', zone: p?.zone ?? f.zone, error: null }) }} />
          : <ReadOnlyField label="Person" value={f.personName} />}
        {!s2 && <LabeledSelect label="Use a combination" value={f.combo} options={comboOptions} placeholder="Fills the fields below"
          onChange={v => {
            const c = catalog.combinations.find((x, i) => String(x.combinationId ?? `r${i}`) === v)
            if (!c) return
            const w = withCombination(c, fieldsForJob(catalog.fields, catalog.jobs.find(j => j.id === c.jobcodeId)))
            setForm({ combo: v, jobcodeId: w.jobcodeId, jobPath: c.path, values: w.values, auto: {}, error: null })
          }} />}
      </div>

      <div className="flex items-center gap-2.5">
        <FieldLabel>Type</FieldLabel>
        <Segmented label="Type" options={types} value={f.type} onChange={k => setForm({ type: k, error: null, fix: null, fixNote: null })} />
      </div>

      <div className="grid grid-cols-3 gap-3">
        {/* A day on the other side of the switch date asks the other structure: the job picked goes. */}
        <div className="flex flex-col gap-[5px] min-w-0">
          <div className="flex items-center min-h-4"><FieldLabel>Date</FieldLabel></div>
          <DateField value={f.date} min={minDay} max={maxDay} ariaLabel="Date" footnote={own?.note} onChange={v => v && setForm({
            date: v, error: null, fix: null, fixNote: null,
            ...(structureOn(v, catalog.switchDate) !== structureOn(f.date, catalog.switchDate) ? { ...cleared, notes: '', browsing: null, formKey: (f.formKey ?? 0) + 1 } : {}),
          })} />
        </div>
        {f.type === 'range' ? (
          <>
            <LabeledSelect label="Start" value={String(f.start)} options={times} search onChange={v => setForm({ start: Number(v), error: null, fix: null, fixNote: null })} />
            <LabeledSelect label="End" value={String(f.end)} options={endTimes} search onChange={v => setForm({ end: v === 'now' ? 'now' : Number(v), error: null, fix: null, fixNote: null })} />
          </>
        ) : (
          <label className="flex flex-col gap-[5px] min-w-0">
            <span className="flex items-center min-h-4"><FieldLabel>Duration</FieldLabel></span>
            <input value={f.dur} onChange={e => setForm({ dur: e.target.value, error: null })} placeholder="2h 30m"
              className={INPUT} />
          </label>
        )}
      </div>
      <div role={check.bad ? 'alert' : undefined} className={`-mt-1 text-[12.5px] font-semibold tabular-nums lining-nums ${check.bad ? 'text-[#c8323d]' : 'text-muted'}`}>{check.text}</div>

      {s2 ? (
        // The clock panel's first screen, picking (JobPick): the form, My combinations, Recent and Browse fill the entry.
        <JobPick catalog={catalog} day={f.date} busy={busy} s={f} set={p => setForm({ ...p, auto: {}, error: null })} />
      ) : (
        <>
          <LabeledSelect label={job?.structure === 2 ? 'Project' : 'Job'} value={f.jobcodeId ? String(f.jobcodeId) : ''} options={jobOptions} search placeholder="Search jobs"
            onChange={v => {
              const id = Number(v)
              const j = catalog.jobs.find(x => x.id === id)
              const w = withJob(f.values, id, !!j?.isI7, catalog.defaults, fieldsForJob(catalog.fields, j))
              setForm({ jobcodeId: id, jobPath: j?.path ?? '', values: w.values, auto: w.auto, combo: '', error: null })
            }} />

          <div className="grid grid-cols-2 gap-3">
            {shownFields.map(d => {
              const value = f.values[d.key] ?? ''
              const options: { value: string; label: string; group?: string }[] = optionsOf(d)
              if (value && !d.options.includes(value)) options.unshift({ value, label: value })
              const search = d.key === 'activity' || d.key === 'code'
              return (
                <LabeledSelect key={d.id} label={d.label} value={value} options={options} search={search} auto={!!f.auto[d.key]}
                  placeholder={d.key === 'activity' ? 'Search activities' : 'Choose'}
                  onChange={v => setForm({ values: { ...f.values, [d.key]: v }, auto: { ...f.auto, [d.key]: false }, error: null })} />
              )
            })}
            {job?.structure === 2 && <BillableFromProject billable={job.billable} />}
          </div>

          <label className="flex flex-col gap-[5px]">
            <FieldLabel>Notes</FieldLabel>
            <textarea value={f.notes} onChange={e => setForm({ notes: e.target.value })} rows={2} className={TEXTAREA_PLAIN} />
          </label>
        </>
      )}
      <label className="flex flex-col gap-[5px]">
        <FieldLabel warn>Reason for the change (required)</FieldLabel>
        <textarea value={f.reason} onChange={e => setForm({ reason: e.target.value })} rows={2} placeholder={reasonPh} className={TEXTAREA_WARN} />
      </label>
      <SaveError text={f.error} />

      <div className="flex items-center gap-2 mt-0.5">
        {f.id !== null && (
          <button type="button" onClick={onDelete}
            className="inline-flex items-center gap-[7px] border-0 bg-transparent px-1 py-2 font-(family-name:--font-display) font-extrabold text-[13px] text-[#c8323d]">
            <Icon d={ICON.trash} size={15} />Delete
          </button>
        )}
        <span className="flex-1" />
        <button type="button" onClick={onClose} className={BTN_MODAL_WHITE}>Cancel</button>
        <button type="button" onClick={onSave} disabled={disabled}
          className={`${BTN_FORM_SAVE} disabled:opacity-45 disabled:cursor-not-allowed`}>
          <Icon d={ICON.check} size={14} color={BTN_ICON.navy} width={3} />Save
        </button>
      </div>
    </Modal>
  )
}
