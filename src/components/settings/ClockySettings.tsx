'use client'

/**
 * Company settings for Clocky part 2 (Company Settings.dc.html):
 *
 *   13A  IntegrationsSettings   Google Calendar: the connection,
 *        what each sends and reads, Test connection, the errors with Try again
 *   13B  InvoiceSettings        numbering, who approves what (timesheets,
 *        invoices, time off and extra hours, reimbursements), Finance, billing
 *        details, payment terms, and how an invoice reads
 *   13C  RemindersSettings      the timesheet reminders, on or off, and the
 *        bell lines part 2 adds
 *   RolloutSettings              North Time rollout: the two waves' start
 *        dates and who is in each (owner, 27 October 2026)
 *
 * Read only below Super Admin ("Read only at the Admin level.").
 */

import { DATE_FIELD_CLASS, INPUT } from '@/lib/ui/fields'
import { useState } from 'react'
import { failText } from '@/lib/ui/action-error'
import Link from 'next/link'
import { DriveCard, type DriveApi } from './DriveCard'
import { useRouter } from 'next/navigation'
import { BTN, BTN_ICON } from '@/lib/ui/buttons'
import { ERROR_TEXT } from '@/lib/ui/feedback'
import type { IntegrationsData, InvoiceSettingsData } from '@/lib/timeclock/company-settings'
import type { ReminderKey } from '@/lib/timeclock/reminder-kinds'
import { REMINDERS } from '@/lib/timeclock/reminder-kinds'
import { docNumber } from '@/lib/timeclock/doc-number'
import type { RolloutData } from '@/lib/timeclock/waves-data'
import { startDayLabel } from '@/lib/timeclock/waves'
import { InvoiceDoc } from '@/components/clocky/invoices/InvoiceDoc'
import { openDrawer } from '@/components/NotificationButton'
import { FieldLabel, Icon, Modal, MODAL_TITLE, TEXTAREA_PLAIN, Toast, type ToastState } from '@/components/clocky/entries/ui'
import { DateField } from '@/components/ui/DateField'
import { Select } from '@/components/ui/Select'
import { FIELD_LABEL, CARD } from '@/lib/ui/type'
import { Pill, pillClass } from '@/components/ui/Pill'

type Done = { ok: true; toast: string } | { ok: false; error: string }
// The portal's buttons (lib/ui/buttons.ts): the small white in rows and cards, the navy to save.
const BTN_W = `${BTN.smallWhite} disabled:opacity-50`
const BTN_N = `${BTN.navy} disabled:opacity-50`
const LABEL = FIELD_LABEL
const REFRESH = 'M21 12a9 9 0 1 1-3-6.7M21 4v5h-5'

function useToast() {
  const [toast, setToast] = useState<ToastState | null>(null)
  const say = (t: ToastState) => { setToast(t); setTimeout(() => setToast(null), 4200) }
  return [toast, say] as const
}

function ReadOnly() {
  return <span className="self-start text-[12px] text-[#5b6b82] bg-[var(--chip-neutral-bg)] rounded-full px-[11px] py-[5px]">Read only at the Admin level. Super Admins change company settings.</span>
}

// ── 13A ─────────────────────────────────────────────────────────────────────

export interface IntegrationsApi {
  saveGoogle(i: { serviceAccount?: string; teamCalendarId: string }): Promise<Done>
  removeGoogle(): Promise<Done>
  testGoogle(): Promise<Done>
  retryIntegrationJob(i: { id: number }): Promise<Done>
  saveGoogleApp(i: { clientId: string; clientSecret?: string; pickerKey?: string }): Promise<Done>
  removeGoogleApp(): Promise<Done>
  saveZoomApp?(i: { clientId: string; clientSecret?: string }): Promise<Done>
  removeZoomApp?(): Promise<Done>
  drivePicker?: DriveApi['drivePicker']; saveDriveFolder?: DriveApi['saveDriveFolder']; testDrive?: DriveApi['testDrive']
  retryDriveCopy?: DriveApi['retryDriveCopy']; copyDriveNow?: DriveApi['copyDriveNow']
}

export function IntegrationsSettings({ data, canEdit, api }: { data: IntegrationsData; canEdit: boolean; api: IntegrationsApi }) {
  const router = useRouter()
  const [toast, say] = useToast()
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState<'google' | 'app' | 'zoom' | null>(null)
  const [team, setTeam] = useState(data.google.teamCalendarId)
  const run = async (p: Promise<Done>, after?: () => void) => {
    setBusy(true)
    try {
      const r = await p
      say(r.ok ? { text: r.toast } : { text: r.error, error: true })
      if (r.ok) { after?.(); router.refresh() }
    } catch (e) {
      say({ text: failText(e), error: true })
    } finally {
      setBusy(false)
    }
  }
  const cards = [
    { key: 'google' as const, mark: 'G', icBg: '#eaf4f4', icFg: '#1E7D7F', name: data.google.viaOffice ? 'Team calendar (Google)' : 'Google Calendar', on: data.google.connected, onLabel: 'Connected', d: data.google },
  ]
  return (
    <div className="flex flex-col gap-[18px]">
      {!canEdit && <ReadOnly />}
      {cards.map(g => (
        <div key={g.key} className={`${CARD} px-[22px] py-5 flex flex-col gap-4`}>
          <div className="flex items-center gap-3.5 flex-wrap">
            <span className="w-11 h-11 rounded-[12px] flex items-center justify-center font-(family-name:--font-display) font-black text-[18px] flex-none" style={{ background: g.icBg, color: g.icFg }}>{g.mark}</span>
            <div className="flex-1 min-w-[200px] flex flex-col gap-[3px]">
              <div className="flex items-center gap-2.5">
                <span className="font-(family-name:--font-display) font-extrabold text-[17px] text-tn-ink leading-[normal]">{g.name}</span>
                <span className={pillClass(g.on ? 'green' : 'gray')}>{g.on ? g.onLabel : 'Not connected'}</span>
              </div>
              <span className="text-[12.5px] text-muted">{g.d.who}</span>
            </div>
            {g.key === 'google' && data.google.viaOffice && (
              <Link href="/agenda/settings" className={BTN_W}>Agenda settings</Link>
            )}
            {g.key === 'google' && !data.google.viaOffice && data.google.saved && (
              <button type="button" disabled={busy} onClick={() => void run(api.testGoogle())} className={BTN_W}>
                <Icon d={REFRESH} size={14} color={BTN_ICON.white} width={2.2} />Test connection
              </button>
            )}
            {canEdit && data.google.saved && (
              <button type="button" disabled={busy} onClick={() => setModal(g.key)} className={BTN_W}>
                {data.google.saved ? 'Replace key' : 'Connect'}
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {g.d.facts.map(f => (
              <div key={f.k} className="bg-subtle rounded-[12px] px-[13px] py-[11px] flex flex-col gap-1">
                <span className={FIELD_LABEL}>{f.k}</span>
                <span className="text-[13px] text-tn-ink font-semibold leading-[1.45]">{f.v}</span>
              </div>
            ))}
          </div>
          {g.key === 'google' && !data.google.viaOffice && data.google.saved && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="flex flex-col gap-[5px]">
                <span className={LABEL}>Team calendar</span>
                <input value={team} onChange={e => setTeam(e.target.value)} disabled={!canEdit} placeholder="c_xxx@group.calendar.google.com" className={`${INPUT} font-mono`} />
                <span className="text-[11.5px] text-muted">The calendar the team already uses. The portal adds PTO to it.</span>
              </label>
              {canEdit && team !== data.google.teamCalendarId && (
                <div className="md:col-span-2 flex justify-end">
                  <button type="button" disabled={busy} onClick={() => void run(api.saveGoogle({ teamCalendarId: team }))} className={BTN_N}>
                    <Icon d="M5 12l5 5 9-10" size={14} color={BTN_ICON.navy} width={3} />Save the calendar
                  </button>
                </div>
              )}
            </div>
          )}
          {g.d.errors.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className={LABEL}>Errors</span>
              <div className="border border-[var(--panel-border)] rounded-[12px] overflow-hidden">
                {g.d.errors.map(e => (
                  // On a phone: when and the button on one line, then what it was, then the error.
                  <div key={e.id} className={`grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[150px_110px_minmax(0,1fr)_120px] gap-x-2.5 gap-y-1 md:gap-y-2.5 items-center px-3.5 py-2.5 border-b border-[var(--row-rule)] text-[12.5px] ${e.failed ? 'bg-[#fdeeef]' : 'bg-white'}`}>
                    <span className="text-tn-ink font-semibold">{e.when}</span>
                    <span className="max-md:col-span-2 max-md:row-start-2 text-foreground">{e.what}</span>
                    <span className={`max-md:col-span-2 max-md:row-start-3 leading-[1.45] ${e.failed ? 'text-[#c8323d]' : 'text-foreground'}`}>{e.text}</span>
                    <span className="max-md:col-start-2 max-md:row-start-1 justify-self-end text-right">
                      {e.failed && canEdit && <button type="button" disabled={busy} onClick={() => void run(api.retryIntegrationJob({ id: e.id }))} className={BTN.smallNavy}>Try again</button>}
                      {e.doneText && <span className="text-[11.5px] font-bold text-[#0d7a4f]">{e.doneText}</span>}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ))}
      <GoogleAppCard app={data.googleApp} canEdit={canEdit} busy={busy} onEdit={() => setModal('app')} />
      {data.zoomApp && <ZoomAppCard app={data.zoomApp} canEdit={canEdit && !!api.saveZoomApp} busy={busy} onEdit={() => setModal('zoom')} />}
      <DriveCard data={data.drive} canEdit={canEdit} say={say}
        api={api.drivePicker && api.saveDriveFolder && api.testDrive ? { drivePicker: api.drivePicker, saveDriveFolder: api.saveDriveFolder, testDrive: api.testDrive, retryDriveCopy: api.retryDriveCopy, copyDriveNow: api.copyDriveNow } : undefined} />
      {modal === 'app' && <GoogleAppDialog app={data.googleApp} busy={busy} onClose={() => setModal(null)}
        onSave={v => void run(api.saveGoogleApp(v), () => setModal(null))} onRemove={() => void run(api.removeGoogleApp(), () => setModal(null))} />}
      {modal === 'zoom' && data.zoomApp && api.saveZoomApp && <ZoomAppDialog app={data.zoomApp} busy={busy} onClose={() => setModal(null)}
        onSave={v => void run(api.saveZoomApp!(v), () => setModal(null))} onRemove={() => { if (api.removeZoomApp) void run(api.removeZoomApp(), () => setModal(null)) }} />}
      {modal === 'google' && <SecretDialog title="Google service account key" hint="The JSON key of a Google Cloud service account. Share the team calendar with its address, so the portal can change events on it."
        placeholder='{"type": "service_account", ...}' multiline canRemove={data.google.saved} busy={busy} onClose={() => setModal(null)}
        onSave={v => void run(api.saveGoogle({ serviceAccount: v, teamCalendarId: team }), () => setModal(null))} onRemove={() => void run(api.removeGoogle(), () => setModal(null))} />}
      <Toast toast={toast} />
    </div>
  )
}

/** The portal's own Google app: Agenda's Google sign-in (Connect a Google account) runs on it. */
function GoogleAppCard({ app, canEdit, busy, onEdit }: { app: IntegrationsData['googleApp']; canEdit: boolean; busy: boolean; onEdit: () => void }) {
  const facts = [
    { k: 'Client ID', v: app.clientId || 'Not saved' },
    { k: 'Client secret', v: app.secretEnd ? `Saved, ends in ${app.secretEnd}` : 'Not saved' },
    { k: 'Picker key', v: app.pickerEnd ? `Saved, ends in ${app.pickerEnd}` : 'Not saved (only to pick Drive files)' },
  ]
  return (
    <div className={`${CARD} px-[22px] py-5 flex flex-col gap-4`}>
      <div className="flex items-center gap-3.5 flex-wrap">
        <span className="w-11 h-11 rounded-[12px] flex items-center justify-center font-(family-name:--font-display) font-black text-[18px] flex-none bg-[#eaf4f4] text-[#1E7D7F]">G</span>
        <div className="flex-1 min-w-[200px] flex flex-col gap-[3px]">
          <div className="flex items-center gap-2.5">
            <span className="font-(family-name:--font-display) font-extrabold text-[17px] text-tn-ink leading-[normal]">Google sign-in</span>
            <span className={pillClass(app.saved ? 'green' : 'amber')}>{app.saved ? 'Set up' : 'Not set up'}</span>
          </div>
          <span className="text-[12.5px] text-muted">{app.who}</span>
        </div>
        {canEdit && <button type="button" disabled={busy} onClick={onEdit} className={BTN_W}>{app.saved ? 'Change keys' : 'Set up'}</button>}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {facts.map(f => (
          <div key={f.k} className="bg-subtle rounded-[12px] px-[13px] py-[11px] flex flex-col gap-1 min-w-0">
            <span className={FIELD_LABEL}>{f.k}</span>
            <span className="text-[13px] text-tn-ink font-semibold leading-[1.45] break-all">{f.v}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** The portal's Zoom app: Connect Zoom in Agenda settings runs on it (owner, 12 November 2026). */
function ZoomAppCard({ app, canEdit, busy, onEdit }: { app: NonNullable<IntegrationsData['zoomApp']>; canEdit: boolean; busy: boolean; onEdit: () => void }) {
  const facts = [
    { k: 'Client ID', v: app.clientId || 'Not saved' },
    { k: 'Client secret', v: app.secretEnd ? `Saved, ends in ${app.secretEnd}` : 'Not saved' },
    { k: 'Redirect URL to allow in Zoom', v: app.redirect },
  ]
  return (
    <div className={`${CARD} px-[22px] py-5 flex flex-col gap-4`}>
      <div className="flex items-center gap-3.5 flex-wrap">
        <span className="w-11 h-11 rounded-[12px] flex items-center justify-center font-(family-name:--font-display) font-black text-[18px] flex-none bg-[#e8f1ff] text-[#1f6fd6]">Z</span>
        <div className="flex-1 min-w-[200px] flex flex-col gap-[3px]">
          <div className="flex items-center gap-2.5">
            <span className="font-(family-name:--font-display) font-extrabold text-[17px] text-tn-ink leading-[normal]">Zoom</span>
            <span className={pillClass(app.saved ? 'green' : 'amber')}>{app.saved ? 'Set up' : 'Not set up'}</span>
          </div>
          <span className="text-[12.5px] text-muted">{app.who}</span>
        </div>
        {canEdit && <button type="button" disabled={busy} onClick={onEdit} className={BTN_W}>{app.saved ? 'Change keys' : 'Set up'}</button>}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {facts.map(f => (
          <div key={f.k} className="bg-subtle rounded-[12px] px-[13px] py-[11px] flex flex-col gap-1 min-w-0">
            <span className={FIELD_LABEL}>{f.k}</span>
            <span className="text-[13px] text-tn-ink font-semibold leading-[1.45] break-all">{f.v}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function ZoomAppDialog({ app, busy, onClose, onSave, onRemove }: {
  app: NonNullable<IntegrationsData['zoomApp']>; busy: boolean; onClose: () => void
  onSave: (v: { clientId: string; clientSecret: string }) => void; onRemove: () => void
}) {
  const [clientId, setClientId] = useState(app.clientId)
  const [clientSecret, setSecret] = useState('')
  const ready = !!clientId.trim() && (app.saved || !!clientSecret.trim())
  return (
    <Modal label="Zoom" width={520} onClose={onClose}>
      <h2 className={MODAL_TITLE}>Zoom</h2>
      <p className="m-0 text-[13px] text-foreground leading-[1.55]">From the Zoom App Marketplace, in True North&apos;s Zoom account: the portal&apos;s General app (user-managed), App Credentials. In the app, allow the redirect URL shown on the card.{app.saved ? ' Leave the secret blank to keep the one saved.' : ''}</p>
      <label className="flex flex-col gap-[5px]">
        <FieldLabel>Client ID</FieldLabel>
        <input value={clientId} onChange={e => setClientId(e.target.value)} spellCheck={false} autoComplete="off" className={`${INPUT} font-mono`} />
      </label>
      <label className="flex flex-col gap-[5px]">
        <FieldLabel>Client secret</FieldLabel>
        <input value={clientSecret} onChange={e => setSecret(e.target.value)} type="password" placeholder={app.secretEnd ? `Saved, ends in ${app.secretEnd}` : ''} autoComplete="off" className={`${INPUT} font-mono`} />
      </label>
      <div className="text-[12px] text-muted">The secret is kept on the server only, never shown again and never sent to a browser.</div>
      <div className="flex justify-end gap-2 items-center">
        {app.saved && <button type="button" disabled={busy} onClick={onRemove} className={`${BTN.whiteDanger} mr-auto`}>Remove</button>}
        <button type="button" onClick={onClose} className={BTN.white}>Cancel</button>
        <button type="button" disabled={!ready || busy} onClick={() => onSave({ clientId: clientId.trim(), clientSecret: clientSecret.trim() })} className={BTN_N}><Icon d="M5 12l5 5 9-10" size={14} color={BTN_ICON.navy} width={3} />Save</button>
      </div>
    </Modal>
  )
}

function GoogleAppDialog({ app, busy, onClose, onSave, onRemove }: {
  app: IntegrationsData['googleApp']; busy: boolean; onClose: () => void
  onSave: (v: { clientId: string; clientSecret: string; pickerKey: string }) => void; onRemove: () => void
}) {
  const [clientId, setClientId] = useState(app.clientId)
  const [clientSecret, setSecret] = useState('')
  const [pickerKey, setPicker] = useState('')
  const ready = !!clientId.trim() && (app.saved || !!clientSecret.trim())
  return (
    <Modal label="Google sign-in" width={520} onClose={onClose}>
      <h2 className={MODAL_TITLE}>Google sign-in</h2>
      <p className="m-0 text-[13px] text-foreground leading-[1.55]">From the Google Cloud project &quot;True North Operations Portal&quot;: Google Auth Platform &gt; Clients &gt; Portal web, and the Picker key under Credentials.{app.saved ? ' Leave a secret blank to keep the one saved.' : ''}</p>
      <label className="flex flex-col gap-[5px]">
        <FieldLabel>Client ID</FieldLabel>
        <input value={clientId} onChange={e => setClientId(e.target.value)} placeholder="000000000000-xxxx.apps.googleusercontent.com" spellCheck={false} autoComplete="off" className={`${INPUT} font-mono`} />
      </label>
      <label className="flex flex-col gap-[5px]">
        <FieldLabel>Client secret</FieldLabel>
        <input value={clientSecret} onChange={e => setSecret(e.target.value)} type="password" placeholder={app.secretEnd ? `Saved, ends in ${app.secretEnd}` : 'GOCSPX-...'} autoComplete="off" className={`${INPUT} font-mono`} />
      </label>
      <label className="flex flex-col gap-[5px]">
        <FieldLabel>Picker API key</FieldLabel>
        <input value={pickerKey} onChange={e => setPicker(e.target.value)} type="password" placeholder={app.pickerEnd ? `Saved, ends in ${app.pickerEnd}` : 'AIza...'} autoComplete="off" className={`${INPUT} font-mono`} />
      </label>
      <div className="text-[12px] text-muted">The secret and the key are kept on the server only, never shown again and never sent to a browser.</div>
      <div className="flex justify-end gap-2 items-center">
        {app.saved && <button type="button" disabled={busy} onClick={onRemove} className={`${BTN.whiteDanger} mr-auto`}>Remove</button>}
        <button type="button" onClick={onClose} className={BTN.white}>Cancel</button>
        <button type="button" disabled={!ready || busy} onClick={() => onSave({ clientId: clientId.trim(), clientSecret: clientSecret.trim(), pickerKey: pickerKey.trim() })} className={BTN_N}><Icon d="M5 12l5 5 9-10" size={14} color={BTN_ICON.navy} width={3} />Save</button>
      </div>
    </Modal>
  )
}

function SecretDialog({ title, hint, placeholder, multiline, canRemove, busy, onClose, onSave, onRemove }: {
  title: string; hint: string; placeholder: string; multiline: boolean; canRemove: boolean; busy: boolean
  onClose: () => void; onSave: (v: string) => void; onRemove: () => void
}) {
  const [v, setV] = useState('')
  return (
    <Modal label={title} width={480} onClose={onClose}>
      <h2 className={MODAL_TITLE}>{title}</h2>
      <p className="m-0 text-[13px] text-foreground leading-[1.55]">{hint}</p>
      <label className="flex flex-col gap-[5px]">
        <FieldLabel>{multiline ? 'Key' : 'Token'}</FieldLabel>
        {multiline
          ? <textarea value={v} onChange={e => setV(e.target.value)} rows={6} placeholder={placeholder} spellCheck={false} autoComplete="off" className={`${TEXTAREA_PLAIN} font-mono !text-[12px]`} />
          : <input value={v} onChange={e => setV(e.target.value)} type="password" placeholder={placeholder} autoComplete="off" className={`${INPUT} font-mono`} />}
      </label>
      <div className="text-[12px] text-muted">Kept on the server only, never shown again and never sent to a browser.</div>
      <div className="flex justify-end gap-2 items-center">
        {canRemove && <button type="button" disabled={busy} onClick={onRemove} className={`${BTN.whiteDanger} mr-auto`}>Remove</button>}
        <button type="button" onClick={onClose} className={BTN.white}>Cancel</button>
        <button type="button" disabled={!v.trim() || busy} onClick={() => onSave(v.trim())} className={BTN_N}><Icon d="M5 12l5 5 9-10" size={14} color={BTN_ICON.navy} width={3} />Save</button>
      </div>
    </Modal>
  )
}

// ── 13B ─────────────────────────────────────────────────────────────────────

/**
 * A list of people chosen here (Finance, the Reimbursements list): Remove
 * while more than one stays, a searchable Select to add someone. Each change
 * saves at once, with its toast.
 */
function PeopleEditor({ list, options, add, canEdit, save }: {
  list: { id: string; name: string }[]
  options: { value: string; label: string }[]
  /** The Select's placeholder: "Add a person to Finance". */
  add: string
  canEdit: boolean
  save: (i: { personIds: string[] }) => Promise<Done>
}) {
  const router = useRouter()
  const [toast, say] = useToast()
  const [busy, setBusy] = useState(false)
  const ids = list.map(f => f.id)
  const change = async (next: string[]) => {
    setBusy(true)
    try {
      const r = await save({ personIds: next })
      say(r.ok ? { text: r.toast } : { text: r.error, error: true })
      if (r.ok) router.refresh()
    } catch (e) {
      say({ text: failText(e), error: true })
    } finally {
      setBusy(false)
    }
  }
  const left = options.filter(p => !ids.includes(p.value))
  return (
    <>
      {list.map((f, i) => (
        <div key={f.id} className={`flex justify-between items-center gap-3 text-[13px] ${i < list.length - 1 ? 'border-b border-[var(--row-rule)] pb-[7px]' : ''}`}>
          <span className="text-tn-ink font-bold">{f.name}</span>
          {canEdit && list.length > 1 && (
            <button type="button" disabled={busy} onClick={() => void change(ids.filter(x => x !== f.id))} className={BTN.link}>Remove</button>
          )}
        </div>
      ))}
      {canEdit && left.length > 0 && (
        <Select value="" onChange={v => v && void change([...ids, v])} options={left} placeholder={add} searchable fullWidth ariaLabel={add} disabled={busy} className={INPUT} />
      )}
      <Toast toast={toast} />
    </>
  )
}

/**
 * Finance (owner, 31 October 2026): who marks invoices and reimbursement
 * documents paid. Each change saves at once; at least one person stays.
 */
function FinancePeople({ data, canEdit, save }: { data: InvoiceSettingsData; canEdit: boolean; save: (i: { personIds: string[] }) => Promise<Done> }) {
  return (
    <div className={`${CARD} px-[22px] py-5 flex flex-col gap-2`}>
      <span className={LABEL}>Finance: who marks invoices paid</span>
      {data.finance.length === 0 && <span className={`text-[13px] ${ERROR_TEXT}`}>Nobody yet: no one can mark invoices or reimbursement documents paid.</span>}
      <PeopleEditor list={data.finance} options={data.people} add="Add a person to Finance" canEdit={canEdit} save={save} />
      <span className="text-[12px] text-muted leading-[1.5]">Finance pays approved invoices and reimbursement documents outside Rippling and marks them paid. Admins and Super Admins who are not Finance see what waits, but do not mark it paid.</span>
    </div>
  )
}

/**
 * "Send an invoice" (migration 147, forms mockup v3 section 1): the invoice
 * form's one public link (the same for good), with Copy, and the deliverable rates for everyone. A person's own rates are
 * in Rates & Costs.
 */
function SendInvoiceCard({ data, canEdit, saveRates }: { data: InvoiceSettingsData; canEdit: boolean; saveRates: (i: { pageRate: string; assetRate: string }) => Promise<Done> }) {
  const router = useRouter()
  const [toast, say] = useToast()
  const [busy, setBusy] = useState(false)
  const [rates, setRates] = useState({ pageRate: data.form.pageRate.toFixed(2), assetRate: data.form.assetRate.toFixed(2) })
  const run = async (go: () => Promise<Done>) => {
    setBusy(true)
    try {
      const r = await go()
      say(r.ok ? { text: r.toast } : { text: r.error, error: true })
      if (r.ok) router.refresh()
    } catch (e) {
      say({ text: failText(e), error: true })
    } finally {
      setBusy(false)
    }
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(data.form.link); say({ text: 'Copied the link.' }) } catch { say({ text: 'Could not copy. Select the link and copy it.', error: true }) }
  }
  const rate = (k: 'pageRate' | 'assetRate', label: string) => (
    <label className="flex items-center justify-between gap-3 border-t border-[var(--row-rule)] pt-2.5 text-[13px]">
      <span className="text-foreground">{label}</span>
      <span className="flex items-center gap-1.5"><span className="text-[12px] text-muted">$</span>
        <input value={rates[k]} onChange={e => setRates(x => ({ ...x, [k]: e.target.value }))} disabled={!canEdit} inputMode="decimal" aria-label={label} className={`${INPUT} w-[110px] text-right tabular-nums lining-nums font-semibold`} />
      </span>
    </label>
  )
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,.7fr)] gap-4 items-start">
      <div className={`${CARD} px-[22px] py-5 flex flex-col gap-2.5`}>
        <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink inline-flex items-center gap-2">Send an invoice<Pill tone="blue" text="New" /></span>
        <div className="flex gap-2 items-center flex-wrap">
          <code className="flex-1 min-w-[200px] bg-subtle rounded-[10px] px-3 py-[9px] font-mono text-[12px] text-tn-ink break-all">{data.form.link}</code>
          <button type="button" onClick={() => void copy()} className={BTN.smallWhite}>Copy</button>
        </div>
        <span className="text-[12px] text-muted leading-[1.5]">Anyone with the link can open the form, so share it only with the people who send invoices. They confirm their email with a code before they can send anything.</span>
      </div>
      <div className={`${CARD} px-[22px] py-5 flex flex-col gap-2.5`}>
        <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">Deliverable rates</span>
        {rate('pageRate', 'A translated page')}
        {rate('assetRate', 'A translated design asset')}
        <span className="text-[12px] text-muted leading-[1.5]">For everyone. A person with their own rates has them in Rates &amp; Costs.</span>
        {canEdit && <div className="flex justify-end"><button type="button" disabled={busy} onClick={() => void run(() => saveRates(rates))} className={`${BTN.navy} disabled:opacity-50`}><Icon d="M5 12l5 5 9-10" size={14} color={BTN_ICON.navy} width={3} />Save rates</button></div>}
      </div>
      <Toast toast={toast} />
    </div>
  )
}

// Who approves what: one block a kind, in the order work flows (owner, 1 November 2026).
const CLOCK = 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2'
const DOC = 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6'
const CASE = 'M4 7h16v12H4zM8 7V5h8v2M4 12h16'
const RECEIPT = 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6'
const RULE = 'bg-subtle rounded-[10px] px-3 py-[9px] text-[13px] text-tn-ink leading-[1.5]'
const NOTE = 'text-[12px] text-muted leading-[1.5] m-0'
const orNames = (xs: readonly string[]) => (xs.length <= 1 ? xs[0] ?? '' : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`)

function Block({ icon, tint, ink, title, sub, isNew, link, children }: { icon: string; tint: string; ink: string; title: string; sub: string; isNew?: boolean; link?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="border border-[var(--panel-border)] rounded-[12px] px-3.5 py-3 flex flex-col gap-[9px]">
      <div className="flex gap-2.5 items-center flex-wrap">
        <span className="w-[30px] h-[30px] rounded-[9px] inline-flex items-center justify-center flex-none" style={{ background: tint }}><Icon d={icon} size={16} color={ink} width={2.2} /></span>
        <span className="flex-1 min-w-[180px] flex flex-col">
          <span className="font-(family-name:--font-display) font-extrabold text-[14px] text-tn-ink inline-flex items-center gap-2">{title}{isNew && <Pill tone="blue" text="New" />}</span>
          <span className="text-[12px] text-muted">{sub}</span>
        </span>
        {link}
      </div>
      {children}
    </div>
  )
}

/**
 * "Who approves what" (owner, 1 November 2026): who approves each thing, with
 * every name from the settings. Timesheets and invoices keep their rules (the
 * Directory's Reports to, the invoice approvers); time off and extra hours
 * follow the invoice rule for everyone; reimbursements have their own list,
 * edited here.
 */
function WhoApproves({ data, canEdit, saveReimbursers }: { data: InvoiceSettingsData; canEdit: boolean; saveReimbursers: (i: { personIds: string[] }) => Promise<Done> }) {
  const { defaultApprover: def, deputyDirector: deputy, others } = data.routing
  const fallback = def ?? 'the default approver'
  const only = data.reimbursers.length === 1 ? data.reimbursers[0].name : null
  return (
    <div className={`${CARD} px-[22px] py-5 flex flex-col gap-3.5`}>
      <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">Who approves what</span>
      <Block icon={CLOCK} tint="var(--color-tn-teal-soft)" ink="var(--color-tn-teal)" title="Timesheets (hours)" sub="Everyone, employees and contractors"
        link={<Link href="/directory" className={BTN.link}>Open the Directory ›</Link>}>
        <div className={RULE}>Approved by <b>the person each one reports to</b>, set on their Directory page (Work, Reports to). Someone with no Reports to, or whose Reports to cannot open Approvals, goes to <b>{fallback}</b>.</div>
        <p className={NOTE}>{deputy ? `${deputy}'s own timesheet is recorded without approval. ` : ''}To change who approves someone&apos;s hours, change their Reports to.</p>
      </Block>
      <Block icon={DOC} tint="var(--bdg-blue-bg)" ink="var(--color-tn-ink)" title="Invoices" sub="Contractors only. Team Leaders never see invoices.">
        {data.approvers.map((a, i) => (
          <div key={a.name} className={`flex justify-between gap-3 flex-wrap text-[13px] ${i < data.approvers.length - 1 ? 'border-b border-[var(--row-rule)] pb-[7px]' : ''}`}>
            <span className="text-tn-ink font-bold">{a.name}</span><span className="text-foreground text-right">{a.who}</span>
          </div>
        ))}
        <p className={NOTE}>When the same person approves the hours and the invoice, it is one step.</p>
      </Block>
      <Block icon={CASE} tint="var(--bdg-orange-bg)" ink="var(--bdg-orange-fg)" title="Time off and extra hours" sub="Time off (PTO), its cancellation, and extra hours" isNew>
        <div className={RULE}>
          The same rule as invoices, for everyone: {others.length
            ? <><b>{orNames(others)}</b> for the people who report to them, <b>{fallback}</b> for everyone else.</>
            : <><b>{fallback}</b> for everyone.</>}
        </div>
        <p className={NOTE}>Follows the Invoices list above: change it there and this follows. Nobody decides their own: theirs goes to {fallback}.</p>
      </Block>
      <Block icon={RECEIPT} tint="var(--bdg-green-bg)" ink="var(--bdg-green-fg)" title="Reimbursements" sub="Everyone's, employees and contractors" isNew>
        {data.reimbursers.length === 0 && <span className={`text-[13px] ${ERROR_TEXT}`}>Nobody yet: reimbursements go to {fallback}.</span>}
        <PeopleEditor list={data.reimbursers} options={data.approverPeople} add="Add a person who approves reimbursements" canEdit={canEdit} save={saveReimbursers} />
        <p className={NOTE}>
          Each change saves at once. At least one person stays, so a reimbursement never waits for nobody; with more than one, the first to decide closes it. The list offers people who can open Approvals (Admins and Super Admins).
          {only && only !== def ? ` ${only}'s own reimbursements go to ${fallback}.` : ' Nobody decides their own.'}
        </p>
      </Block>
    </div>
  )
}

export function InvoiceSettings({ data, canEdit, save, saveFinance, saveReimbursers, saveFormRates }: { data: InvoiceSettingsData; canEdit: boolean; save: (i: { prefix: string; nextNumber: string; rmbPrefix: string; rctPrefix: string; advPrefix: string; bonPrefix: string; billingName: string; address: string; country: string; email: string; paymentDays: string; mileageRate: string }) => Promise<Done>; saveFinance: (i: { personIds: string[] }) => Promise<Done>; saveReimbursers: (i: { personIds: string[] }) => Promise<Done>; saveFormRates?: (i: { pageRate: string; assetRate: string }) => Promise<Done> }) {
  const router = useRouter()
  const [toast, say] = useToast()
  const [busy, setBusy] = useState(false)
  const [f, setF] = useState({ prefix: data.prefix, nextNumber: data.nextNumber, rmbPrefix: data.rmbPrefix, rctPrefix: data.rctPrefix, advPrefix: data.advPrefix ?? 'ADV', bonPrefix: data.bonPrefix ?? 'BON', billingName: data.billing.name, address: data.billing.address, country: data.billing.country, email: data.billing.email, paymentDays: String(data.paymentDays), mileageRate: String(data.mileageRate) })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF(x => ({ ...x, [k]: e.target.value }))
  const y = data.nextInvoice.split('-')[1]
  const nextInv = docNumber(f.prefix.toUpperCase(), y, Number(f.nextNumber) || 0)
  const nextRmb = `${f.rmbPrefix.toUpperCase()}-${y}-${data.nextRmb.split('-')[2]}`
  const nextRct = `${f.rctPrefix.toUpperCase()}-${y}-${data.nextRct.split('-')[2]}`
  const nextAdv = `${f.advPrefix.toUpperCase()}-${y}-${(data.nextAdv ?? 'ADV-0-001').split('-')[2]}`
  const nextBon = `${f.bonPrefix.toUpperCase()}-${y}-${(data.nextBon ?? 'BON-0-001').split('-')[2]}`
  const due = (() => { const d = new Date(Date.UTC(Number(y), 11, 1)); d.setUTCDate(d.getUTCDate() + (parseInt(f.paymentDays, 10) || 0)); return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}` })()
  const field = (k: keyof typeof f, label: string, num = false) => (
    <label key={k} className="flex flex-col gap-[5px]"><span className={LABEL}>{label}</span><input value={f[k]} onChange={set(k)} disabled={!canEdit} inputMode={num ? (k === 'mileageRate' ? 'decimal' : 'numeric') : undefined} className={`${INPUT} ${num ? 'tabular-nums lining-nums' : ''}`} /></label>
  )
  const submit = async () => {
    setBusy(true)
    try {
      const r = await save(f)
      say(r.ok ? { text: r.toast } : { text: r.error, error: true })
      if (r.ok) router.refresh()
    } catch (e) {
      say({ text: failText(e), error: true })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-col gap-[18px]">
      {!canEdit && <ReadOnly />}
      {/* Who approves what, then Finance, on their own at the top of the tab (owner, 1 November 2026, as in the mockup). */}
      <WhoApproves data={data} canEdit={canEdit} saveReimbursers={saveReimbursers} />
      <FinancePeople data={data} canEdit={canEdit} save={saveFinance} />
      {saveFormRates && <SendInvoiceCard data={data} canEdit={canEdit} saveRates={saveFormRates} />}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,.9fr)] gap-4 items-start">
        <div className={`${CARD} px-[22px] py-5 flex flex-col gap-3.5`}>
          <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">Numbering</span>
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">{field('prefix', 'Prefix')}{field('nextNumber', 'Next number', true)}{field('rmbPrefix', 'Reimbursement prefix')}{field('rctPrefix', 'Receipt prefix')}{field('advPrefix', 'Advance prefix')}{field('bonPrefix', 'Bonus prefix')}</div>
          <div className="text-[12.5px] text-foreground bg-subtle rounded-[10px] px-3 py-2.5 tabular-nums lining-nums">Next invoice: <b className="text-tn-ink">{nextInv}</b> · next reimbursement document: <b className="text-tn-ink">{nextRmb}</b> · next receipt: <b className="text-tn-ink">{nextRct}</b> · next advance: <b className="text-tn-ink">{nextAdv}</b> · next bonus: <b className="text-tn-ink">{nextBon}</b>. The count never restarts: only the year changes ({f.prefix.toUpperCase()}-2026-059, then {f.prefix.toUpperCase()}-2027-060).</div>
          <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink mt-1">True North&apos;s billing details</span>
          {field('billingName', 'Billing name')}{field('address', 'Address')}{field('country', 'Country')}{field('email', 'Billing email')}
          <div className="grid grid-cols-2 gap-3">
            {field('paymentDays', 'Payment terms (days)', true)}
            <div className="flex flex-col gap-[5px]"><span className={LABEL}>Currency</span><div className={`${INPUT} flex items-center bg-subtle text-muted`}>USD</div></div>
          </div>
          <div className="text-[12px] text-muted leading-[1.5]">Every invoice is in USD: contractors ask for their reimbursements in dollars. An employee&apos;s reimbursement in another currency is converted by Finance at the rate of the expense date.</div>
          <div className="grid grid-cols-2 gap-3 items-end">
            {field('mileageRate', 'Mileage rate (per mile, USD)', true)}
            <div className="text-[12px] text-muted leading-[1.5] pb-1">A Mileage reimbursement is the miles times this rate, with no receipt. A request keeps the rate it was sent with.</div>
          </div>
          {canEdit && <div className="flex justify-end"><button type="button" disabled={busy} onClick={() => void submit()} className={BTN_N}><Icon d="M5 12l5 5 9-10" size={14} color={BTN_ICON.navy} width={3} />Save</button></div>}
        </div>
        <div className="flex flex-col gap-2 xl:sticky xl:top-0">
          <span className={LABEL}>How an invoice reads</span>
          {/* The invoice as contractors get it (owner, 25 October 2026): its real design, with example lines and this form's numbers. */}
          <div className="bg-white border border-[var(--panel-border)] rounded-[14px] overflow-hidden shadow-[0_10px_24px_-18px_rgba(1,35,88,.4)]">
            <InvoiceDoc variant="detail" inv={{
              number: nextInv, date: `Dec 1, ${y}`, period: `November ${y}`, due,
              lines: [
                { desc: '2 - i7 Marketing', hrs: '120h 00m', muted: false, rate: '$22.00', amt: '$2,640.00' },
                { desc: '1 - True North', hrs: '20h 00m', muted: false, rate: '$22.00', amt: '$440.00' },
              ],
              reimb: [{ desc: 'Home internet, November', cat: 'Internet', amt: '$35.00' }],
              total: '$3,115.00',
              from: { name: 'The contractor', line: 'Their name and country, from the Directory', email: 'Their email' },
              to: { name: f.billingName, line1: f.address, line2: [f.country, f.email].filter(Boolean).join(' · ') },
              paid: null,
            }} />
          </div>
          <div className="text-[12px] text-muted leading-[1.5]">Example lines. They come from the timesheet (one per client, or the fixed monthly amount) and the approved reimbursements. Nobody types money on an invoice.</div>
        </div>
      </div>
      <Toast toast={toast} />
    </div>
  )
}

// ── 13C ─────────────────────────────────────────────────────────────────────

const LINES: [string, string, string][] = [
  ['Invoices', 'Invoice created (on submit) · approved · returned, with the reason · paid', 'The contractor; approved also to Finance'],
  ['Time off', 'Asked · cancellation asked', "Whoever decides it (Who approves what) and the person's Team Leader"],
  ['Time off', 'Approved, denied or cancelled', 'The person'],
  ['Reimbursements', 'Asked · decided · document ready · paid', 'The Reimbursements list · the person · Finance · the person'],
  ['Extra hours', 'Asked · decided', 'Whoever decides it (Who approves what) · the person'],
  ['Allowance', '90% · over', 'The person; over without approval also to the Team Leader and Super Admins'],
  ['Timesheets', 'The reminders above', 'As set above'],
  ['Agenda', 'Today: a birthday (optional)', 'Everyone who keeps it on'],
]

export function RemindersSettings({ on, canEdit, set }: { on: Record<ReminderKey, boolean>; canEdit: boolean; set: (i: { key: ReminderKey; on: boolean }) => Promise<Done> }) {
  const router = useRouter()
  const [toast, say] = useToast()
  const [state, setState] = useState(on)
  const toggle = async (key: ReminderKey) => {
    const next = !state[key]
    setState(s => ({ ...s, [key]: next }))
    let r: Done
    try {
      r = await set({ key, on: next })
    } catch (e) {
      setState(s => ({ ...s, [key]: !next }))
      say({ text: failText(e), error: true })
      return
    }
    if (!r.ok) { setState(s => ({ ...s, [key]: !next })); say({ text: r.error, error: true }); return }
    say({ text: r.toast })
    router.refresh()
  }
  return (
    <div className="flex flex-col gap-[18px]">
      {!canEdit && <ReadOnly />}
      <div className={`${CARD} overflow-hidden`}>
        <div className="px-[18px] py-3.5 border-b border-[var(--panel-border)] flex items-center justify-between gap-2.5 flex-wrap">
          <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">Timesheet reminders</span>
          {/* The bell's Tools tab, where these lines land (Company Settings.dc.html 13C). */}
          <button type="button" onClick={() => openDrawer('bell', 'tools')} className={BTN.smallWhite}>
            <Icon d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" size={14} color="#1E9E6A" width={2.2} />See them in the bell
          </button>
        </div>
        {REMINDERS.map(r => (
          // On a phone: the line and its switch on top, who and when under it, one each.
          <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_60px] gap-x-3.5 gap-y-1 md:gap-y-3.5 items-center px-[18px] py-3.5 border-b border-[var(--row-rule)]" style={{ opacity: state[r.key] ? 1 : 0.5 }}>
            <div className="flex gap-2.5 items-start min-w-0">
              <span className="w-[30px] h-[30px] rounded-[9px] bg-[var(--warn-bg)] text-[#8a6d1a] flex items-center justify-center flex-none"><Icon d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" size={15} /></span>
              <span className="text-[13.5px] text-tn-ink font-bold leading-[1.4]">&quot;{r.text}&quot;</span>
            </div>
            <span className="max-md:col-span-2 max-md:row-start-2 max-md:pl-10 text-[12.5px] text-foreground leading-[1.45]">{r.who}</span>
            <span className="max-md:col-span-2 max-md:row-start-3 max-md:pl-10 text-[12.5px] text-muted md:text-foreground leading-[1.45]">{r.when}</span>
            <button type="button" role="switch" aria-checked={state[r.key]} aria-label={r.text} disabled={!canEdit} onClick={() => void toggle(r.key)}
              className="max-md:col-start-2 max-md:row-start-1 justify-self-end w-9 h-5 border-0 rounded-full relative cursor-pointer p-0 disabled:cursor-default" style={{ background: state[r.key] ? '#1E7D7F' : '#cbd2da' }}>
              <span className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow-[0_1px_3px_rgba(1,35,88,.3)]" style={{ left: state[r.key] ? 18 : 2 }} />
            </button>
          </div>
        ))}
      </div>
      <div className={`${CARD} overflow-hidden`}>
        <div className="px-[18px] py-3.5 border-b border-[var(--panel-border)] flex flex-col gap-[3px]">
          <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">New bell lines</span>
          <span className="text-[12.5px] text-muted">Bell only. The one email North Time sends is still &quot;Your clock stopped&quot;.</span>
        </div>
        {/* On a phone each line is a short block: the area, the line, who it goes to. */}
        <div className={`hidden md:grid grid-cols-[150px_minmax(0,1.4fr)_minmax(0,1fr)] bg-subtle border-b border-[var(--panel-border)] ${LABEL}`}><div className="px-[18px] py-[9px]">Area</div><div className="px-3 py-[9px]">Line</div><div className="px-3 py-[9px]">Goes to</div></div>
        {LINES.map(([area, line, to]) => (
          <div key={`${area}${line}`} className="grid grid-cols-1 md:grid-cols-[150px_minmax(0,1.4fr)_minmax(0,1fr)] items-center border-b border-[var(--row-rule)] text-[12.5px] max-md:px-[18px] max-md:py-2.5 max-md:gap-0.5">
            <div className="md:px-[18px] md:py-[9px] text-tn-teal font-(family-name:--font-display) font-extrabold">{area}</div>
            <div className="md:px-3 md:py-[9px] text-tn-ink font-semibold leading-[1.45]">{line}</div>
            <div className={`md:px-3 md:py-[9px] leading-[1.45] ${/red/.test(to) ? 'text-[#c8323d]' : 'text-foreground'}`}>{to}</div>
          </div>
        ))}
      </div>
      <Toast toast={toast} />
    </div>
  )
}

// ── North Time rollout ──────────────────────────────────────────────────────

/**
 * North Time open (owner, 29 October 2026, migration 132): one switch, a Super
 * Admin's only, with a confirmation in the page. While closed nobody records
 * hours in North Time and its scheduled jobs do nothing.
 */
/** What one open/closed switch says (North Time, the new Agenda): off and on, the question before each, who may change it. */
interface SwitchCopy { name: string; label: string; on: string; off: string; askOpen: string; askClose: string; who: string }

function OpenSwitch({ open, canChange, set, copy }: { open: boolean; canChange: boolean; set: (i: { open: boolean }) => Promise<Done>; copy: SwitchCopy }) {
  const router = useRouter()
  const [toast, say] = useToast()
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const confirm = async () => {
    setBusy(true)
    try {
      const r = await set({ open: !open })
      say(r.ok ? { text: r.toast } : { text: r.error, error: true })
      if (r.ok) { setAsking(false); router.refresh() }
    } catch (e) {
      say({ text: failText(e), error: true })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={`${CARD} px-[22px] py-5 flex flex-col gap-3.5`}>
      <div className="flex items-start gap-3">
        <span className="flex-1 min-w-0 flex flex-col gap-[3px]">
          <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">{copy.name} {open ? 'is open' : 'is closed'}</span>
          <span className="text-[12.5px] text-foreground leading-[1.55]">{open ? copy.on : copy.off}</span>
        </span>
        <button type="button" role="switch" aria-checked={open} aria-label={copy.label} disabled={!canChange || busy || asking} onClick={() => setAsking(true)}
          className="flex-none w-9 h-5 border-0 rounded-full relative cursor-pointer p-0 disabled:cursor-default" style={{ background: open ? '#1E7D7F' : '#cbd2da' }}>
          <span className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow-[0_1px_3px_rgba(1,35,88,.3)]" style={{ left: open ? 18 : 2 }} />
        </button>
      </div>
      {!canChange && <span className="text-[12px] text-muted">{copy.who}</span>}
      {asking && (
        <div role="alert" className="text-[13px] text-[#8a6d1a] bg-[var(--warn-bg)] rounded-[12px] px-4 py-3 leading-[1.5] flex flex-col gap-3">
          <span>{open ? copy.askClose : copy.askOpen}</span>
          <div className="flex gap-2 justify-end flex-wrap">
            <button type="button" disabled={busy} onClick={() => setAsking(false)} className={`${BTN.white} disabled:opacity-50`}>Cancel</button>
            <button type="button" disabled={busy} onClick={() => void confirm()} className={BTN_N}>{open ? `Close ${copy.name}` : `Open ${copy.name}`}</button>
          </div>
        </div>
      )}
      <Toast toast={toast} />
    </div>
  )
}

export function NorthTimeOpenSwitch({ open, canChange, set }: { open: boolean; canChange: boolean; set: (i: { open: boolean }) => Promise<Done> }) {
  return <OpenSwitch open={open} canChange={canChange} set={set} copy={{
    name: 'North Time', label: 'North Time open', who: 'Only a Super Admin opens or closes North Time.',
    on: 'People record their hours in North Time from their start date (the waves below).',
    off: 'Nobody records hours in North Time, Super Admins included: no clock, no Add time, no requests or approvals, and its scheduled jobs do nothing. The TSheets import keeps taking every entry, and the reports and settings work as usual.',
    askClose: 'Close North Time? Nobody will be able to record or decide hours in it until it is opened again.',
    askOpen: 'Open North Time? From each person\'s start date they record their hours here, and its scheduled jobs (reminders, invoices on the 1st, the clock\'s safety net) start running.',
  }} />
}

/** The new Agenda with Google Calendar (migration 134): off in production until the owner opens it. */
export function AgendaGoogleSwitch({ open, canChange, set }: { open: boolean; canChange: boolean; set: (i: { open: boolean }) => Promise<Done> }) {
  return <OpenSwitch open={open} canChange={canChange} set={set} copy={{
    name: 'The new Agenda', label: 'New Agenda open', who: 'Only a Super Admin opens or closes the new Agenda.',
    on: 'Everyone has the new Agenda: events in a side drawer, Find a time, Agenda settings with Google accounts, working hours and booking links.',
    off: 'The Agenda works as before: the New event window, no Agenda settings, no Find a time and no booking links.',
    askClose: 'Close the new Agenda? Everyone goes back to the Agenda as it was; what was saved in the new one stays for when it opens again.',
    askOpen: 'Open the new Agenda? Everyone sees the new event drawer, Find a time and Agenda settings, and booking links start working.',
  }} />
}


export interface RolloutApi {
  saveRolloutDates(i: { wave1: string; wave2: string }): Promise<Done>
  /** 1 or 2, 0 for No wave, null to follow their level again. */
  moveToWave(i: { personId: string; wave: 1 | 2 | 0 | null }): Promise<Done>
}

/**
 * The two waves (owner, 27 October 2026): wave 1 is everyone at Team Leader
 * level or above, plus anyone added by hand; wave 2 is everyone else. Each
 * starts on its own day; until a day is set nothing changes for its people.
 * No wave (owner, 5 November 2026, migration 154) is only by hand: people it
 * is not yet known whether they will use North Time, with no start date.
 */
export function RolloutSettings({ data, canEdit, api, skippedHref }: { data: RolloutData; canEdit: boolean; api: RolloutApi; skippedHref: string }) {
  const router = useRouter()
  const [toast, say] = useToast()
  const [busy, setBusy] = useState(false)
  const [d1, setD1] = useState(data.dates[1] ?? '')
  const [d2, setD2] = useState(data.dates[2] ?? '')
  const run = async (p: () => Promise<Done>) => {
    setBusy(true)
    try {
      const r = await p()
      say(r.ok ? { text: r.toast } : { text: r.error, error: true })
      if (r.ok) router.refresh()
    } catch (e) {
      say({ text: failText(e), error: true })
    } finally {
      setBusy(false)
    }
  }
  const waves = ([1, 2, 0] as const).map(w => ({ w, date: w === 0 ? null : data.dates[w], people: data.people.filter(p => p.wave === w) }))
  const title = (w: 1 | 2 | 0) => (w === 0 ? 'No wave' : `Wave ${w}`)
  const about = (w: 1 | 2 | 0, date: string | null) => (w === 0
    ? 'Not on North Time yet, and no start date: Clock in and Add time refuse for them, the TSheets import keeps every entry of theirs, and North Time sends them no timesheet or invoice reminders. Only by hand.'
    : `${date ? `Starts on ${startDayLabel(date)}.` : 'No date yet.'} ${w === 1 ? 'Team Leader level and above, plus anyone added by hand.' : 'Everyone else.'}`)
  const whereFrom = (p: RolloutData['people'][number]) => (p.wave === 0
    ? `No wave${p.setByName ? ` (set by ${p.setByName})` : ''}`
    : p.by === 'hand' ? `moved here by hand${p.setByName ? ` (by ${p.setByName})` : ''}` : '')
  const changed = d1 !== (data.dates[1] ?? '') || d2 !== (data.dates[2] ?? '')
  return (
    <div className="flex flex-col gap-[18px]">
      {!canEdit && <ReadOnly />}
      {!data.ready && (
        <div role="alert" className="text-[13px] text-[#8a6d1a] bg-[var(--warn-bg)] rounded-[12px] px-4 py-3 leading-[1.5]">
          The rollout tables are not in the database yet (migration 129). Until they are, nobody has a start date and nothing changes.
        </div>
      )}
      <div className={`${CARD} px-[22px] py-5 flex flex-col gap-3.5`}>
        <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">Start dates</span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {([[1, d1, setD1, 'Wave 1: Team Leaders and above'], [2, d2, setD2, 'Wave 2: everyone else']] as const).map(([w, v, setV, label]) => (
            <label key={w} className="flex flex-col gap-[5px]">
              <span className={LABEL}>{label}</span>
              <DateField value={v} onChange={setV} clearable ariaLabel={label} disabled={!canEdit || busy || !data.ready} className={`${DATE_FIELD_CLASS} tabular-nums lining-nums`} />
              <span className="text-[12px] text-muted">{v ? `Starts on ${startDayLabel(v)}, in each person's own time zone.` : 'Not set: nothing changes for these people yet.'}</span>
            </label>
          ))}
        </div>
        <div className="text-[12.5px] text-foreground bg-subtle rounded-[10px] px-3 py-2.5 leading-[1.55]">
          From a person&apos;s start date, North Time&apos;s clock starts for them, and the TSheets import stops taking their entries dated on or after it: those are set aside for someone to decide, never dropped. Before it, Clock in tells them the day they start and to keep clocking in TSheets. Adding time by hand and approvals are not affected. People in No wave have no start date at all: they stay on TSheets until moved to a wave. TSheets itself is never changed: their account stays as it is.
        </div>
        {canEdit && (
          <div className="flex justify-end">
            <button type="button" disabled={busy || !changed || !data.ready} onClick={() => void run(() => api.saveRolloutDates({ wave1: d1, wave2: d2 }))} className={BTN_N}>
              <Icon d="M5 12l5 5 9-10" size={14} color={BTN_ICON.navy} width={3} />Save dates
            </button>
          </div>
        )}
      </div>

      <Link href={skippedHref} className={`${CARD} px-[22px] py-4 flex items-center gap-3 no-underline hover:border-tn-teal`}>
        <span className="flex-1 min-w-0 flex flex-col gap-[3px]">
          <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">Clocked in TSheets after switching</span>
          <span className="text-[12.5px] text-muted">{data.setAside ? `${data.setAside} TSheets ${data.setAside === 1 ? 'entry' : 'entries'} set aside, waiting for someone to decide: count it or discard it.` : 'Nothing waiting. TSheets entries dated on or after a person\'s start date show here, and the ones decided stay listed.'}</span>
        </span>
        {data.setAside > 0 && (
          <span aria-label={`${data.setAside} to decide`} className="font-(family-name:--font-display) font-extrabold text-[12px] text-tn-ink bg-[#F2C40A] rounded-full px-2 py-0.5 tabular-nums lining-nums leading-[normal]">{data.setAside}</span>
        )}
        <Icon d="M9 6l6 6-6 6" size={16} color="#1E7D7F" width={2.4} />
      </Link>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
        {waves.map(({ w, date, people }) => (
          <div key={w} className={`${CARD} overflow-hidden`}>
            <div className="px-[18px] py-3.5 border-b border-[var(--panel-border)] flex flex-col gap-[3px]">
              <span className="font-(family-name:--font-display) font-extrabold text-[15px] text-tn-ink">{title(w)} · {people.length} {people.length === 1 ? 'person' : 'people'}</span>
              <span className="text-[12.5px] text-muted">{about(w, date)}</span>
            </div>
            {people.length === 0 && <div className="px-[18px] py-3.5 text-[13px] text-muted">Nobody.</div>}
            {people.map(p => (
              <div key={p.id} className="flex items-center gap-3 px-[18px] py-2.5 border-b border-[var(--row-rule)] flex-wrap">
                <span className="flex-1 min-w-[160px] flex flex-col gap-0.5">
                  <span className="text-[13.5px] text-tn-ink font-bold">{p.name}</span>
                  <span className="text-[12px] text-muted">{[p.levelLabel, whereFrom(p)].filter(Boolean).join(' · ')}</span>
                </span>
                {canEdit && (
                  <span className="flex items-center gap-2 flex-wrap">
                    {p.by === 'hand' && (
                      <button type="button" disabled={busy} onClick={() => void run(() => api.moveToWave({ personId: p.id, wave: null }))} className={BTN_W}>Follow their level</button>
                    )}
                    {([1, 2, 0] as const).filter(to => to !== w).map(to => (
                      <button key={to} type="button" disabled={busy || !data.ready} onClick={() => void run(() => api.moveToWave({ personId: p.id, wave: to }))} className={BTN_W}>{to === 0 ? 'No wave' : `Move to wave ${to}`}</button>
                    ))}
                  </span>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
      <Toast toast={toast} />
    </div>
  )
}
