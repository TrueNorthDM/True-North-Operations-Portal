/**
 * Clocky's notifications, worded in each person's own time zone with the
 * design's copy (SPEC 11, README "Time correction requests", Clock Safety.dc.html
 * frames N1 to N4), and handed to the notification system (lib/notifications/
 * run.ts), which decides from the rules and each person's choices whether and
 * when they land. Nothing here may break the action it rides on: every call
 * catches and logs.
 *
 * Not a "use server" file.
 */

import { headers } from 'next/headers'
import {
  notifyClockyCorrectionDecided, notifyClockyCorrectionRequested, notifyClockyStillWorking,
  notifyClockyStopped, notifyClockyLimitStopped, notifyClockyTimeOffRequested, notifyClockyTimeOffDecided, notifyClockyClockedOutFor,
  notifyClockyTimesheetSubmitted, notifyClockyTimesheetDecided,
  notifyClockyInvoiceMade, notifyClockyInvoiceApproved, notifyClockyInvoicePaid,
  notifyClockyReimbursementRequested, notifyClockyReimbursementDecided, notifyClockyRmbReady, notifyClockyRmbPaid, notifyClockyExtraRequested, notifyClockyExtraDecided,
  notifyClockyAdvanceRequested, notifyClockyAdvanceDecided, notifyClockyAdvanceReady, notifyClockyAdvancePaid, notifyClockyBonusAdded,
} from '@/lib/notifications/run'
import type { Db } from '@/lib/supabase/types'
import { loadDirectory } from './clocky-context'
import { loadInvoiceSettings, loadRequestDeciders } from './pay-terms'
import { localDate, timeLabel } from './format'
import { roundIso } from './rounding'
import { cancelAskedText } from './time-off'
import { reportTitle, totalsText, type Amount } from './reimbursement-reports'
import {
  clockedOutForText, correctionDecidedText, correctionRequestedText, timeOffDecidedText, timeOffRequestedText, timeOffCancelDecidedText,
  timesheetDecidedText, timesheetSubmittedText, invoiceMadeText, invoiceApprovedText, invoicePaidText,
  hoursApprovedForApproverText, hoursApprovedForPersonText,
} from './notify-text'
import { stillWorkingText, stopWhen, stoppedText } from './safety'
import { limitStoppedText } from './allowance'
import type { AutoStop } from './clocky-store'
import type { ClockStop } from './allowance-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadAudience } from '@/lib/notifications/audience'
import { sendEmail } from '@/lib/email/resend'
import { renderInvoiceReturned } from '@/lib/email/invoice-returned'

/** Where links in an email point: the portal's public address (APP_URL), else this request's. */
export async function portalOrigin(): Promise<string> {
  if (process.env.APP_URL) return new URL(process.env.APP_URL).origin
  try {
    const h = await headers()
    const host = h.get('x-forwarded-host') ?? h.get('host')
    if (host) return `${h.get('x-forwarded-proto') ?? 'https'}://${host}`
  } catch { /* outside a request */ }
  return 'https://truenorthportal.online'
}

const quiet = async (what: string, run: () => Promise<unknown>) => {
  try { await run() } catch (e) { console.error(`[clocky] ${what}:`, (e as Error).message) }
}

/** N1 at 4h 30m: the bell only. */
export async function announceStillWorking(x: { personId: string; windowStartedAt: string }, db?: Db): Promise<void> {
  await quiet('still working', async () => {
    const dir = await loadDirectory()
    await notifyClockyStillWorking({ ...x, text: stillWorkingText(x.windowStartedAt, dir.zoneOf(x.personId)) }, db)
  })
}

/** N2 at 5h 00m: the bell and the one email. */
export async function announceStop(st: AutoStop, origin: string, now: Date = new Date(), db?: Db): Promise<void> {
  await quiet('clock stopped', async () => {
    const dir = await loadDirectory()
    const zone = dir.zoneOf(st.personId)
    const when = stopWhen(st.stoppedAt, zone, localDate(now, zone))
    await notifyClockyStopped({
      personId: st.personId,
      entryId: st.entryId,
      text: stoppedText(when),
      stoppedAt: when,
      clockedInAt: timeLabel(roundIso(st.windowStartedAt), zone),
      origin,
    }, db)
  })
}

/** A clock stopped at the allowance: the bell, "Your clock stopped at 4:15 PM: you have used your 140h 00m allowance for October. Ask for extra hours to log more." */
export async function announceLimitStop(st: Extract<ClockStop, { kind: 'limit' }>, now: Date = new Date(), db?: Db): Promise<void> {
  await quiet('clock stopped at the allowance', async () => {
    const dir = await loadDirectory()
    const zone = dir.zoneOf(st.stop.personId)
    const when = stopWhen(st.stop.stoppedAt, zone, localDate(now, zone))
    await notifyClockyLimitStopped({ personId: st.stop.personId, entryId: st.stop.entryId, text: limitStoppedText(when, st.words) }, db)
  })
}

/** Either stop, told the way it should be. */
export async function announceClockStop(st: ClockStop, origin: string, now: Date = new Date(), db?: Db): Promise<void> {
  if (st.kind === 'limit') await announceLimitStop(st, now, db)
  else await announceStop(st.stop, origin, now, db)
}

export async function announceCorrectionRequested(r: { id: number; person_id: string; started_at: string; ended_at: string; entry_date: string }): Promise<void> {
  await quiet('correction requested', async () => {
    const dir = await loadDirectory()
    await notifyClockyCorrectionRequested({
      requestId: r.id,
      personId: r.person_id,
      teamIds: dir.target(r.person_id).teamIds,
      text: correctionRequestedText(dir.nameOf(r.person_id), r, dir.zoneOf(r.person_id)),
    })
  })
}

export async function announceCorrectionDecided(r: { id: number; person_id: string; started_at: string; ended_at: string; entry_date: string }, deciderId: string, approved: boolean, note: string | null): Promise<void> {
  await quiet('correction decided', async () => {
    const dir = await loadDirectory()
    await notifyClockyCorrectionDecided({
      requestId: r.id,
      personId: r.person_id,
      text: correctionDecidedText(dir.nameOf(deciderId), r, approved, note),
    })
  })
}

/** 7A: time off asked for; whoever the routing names decides (Company settings, Who approves what). */
export async function announceTimeOffRequested(r: { id: number; person_id: string; start_date: string; end_date: string; kind: string; seconds: number; teamLeader?: string | null }): Promise<void> {
  await quiet('time off requested', async () => {
    const [dir, deciders] = await Promise.all([loadDirectory(), loadRequestDeciders([r.person_id])])
    await notifyClockyTimeOffRequested({
      requestId: r.id,
      personId: r.person_id,
      to: deciders('off', r.person_id),
      also: r.teamLeader ? [r.teamLeader] : [],
      text: timeOffRequestedText(dir.nameOf(r.person_id), r.kind, r.start_date, r.end_date, r.seconds),
    })
  })
}

/**
 * 7E: approved time off its person asks to cancel; whoever decides their time off decides. Their reason
 * stays out of the bell and the email (owner, 5 November 2026: the person and Super Admins only).
 */
export async function announceTimeOffCancelAsked(r: { id: number; person_id: string; start_date: string; end_date: string; kind: string }): Promise<void> {
  await quiet('time off cancel asked', async () => {
    const [dir, deciders] = await Promise.all([loadDirectory(), loadRequestDeciders([r.person_id])])
    await notifyClockyTimeOffRequested({
      requestId: r.id, personId: r.person_id, key: `${r.id}:cancel`, to: deciders('off', r.person_id),
      text: cancelAskedText(dir.nameOf(r.person_id), r.kind, r.start_date, r.end_date),
    })
  })
}

export async function announceTimeOffDecided(r: { id: number; person_id: string; start_date: string; end_date: string; kind: string; seconds: number }, deciderId: string, approved: boolean, note: string | null, how: 'decide' | 'cancel' = 'decide'): Promise<void> {
  await quiet('time off decided', async () => {
    const dir = await loadDirectory()
    await notifyClockyTimeOffDecided({
      requestId: r.id,
      personId: r.person_id,
      // A decision on cancelling it is a second bell row, never folded into the first.
      key: how === 'cancel' ? `${r.id}:cancel` : undefined,
      text: how === 'cancel'
        ? timeOffCancelDecidedText(dir.nameOf(deciderId), r.kind, r.start_date, r.end_date, approved, note)
        : timeOffDecidedText(dir.nameOf(deciderId), r.kind, r.start_date, r.end_date, r.seconds, approved, note),
    })
  })
}

/** 2E: the person whose clock someone else ended hears who, when (in their own zone) and why. */
export async function announceClockedOutFor(x: { entryId: number; personId: string; byId: string; endedAt: string; reason: string }): Promise<void> {
  await quiet('clocked out for', async () => {
    const dir = await loadDirectory()
    await notifyClockyClockedOutFor({
      entryId: x.entryId,
      personId: x.personId,
      text: clockedOutForText(dir.nameOf(x.byId), timeLabel(x.endedAt, dir.zoneOf(x.personId)), x.reason),
    })
  })
}

/** A period sent (3H): whoever decides it first hears of it (its Reports to, or the invoice approver). */
export async function announceTimesheetSubmitted(x: { submissionId: number; sentAt: string; personId: string; to: readonly string[]; period: string; seconds: number; text?: string; plain?: string; href?: string }): Promise<void> {
  await quiet('timesheet submitted', async () => {
    const dir = await loadDirectory()
    // `plain`: the line without the amount, for a decider who does not see everyone's money (5 November 2026).
    const finance = x.plain !== undefined ? (await loadInvoiceSettings()).finance : undefined
    await notifyClockyTimesheetSubmitted({ submissionId: x.submissionId, sentAt: x.sentAt, personId: x.personId, to: x.to, text: x.text ?? timesheetSubmittedText(dir.nameOf(x.personId), x.period, x.seconds), plain: x.plain, finance, href: x.href })
  })
}

/** Approved, returned or reopened: the person hears who did it, and why when it went back. */
export async function announceTimesheetDecided(x: { submissionId: number; at: string; personId: string; deciderId: string; period: string; how: 'approve' | 'return' | 'reopen'; note: string | null }): Promise<void> {
  await quiet('timesheet decided', async () => {
    const dir = await loadDirectory()
    await notifyClockyTimesheetDecided({ submissionId: x.submissionId, at: x.at, personId: x.personId, text: timesheetDecidedText(dir.nameOf(x.deciderId), x.period, x.how, x.note) })
  })
}

/** A contractor's invoice was made from their timesheet: they hear its number and total. */
export async function announceInvoiceMade(x: { invoiceId: number; at: string; personId: string; number: string; month: string; total: string; withHours: boolean }): Promise<void> {
  await quiet('invoice made', () => notifyClockyInvoiceMade({ invoiceId: x.invoiceId, at: x.at, personId: x.personId, text: invoiceMadeText(x.number, x.month, x.total, x.withHours) }))
}

/** The contractor sent their own invoice (4 November 2026): they hear it arrived. */
export async function announceInvoiceReceived(x: { invoiceId: number; at: string; personId: string; number: string; month: string; total: string }): Promise<void> {
  await quiet('invoice received', () => notifyClockyInvoiceMade({ invoiceId: x.invoiceId, at: x.at, personId: x.personId, text: `We received your invoice for ${x.month} (${x.number}, ${x.total}). It waits for approval.` }))
}

/**
 * The invoice alone went back to the contractor, with the reason: they fix it and send it again.
 * The bell, and an email with the reason (owner, 1 December 2026: the bell alone was missed by
 * whoever does not open the portal). Home shows it too ("Send your invoice", with the reason).
 */
export async function announceInvoiceReturned(x: { invoiceId: number; at: string; personId: string; deciderId: string; number: string; note: string; month: string }): Promise<void> {
  // Never fails the action: the invoice is already back with them when these run.
  await quiet('invoice returned', async () => {
    const dir = await loadDirectory()
    await notifyClockyInvoiceMade({ invoiceId: x.invoiceId, at: x.at, personId: x.personId, text: `${dir.nameOf(x.deciderId)} sent your invoice ${x.number} back: "${x.note}". Fix it and send it again.` })
  })
  await quiet('invoice returned email', async () => {
    const to = (await loadAudience(createAdminClient())).byId.get(x.personId)?.email
    if (!to) { console.error('[notify] invoice returned email: no address for', x.personId); return }
    const [origin, dir] = await Promise.all([portalOrigin(), loadDirectory()])
    const msg = renderInvoiceReturned({ number: x.number, month: x.month, by: dir.nameOf(x.deciderId), reason: x.note, url: `${origin}/clocky-hours/invoices/${x.invoiceId}`, origin })
    const sent = await sendEmail({ to, ...msg, idempotencyKey: `invoice-returned-${x.invoiceId}-${x.at}` })
    if (!sent.sent) console.error('[notify] invoice returned email:', sent.reason)
  })
}

/** An invoice was approved: Finance hears it is ready to pay. */
export async function announceInvoiceApproved(x: { invoiceId: number; personId: string; number: string; total: string; finance: readonly string[] }): Promise<void> {
  await quiet('invoice approved', async () => {
    const dir = await loadDirectory()
    await notifyClockyInvoiceApproved({ invoiceId: x.invoiceId, to: x.finance, text: invoiceApprovedText(x.number, dir.nameOf(x.personId), x.total) })
  })
}

/** Finance marked an invoice paid: its contractor hears the date and the reference. */
export async function announceInvoicePaid(x: { invoiceId: number; personId: string; number: string; month: string; paidOn: string; ref: string | null }): Promise<void> {
  await quiet('invoice paid', () => notifyClockyInvoicePaid({ invoiceId: x.invoiceId, personId: x.personId, text: invoicePaidText(x.number, x.month, x.paidOn, x.ref) }))
}

/** Two steps, the hours approved: the invoice approver hears it waits for them, the person where it went. */
export async function announceHoursApproved(x: { submissionId: number; at: string; personId: string; hoursBy: string; invoiceBy: string; month: string; number: string; total: string }): Promise<void> {
  await quiet('hours approved', async () => {
    const dir = await loadDirectory()
    const by = dir.nameOf(x.hoursBy)
    // The total only for who sees everyone's money (money lockdown, 5 November 2026).
    const finance = (await loadInvoiceSettings()).finance
    await notifyClockyTimesheetSubmitted({ submissionId: x.submissionId, sentAt: x.at, personId: x.personId, to: [x.invoiceBy], text: hoursApprovedForApproverText(by, dir.nameOf(x.personId), x.month, x.number, x.total), plain: hoursApprovedForApproverText(by, dir.nameOf(x.personId), x.month, x.number, null), finance })
    await notifyClockyTimesheetDecided({ submissionId: x.submissionId, at: x.at, personId: x.personId, text: hoursApprovedForPersonText(by, x.month, x.number, dir.nameOf(x.invoiceBy)) })
  })
}

// ── Requests: reimbursements and extra hours (Requests.dc.html bell lines) ──

const money = (n: number, currency: string) => (currency === 'USD' ? `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : `${n.toFixed(2)} ${currency}`)

/** "Wendy Cacka asked for a reimbursement: Software, $45.00 (Figma Professional, Oct to Dec)." */
export async function announceReimbursementRequested(x: { id: number; personId: string; category: string; amount: number; currency: string; purpose: string }): Promise<void> {
  await quiet('reimbursement requested', async () => {
    const [dir, deciders] = await Promise.all([loadDirectory(), loadRequestDeciders([x.personId])])
    const { finance } = await loadInvoiceSettings()
    await notifyClockyReimbursementRequested({
      id: x.id, personId: x.personId, to: deciders('rmb', x.personId), finance,
      text: `${dir.nameOf(x.personId)} asked for a reimbursement: ${x.category}, ${money(x.amount, x.currency)} (${x.purpose}).`,
      plain: `${dir.nameOf(x.personId)} asked for a reimbursement: ${x.category} (${x.purpose}).`,
    })
  })
}

/** Several receipts in one request: "Justus Tsofa asked for a reimbursement: São Paulo trip, 4 receipts, $873.00." */
export async function announceReimbursementReportRequested(x: { firstId: number; personId: string; name: string | null; items: readonly Amount[] }): Promise<void> {
  await quiet('reimbursement requested', async () => {
    const [dir, deciders] = await Promise.all([loadDirectory(), loadRequestDeciders([x.personId])])
    const { finance } = await loadInvoiceSettings()
    await notifyClockyReimbursementRequested({
      id: x.firstId, personId: x.personId, to: deciders('rmb', x.personId), finance,
      text: `${dir.nameOf(x.personId)} asked for a reimbursement: ${reportTitle(x.name, x.items.length)}, ${totalsText(x.items)}.`,
      plain: `${dir.nameOf(x.personId)} asked for a reimbursement: ${reportTitle(x.name, x.items.length)}.`,
    })
  })
}

/**
 * A waiting request changed by its person (owner, 5 November 2026): edited,
 * receipts joined from a new request with the same event name, or withdrawn.
 * Told to whoever decides it, with the same kind of bell as the request; each
 * change is a bell of its own (`at`).
 *   "Wendy Cacka changed their waiting reimbursement request: ASI convention, 3 receipts, $412.00."
 *   "Wendy Cacka added 2 receipts to their waiting request: ASI convention, 5 receipts, $530.00."
 *   "Wendy Cacka withdrew their reimbursement request: Internet, $35.00. "No longer needed.""
 */
export async function announceReimbursementChanged(x: { firstId: number; personId: string; what: 'edited' | 'joined' | 'withdrawn'; title: string; total: string; added?: number; reason?: string | null; at: string }): Promise<void> {
  await quiet(`reimbursement ${x.what}`, async () => {
    const [dir, deciders] = await Promise.all([loadDirectory(), loadRequestDeciders([x.personId])])
    const who = dir.nameOf(x.personId)
    const line = (total: string) => x.what === 'edited' ? `${who} changed their waiting reimbursement request: ${x.title}${total}.`
      : x.what === 'joined' ? `${who} added ${x.added === 1 ? '1 receipt' : `${x.added ?? 0} receipts`} to their waiting request: ${x.title}${total}.`
        : `${who} withdrew their reimbursement request: ${x.title}${total}.${x.reason?.trim() ? ` "${x.reason.trim()}"` : ''}`
    const { finance } = await loadInvoiceSettings()
    await notifyClockyReimbursementRequested({ id: x.firstId, personId: x.personId, to: deciders('rmb', x.personId), text: line(`, ${x.total}`), plain: line(''), finance, key: `${x.firstId}:${x.what}:${x.at}` })
  })
}

/** One bell for a request with several receipts: "Arnaldo Oliveira decided São Paulo trip, 4 receipts: approved 3 ($809.00), denied 1. Lunch: "Meals are paid by i7." They go on your next invoice." */
export async function announceReimbursementReportDecided(x: { firstId: number; personId: string; deciderId: string; name: string | null; approved: readonly Amount[]; denied: readonly { purpose: string; note: string }[]; where: string }): Promise<void> {
  await quiet('reimbursement decided', async () => {
    const dir = await loadDirectory()
    const n = x.approved.length + x.denied.length
    const parts = [x.approved.length ? `approved ${x.approved.length} (${totalsText(x.approved)})` : '', x.denied.length ? `denied ${x.denied.length}` : ''].filter(Boolean).join(', ')
    const reasons = x.denied.map(d => `${d.purpose}: "${d.note}"`).join(' ')
    const text = `${dir.nameOf(x.deciderId)} decided ${reportTitle(x.name, n)}: ${parts}.${reasons ? ` ${reasons}` : ''}${x.approved.length ? ` ${x.where}` : ''}`
    await notifyClockyReimbursementDecided({ id: x.firstId, personId: x.personId, text })
  })
}

/** "Arnaldo Oliveira approved "Internet, October" ($35.00). It goes on your next invoice." or denied, with the reason. */
export async function announceReimbursementDecided(x: { id: number; personId: string; deciderId: string; purpose: string; amount: number; currency: string; approved: boolean; where: string; note: string | null }): Promise<void> {
  await quiet('reimbursement decided', async () => {
    const dir = await loadDirectory()
    const head = `${dir.nameOf(x.deciderId)} ${x.approved ? 'approved' : 'denied'} "${x.purpose}" (${money(x.amount, x.currency)}).`
    await notifyClockyReimbursementDecided({ id: x.id, personId: x.personId, text: x.approved ? `${head} ${x.where}` : `${head} Reason: "${(x.note ?? '').trim()}"` })
  })
}

/** "RMB-2026-030 (Dave Sharpe, $86.40) was approved. Ready to pay." */
export async function announceRmbReady(x: { documentId: number; itemId: number; number: string; personId: string; total: number; finance: readonly string[] }): Promise<void> {
  await quiet('rmb ready', async () => {
    const dir = await loadDirectory()
    await notifyClockyRmbReady({ documentId: x.documentId, itemId: x.itemId, to: x.finance, text: `${x.number} (${dir.nameOf(x.personId)}, ${money(x.total, 'USD')}) was approved. Ready to pay.` })
  })
}

/** "RMB-2026-031 was paid on Nov 3, 2026. Ref. ACH-20261103." */
export async function announceRmbPaid(x: { documentId: number; number: string; personId: string; paidOn: string; ref: string | null }): Promise<void> {
  await quiet('rmb paid', () => notifyClockyRmbPaid({ documentId: x.documentId, personId: x.personId, text: `${x.number} was paid on ${x.paidOn}.${x.ref ? ` Ref. ${x.ref}.` : ''}` }))
}

/** "Cheyenne Wilson asked for 8h extra in November, for 2 - i7 Marketing." */
export async function announceExtraRequested(x: { id: number; personId: string; askedBy: string; hours: string; when: string; client: string | null }): Promise<void> {
  await quiet('extra hours requested', async () => {
    // Whoever decides for the person the hours are for, not who asked.
    const [dir, deciders] = await Promise.all([loadDirectory(), loadRequestDeciders([x.personId])])
    const by = x.askedBy !== x.personId ? ` ${dir.nameOf(x.askedBy)} asked for them.` : ''
    await notifyClockyExtraRequested({ id: x.id, personId: x.personId, to: deciders('xh', x.personId), text: `${dir.nameOf(x.personId)} asked for ${x.hours} extra in ${x.when}${x.client ? `, for ${x.client}` : ''}.${by}` })
  })
}

/** "Arnaldo Oliveira approved 8h extra in October, for 2 - i7 Marketing." or denied, with the reason. */
export async function announceExtraDecided(x: { id: number; personId: string; askedBy: string | null; deciderId: string; hours: string; when: string; client: string | null; approved: boolean; note: string | null }): Promise<void> {
  await quiet('extra hours decided', async () => {
    const dir = await loadDirectory()
    const who = x.askedBy && x.askedBy !== x.personId ? ` for ${dir.nameOf(x.personId)}` : ''
    const head = `${dir.nameOf(x.deciderId)} ${x.approved ? 'approved' : 'denied'} ${x.hours} extra${who} in ${x.when}${x.client ? `, for ${x.client}` : ''}.`
    await notifyClockyExtraDecided({ id: x.id, to: [x.personId, ...(x.askedBy ? [x.askedBy] : [])], text: x.approved ? head : `${head} Reason: "${(x.note ?? '').trim()}"` })
  })
}

// ── Advances (owner and Finance, December 2026) ─────────────────────────────

/** "Jordan Lee asked for an advance: ADV-2026-001, $100.00, repaid over 1 invoice." To whoever decides it (the Reimbursements list). */
export async function announceAdvanceRequested(x: { id: number; personId: string; number: string; amount: number; installments: number }): Promise<void> {
  await quiet('advance requested', async () => {
    const [dir, deciders] = await Promise.all([loadDirectory(), loadRequestDeciders([x.personId])])
    const { finance } = await loadInvoiceSettings()
    const over = `repaid over ${x.installments} invoice${x.installments === 1 ? '' : 's'}`
    await notifyClockyAdvanceRequested({
      id: x.id, personId: x.personId, to: deciders('adv', x.personId), finance,
      text: `${dir.nameOf(x.personId)} asked for an advance: ${x.number}, ${money(x.amount, 'USD')}, ${over}.`,
      plain: `${dir.nameOf(x.personId)} asked for an advance: ${x.number}, ${over}.`,
    })
  })
}

/** "Dave Sharpe approved your advance ADV-2026-001 ($100.00). Finance pays it; ..." or declined, with the reason. */
export async function announceAdvanceDecided(x: { id: number; personId: string; deciderId: string; number: string; amount: number; approved: boolean; note: string | null; employee?: boolean }): Promise<void> {
  await quiet('advance decided', async () => {
    const dir = await loadDirectory()
    const head = `${dir.nameOf(x.deciderId)} ${x.approved ? 'approved' : 'declined'} your advance ${x.number} (${money(x.amount, 'USD')}).`
    await notifyClockyAdvanceDecided({ id: x.id, personId: x.personId, text: x.approved ? `${head} Finance pays it; then it comes off ${x.employee ? 'your pay, a part each pay period' : 'your next invoices'} by itself.` : `${head} Reason: "${(x.note ?? '').trim()}"` })
  })
}

/** "ADV-2026-001 (Jordan Lee, $100.00) was approved. Ready to pay." To Finance. */
export async function announceAdvanceReady(x: { id: number; personId: string; number: string; amount: number; withInvoice?: string | null; except?: string }): Promise<void> {
  await quiet('advance ready', async () => {
    const [dir, { finance }] = await Promise.all([loadDirectory(), loadInvoiceSettings()])
    const how = x.withInvoice ? ` Pay it with ${x.withInvoice}.` : ' Ready to pay.'
    await notifyClockyAdvanceReady({ id: x.id, to: finance.filter(id => id !== x.except), text: `${x.number} (${dir.nameOf(x.personId)}, ${money(x.amount, 'USD')}) was approved.${how}` })
  })
}

/** "ADV-2026-001 was paid on Dec 3, 2026. Ref. ACH-1. It comes off your December 2026 invoice." To its person. */
export async function announceAdvancePaid(x: { id: number; personId: string; number: string; paidOn: string; ref: string | null; first: string | null }): Promise<void> {
  await quiet('advance paid', () => notifyClockyAdvancePaid({ id: x.id, personId: x.personId, text: `${x.number} was paid on ${x.paidOn}.${x.ref ? ` Ref. ${x.ref}.` : ''}${x.first ? ` It starts coming off your ${x.first.replace(/^Pay period/, 'pay for the pay period')}.` : ''}` }))
}

/** "True North added a $100.00 Christmas gift to your December invoice." (bonus-rules.ts bonusBellText) To its person. */
export async function announceBonusAdded(x: { id: number; personId: string; text: string; key?: string }): Promise<void> {
  await quiet('bonus added', () => notifyClockyBonusAdded(x))
}
