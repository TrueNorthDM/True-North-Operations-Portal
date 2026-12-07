'use client'

/**
 * "Booked elsewhere" (owner, 6 December 2026; silent since 7 December 2026): the review
 * meeting or the 6-month check-in booked outside the portal, so the person already knows.
 * The day and time are kept for the portal's record only, read in the viewer's own zone.
 */

import { useState } from 'react'
import { BTN } from '@/lib/ui/buttons'
import { FIELD_LABEL } from '@/lib/ui/type'
import { CHECKBOX, INPUT } from '@/lib/ui/fields'
import { DateField } from '@/components/ui/DateField'
import { TimeField } from '@/components/ui/TimeField'
import { Segmented } from '@/components/ui/Segmented'
import { Modal } from '@/components/clocky/entries/ui'
import { clockLabel, cityOf, instantOf } from '@/lib/agenda/time'

const TIMES = Array.from({ length: 96 }, (_, i) => i * 15).map(m => ({ value: m, label: clockLabel(m) }))

export function RecordMeeting({ title, who, zone, other, length = true, busy, onClose, onSave }: {
  title: string
  /** The person, by first name. */
  who: string
  zone: string
  /** A second reviewer whose part can share the meeting. */
  other?: string | null
  /** The review meeting has a length; the check-in only a start. */
  length?: boolean
  busy: boolean
  onClose: () => void
  onSave: (v: { startsAt: string; minutes: number; where: string; both: boolean }) => void
}) {
  const [day, setDay] = useState('')
  const [time, setTime] = useState(10 * 60)
  const [minutes, setMinutes] = useState<30 | 45 | 60 | 90>(60)
  const [where, setWhere] = useState('')
  const [both, setBoth] = useState(!!other)
  return (
    <Modal label={title} width={520} gap={14} onClose={onClose}>
      <h2 className="m-0 font-(family-name:--font-display) font-extrabold text-[18px] text-tn-ink">{title}</h2>
      <p className="m-0 text-[13.5px] leading-[1.55] text-[#435066]">You booked it outside the portal, so {who} already knows. Say when it is, for the portal&apos;s record only: nobody is notified.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5"><span className={FIELD_LABEL}>Day</span><DateField value={day} onChange={setDay} ariaLabel="Day" /></label>
        <label className="flex flex-col gap-1.5"><span className={FIELD_LABEL}>Time ({cityOf(zone)} time)</span><TimeField value={time} onChange={setTime} options={TIMES} ariaLabel="Time" className={`${INPUT} w-full`} /></label>
      </div>
      {length && <div className="flex flex-col gap-1.5"><span className={FIELD_LABEL}>Length</span>
        <Segmented label="Length" value={minutes} onChange={setMinutes} options={[{ key: 30, label: '30 min' }, { key: 45, label: '45 min' }, { key: 60, label: '1 hour' }, { key: 90, label: '1h 30m' }]} /></div>}
      <label className="flex flex-col gap-1.5"><span className={FIELD_LABEL}>Where (optional)</span>
        <input value={where} onChange={e => setWhere(e.target.value)} maxLength={120} placeholder="Zoom, Google Meet, a call, the office" className={`${INPUT} w-full`} /></label>
      {other && (
        <label className="flex items-center gap-2.5 text-[13.5px] text-tn-ink cursor-pointer">
          <input type="checkbox" checked={both} onChange={e => setBoth(e.target.checked)} className={CHECKBOX} />
          One meeting with {other} too, for both parts
        </label>
      )}
      <div className="flex justify-end gap-2.5 pt-1">
        <button type="button" className={BTN.white} onClick={onClose}>Cancel</button>
        <button type="button" disabled={busy || !day} className={`${BTN.navy} disabled:opacity-50`}
          onClick={() => onSave({ startsAt: new Date(instantOf(day, time, zone)).toISOString(), minutes, where: where.trim(), both: !!other && both })}>Save the meeting</button>
      </div>
    </Modal>
  )
}
