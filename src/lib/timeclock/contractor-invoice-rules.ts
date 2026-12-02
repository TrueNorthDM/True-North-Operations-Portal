/**
 * The contractor makes and sends their own invoice (leadership, 4 November
 * 2026, David's answers to the rules; migration 152). The portal no longer
 * makes an invoice from a timesheet: under US labor law making and submitting
 * the invoice is part of being a contractor. Two ways, both on record:
 *
 *   own_file   their own PDF, with the number, hours and total they type so
 *              it can be checked against the timesheet
 *   builder    the invoice builder: it opens with the lines of their sent
 *              timesheet, one a client, at the rate in their contract (the
 *              rate on file, Rates & Costs; owner, 5 November 2026), or one
 *              line with their fixed amount on file. They may change the hours,
 *              the descriptions and the lines, never the rate or the amount;
 *              the portal adds them up and makes the PDF in their name
 *
 * Every send is kept (invoice_sends): who sent it, when, how, the sentence
 * they confirmed, what they typed, their file and their lines. The invoice row
 * holds the latest. The approver sees the invoice beside the timesheet with
 * the differences marked (compareInvoice); approving both in one step only
 * goes ahead when they match, or with a reason.
 *
 * Pure, and safe in the browser: the screens that send an invoice read it.
 * The writers are in contractor-invoice.ts.
 */


export type MadeBy = 'own_file' | 'builder'
export type SentFrom = 'portal' | 'form'

/** The sentence a contractor ticks before sending, kept on the invoice word for word. */
export const confirmText = (madeBy: MadeBy, periodName: string): string =>
  madeBy === 'own_file'
    ? `This is my invoice. I made it and I am sending it to True North for ${periodName}.`
    : `This is my invoice. I wrote these lines and I am sending this invoice to True North for ${periodName}.`

/** How an invoice was made, as the record says it. */
export function madeByLine(madeBy: MadeBy | null, name: string, file?: string | null): string {
  if (madeBy === 'own_file') return `Their own file${file ? `, "${file}"` : ''}`
  if (madeBy === 'builder') return `Built by ${name} with the portal's invoice builder`
  return 'Made by the portal from the timesheet (before November 2026)'
}

// ── The builder's lines ─────────────────────────────────────────────────────

export interface BuilderLine {
  /** What it covers, in their words: "i7 Marketing, October 2026". */
  description: string
  /** The client the hours are for, when the line came from their timesheet (or they named one). */
  client: string | null
  /** Hours on the line; null for an amount with no hours (a fixed amount). */
  hours: number | null
  /** The rate an hour on file (never typed: linesAtFileRate puts it back); null with no hours. */
  rate: number | null
  /** An amount with no hours (a fixed monthly amount, say); ignored when hours and rate are given. */
  amount: number | null
}

const cents = (n: number) => Math.round(n * 100) / 100

/**
 * Hours as an invoice line carries them: to the hundredth (35h 20m is 35.33).
 * The builder opens with these and the check expects them, so the two agree.
 */
export const lineHours = (seconds: number): number => Math.round(seconds / 36) / 100

/** Hours times rate, in dollars and cents: what one line of hours costs. */
export const hoursAmount = (hours: number, rate: number): number => cents(hours * rate)

/**
 * What the timesheet comes to at a rate, the way the builder bills it: each
 * client's hours to the hundredth times the rate, in cents, then added up.
 * 35h 20m at $50 is 35.33 x $50 = $1,766.50, never $1,766.67.
 */
export function timesheetAmount(byClient: readonly { seconds: number }[], rate: number): number {
  const c = byClient.filter(x => x.seconds > 0).reduce((n, x) => n + Math.round(hoursAmount(lineHours(x.seconds), rate) * 100), 0)
  return c / 100
}

/** A line's amount: hours times rate, or the amount they wrote. Null when it cannot be read. */
export function lineAmount(l: BuilderLine): number | null {
  if (l.hours != null || l.rate != null) {
    if (l.hours == null || l.rate == null || !(l.hours > 0) || !(l.rate >= 0)) return null
    return hoursAmount(l.hours, l.rate)
  }
  return l.amount != null && l.amount > 0 ? cents(l.amount) : null
}

/** What is wrong with the builder's lines, in their words; null when they can be sent. */
export function builderProblem(lines: readonly BuilderLine[]): string | null {
  if (!lines.length) return 'Add at least one line.'
  if (lines.length > 60) return 'An invoice holds up to 60 lines.'
  for (const [i, l] of lines.entries()) {
    if (l.description.trim().length < 2) return `Line ${i + 1}: say what it covers.`
    if (l.hours != null && l.hours > 744) return `Line ${i + 1}: the hours look too many for one month.`
    if (l.rate != null && !(l.hours != null && l.hours > 0)) return `Line ${i + 1}: write the hours.`
    if (lineAmount(l) == null) return `Line ${i + 1}: write the hours and your rate, or an amount.`
  }
  return null
}

// ── The rate and the amount on file (owner, 5 November 2026) ───────────────

/**
 * What the builder bills at: the rate in their contract (people.internal_rate,
 * Rates & Costs "Rate / cost") for hourly, the amount on file
 * (people.monthly_salary) for fixed monthly and fixed with no timesheet. Never
 * what they type: the builder shows it read only and the server puts it back.
 * Zero or nothing on file is no rate.
 */
export type PayOnFile = { kind: 'hourly'; rate: number | null } | { kind: 'fixed'; amount: number | null }

const onFile = (n: number | null | undefined): number | null => (n != null && Number.isFinite(n) && n > 0 ? n : null)

export function payOnFile(kind: 'hourly' | 'fixed_monthly' | 'fixed_no_timesheet', rate: number | null, fixedAmount: number | null): PayOnFile {
  return kind === 'hourly' ? { kind: 'hourly', rate: onFile(rate) } : { kind: 'fixed', amount: onFile(fixedAmount) }
}

/** Said on the form and by the server when there is nothing on file to bill at. */
export function missingOnFile(pay: PayOnFile): string | null {
  if (pay.kind === 'hourly') return pay.rate == null ? 'There is no hourly rate on file for you yet, so the invoice cannot be built here. Ask whoever approves your invoice to add it, or upload your own invoice.' : null
  return pay.amount == null ? 'There is no fixed amount on file for you yet, so the invoice cannot be built here. Ask whoever approves your invoice to add it, or upload your own invoice.' : null
}

/** The note under the builder's lines. */
export const RATE_NOTE = 'The rate is the one in your contract (Rates & Costs). To change it, talk to whoever approves your invoice.'
export const AMOUNT_NOTE = 'The amount is the one in your contract (Rates & Costs). To change it, talk to whoever approves your invoice.'

/** A fixed amount's one line: the period and the amount on file. */
export function fixedLine(periodName: string, amount: number | null, description?: string): BuilderLine {
  return { description: description ?? `Fixed monthly amount, ${periodName}`, client: null, hours: null, rate: null, amount: onFile(amount) }
}

/**
 * The builder's lines as they are billed: any rate or amount they carry is
 * dropped for the one on file. Hourly: every line is hours at the rate on
 * file (no free amounts). Fixed: one line, the amount on file. An error when
 * there is nothing on file, or a fixed invoice has more than one line.
 */
export function linesAtFileRate(lines: readonly BuilderLine[], pay: PayOnFile): { lines: BuilderLine[] } | { error: string } {
  const missing = missingOnFile(pay)
  if (missing) return { error: missing }
  if (pay.kind === 'hourly') return { lines: lines.map(l => ({ description: l.description, client: l.client, hours: l.hours, rate: pay.rate, amount: null })) }
  if (lines.length !== 1) return { error: 'A fixed amount invoice has one line: the amount on file.' }
  return { lines: [{ description: lines[0].description, client: null, hours: null, rate: null, amount: pay.amount }] }
}

/** The lines the builder opens with: one a client from the sent timesheet at the rate on file. */
export function linesFromTimesheet(byClient: readonly { client: string; seconds: number }[], periodName: string, rate: number | null): BuilderLine[] {
  return byClient.filter(c => c.seconds > 0).map(c => ({
    description: `${c.client}, ${periodName}`,
    client: c.client,
    hours: lineHours(c.seconds),
    rate: onFile(rate),
    amount: null,
  }))
}

// ── The check: the invoice beside the timesheet ─────────────────────────────

export interface CompareInput {
  /** The hours the timesheet holds, by client. Empty with no timesheet. */
  timesheet: readonly { client: string; seconds: number }[]
  /** Their rate on file (Rates & Costs), for hourly; the fixed amount, for fixed. */
  pay: { kind: 'hourly'; rate: number | null } | { kind: 'fixed'; amount: number | null }
  /** Approved reimbursements on this invoice, by number or id, with the amount. */
  reimbursements: readonly { label: string; amount: number }[]
  /**
   * Advance installments due on this invoice (December 2026), by label
   * ("Advance ADV-2026-001 (1 of 3)"), each a positive amount that comes off
   * the total. Never hours.
   */
  advances?: readonly { label: string; amount: number }[]
  /** Bonuses due on this invoice (December 2026), by label ("Bonus BON-2026-001: Christmas gift"), each added to the total. */
  bonuses?: readonly { label: string; amount: number }[]
  /** What the invoice says. */
  invoice: {
    madeBy: MadeBy | null
    /** Builder lines with hours, by client (own file: none). */
    byClient: readonly { client: string; seconds: number }[]
    /** Hours it says in all (own file: what they typed; builder: the lines). */
    hours: number | null
    total: number
    /** Reimbursements it includes, by label. */
    reimbursements: readonly string[]
    /**
     * The installments it takes off as lines (the builder), by label. Left
     * out (their own file): an installment is taken off when the total
     * reflects it.
     */
    advances?: readonly string[]
    /** The bonuses on it as lines (the builder), by label; left out, a bonus is on it when the total reflects it. */
    bonuses?: readonly string[]
  }
}

export type Check = 'match' | 'differs' | 'only-timesheet' | 'only-invoice' | 'on-file'

export interface CompareRow {
  label: string
  /** "96h 00m" or "$84.20". */
  timesheet: string
  invoice: string
  /** "+2h 00m", "-$50.00", or "" when it matches. */
  difference: string
  check: Check
}

export interface Comparison {
  rows: CompareRow[]
  total: CompareRow
  /** Everything that can be checked matches. */
  matches: boolean
  /** One line for the banner when it does not: "It bills 2h more on COE Group and comes to $50.00 more...". */
  summary: string | null
  /**
   * A neutral line in place of the client rows: an invoice the portal made from
   * the timesheet itself (made_by null, before 4 November 2026). Those lines
   * carry the old TSheets client names ("1 - True North"), so a client by
   * client check would mark every row; only the total is checked.
   */
  note?: string | null
}

const hm = (seconds: number) => {
  const m = Math.round(Math.abs(seconds) / 60)
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
}
const usd = (n: number) => `$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const signed = (n: number, f: (x: number) => string) => (n > 0 ? `+${f(n)}` : `-${f(n)}`)
/** The same hours as a line carries them: equal to the hundredth of an hour (lineHours). */
const sameSeconds = (a: number, b: number) => Math.round(a / 36) === Math.round(b / 36)
/** The invoice's hours less the timesheet's, in seconds, as the lines read them (to the hundredth). */
const gap = (timesheet: number, invoice: number) => (Math.round(invoice / 36) - Math.round(timesheet / 36)) * 36
const sameMoney = (a: number, b: number) => Math.round(a * 100) === Math.round(b * 100)
const sumCents = (xs: readonly number[]) => xs.reduce((n, x) => n + Math.round(x * 100), 0)

/** The invoice beside the timesheet, row by row: what the approver reads before deciding. */
export function compareInvoice(x: CompareInput): Comparison {
  const rows: CompareRow[] = []
  const diffs: string[] = []
  // Lines typed by hand in the builder name no client of the timesheet ("Work for November 2026"):
  // they are checked as hours in all, as their own file is (Barack, owner, 1 December 2026: 168h on
  // one typed line was "Not on timesheet" beside "COE Group, Missing", though hours and total matched).
  const sheetClients = new Set(x.timesheet.map(c => c.client))
  // Only when no line names a client of the timesheet: a line for a client the timesheet lacks, beside
  // lines that do name its clients, is still "Not on timesheet".
  const typedLines = x.invoice.madeBy === 'builder' && x.invoice.byClient.length > 0 && x.invoice.byClient.every(c => !sheetClients.has(c.client))
  const own = x.invoice.madeBy === 'own_file' || typedLines
  // Made by the portal from this timesheet (before 4 November 2026): the hours are the timesheet's.
  const portal = x.invoice.madeBy == null

  if (x.pay.kind === 'hourly' && !portal) {
    const clients = own ? [...sheetClients] : [...new Set([...x.timesheet.map(c => c.client), ...x.invoice.byClient.map(c => c.client)])]
    for (const client of clients) {
      const t = x.timesheet.find(c => c.client === client)?.seconds ?? 0
      const iv = x.invoice.byClient.find(c => c.client === client)?.seconds
      if (own) { rows.push({ label: client, timesheet: hm(t), invoice: typedLines ? 'In their lines' : 'On their file', difference: '', check: 'on-file' }); continue }
      if (iv === undefined) { rows.push({ label: client, timesheet: hm(t), invoice: '-', difference: signed(-t, hm), check: 'only-timesheet' }); diffs.push(`leaves out ${hm(t)} on ${client}`); continue }
      if (!t) { rows.push({ label: client, timesheet: '-', invoice: hm(iv), difference: signed(iv, hm), check: 'only-invoice' }); diffs.push(`bills ${hm(iv)} on ${client}, which is not on the timesheet`); continue }
      const same = sameSeconds(t, iv)
      rows.push({ label: client, timesheet: hm(t), invoice: hm(iv), difference: same ? '' : signed(gap(t, iv), hm), check: same ? 'match' : 'differs' })
      if (!same) diffs.push(`bills ${hm(gap(t, iv))} ${iv > t ? 'more' : 'less'} on ${client}`)
    }
    if (own && x.invoice.hours != null) {
      // (typed builder lines: their hours added up, invoice-check-data passes them as hours)
      const t = x.timesheet.reduce((n, c) => n + c.seconds, 0)
      const iv = Math.round(x.invoice.hours * 3600)
      const same = sameSeconds(t, iv)
      rows.push({ label: 'Hours in all', timesheet: hm(t), invoice: hm(iv), difference: same ? '' : signed(gap(t, iv), hm), check: same ? 'match' : 'differs' })
      if (!same) diffs.push(`says ${hm(gap(t, iv))} ${iv > t ? 'more' : 'fewer'} hours than the timesheet`)
    }
  }

  for (const r of portal ? [] : x.reimbursements) {
    const on = x.invoice.reimbursements.includes(r.label)
    rows.push({ label: `Reimbursement ${r.label}`, timesheet: usd(r.amount), invoice: on ? usd(r.amount) : '-', difference: on ? '' : signed(-r.amount, usd), check: on ? 'match' : 'only-timesheet' })
    if (!on) diffs.push(`leaves out reimbursement ${r.label}`)
  }

  // In cents, as the builder adds its lines: each client's hours to the hundredth at the rate (timesheetAmount).
  // Advance installments due come off what is expected (December 2026): hours x rate (+ reimbursements) - installments.
  const adv = portal ? [] : x.advances ?? []
  // Bonuses (December 2026) add to it: hours x rate + reimbursements + bonuses - advance installments.
  const bon = portal ? [] : x.bonuses ?? []
  const reimb = sumCents(x.reimbursements.filter(r => x.invoice.reimbursements.includes(r.label)).map(r => r.amount)) - sumCents(adv.map(a => a.amount)) + sumCents(bon.map(b => b.amount))
  const perClient = x.pay.kind === 'hourly'
    ? (x.pay.rate == null ? null : (Math.round(timesheetAmount(x.timesheet, x.pay.rate) * 100) + reimb) / 100)
    : (x.pay.amount == null ? null : (Math.round(x.pay.amount * 100) + reimb) / 100)
  // All the hours at the rate, rounded once: someone's own invoice often has one line (Stephanie,
  // November 2026: 120h at $28.50 is $3,420.00; client by client, each to the cent, $3,420.01).
  // Either way of adding is a match; the other way is shown when it is the one that matches.
  const allAtOnce = x.pay.kind === 'hourly' && x.pay.rate != null
    ? (Math.round(hoursAmount(lineHours(x.timesheet.reduce((n, c) => n + c.seconds, 0)), x.pay.rate) * 100) + reimb) / 100
    : null
  const expected = perClient != null && allAtOnce != null && !sameMoney(perClient, x.invoice.total) && sameMoney(allAtOnce, x.invoice.total) ? allAtOnce : perClient
  const sameTotal = expected != null && sameMoney(expected, x.invoice.total)
  const total: CompareRow = {
    label: x.pay.kind === 'hourly' ? `Total${x.pay.rate != null ? ` (rate on file ${usd(x.pay.rate)})` : ''}` : 'Total (amount on file)',
    timesheet: expected == null ? 'No rate on file' : usd(expected),
    invoice: usd(x.invoice.total),
    difference: expected == null || sameTotal ? '' : signed(x.invoice.total - expected, usd),
    check: expected == null ? 'on-file' : sameTotal ? 'match' : 'differs',
  }
  // Each installment due, its own row: Matches when it is on the invoice (a builder line) or the total reflects it.
  for (const a of adv) {
    const on = x.invoice.advances ? x.invoice.advances.includes(a.label) : sameTotal
    rows.push({ label: a.label, timesheet: `-${usd(a.amount)}`, invoice: on ? `-${usd(a.amount)}` : '-', difference: on ? '' : `+${usd(a.amount)}`, check: on ? 'match' : 'only-timesheet' })
    if (!on) diffs.push(`does not take off ${a.label.replace(/^Advance/, 'advance')}`)
  }
  // Each bonus due, its own row: Matches when it is on the invoice (a builder line) or the total reflects it.
  for (const b of bon) {
    const on = x.invoice.bonuses ? x.invoice.bonuses.includes(b.label) : sameTotal
    rows.push({ label: b.label, timesheet: `+${usd(b.amount)}`, invoice: on ? `+${usd(b.amount)}` : '-', difference: on ? '' : `-${usd(b.amount)}`, check: on ? 'match' : 'only-timesheet' })
    if (!on) diffs.push(`leaves out ${b.label.replace(/^Bonus/, 'bonus')} (+${usd(b.amount)})`)
  }
  if (expected != null && !sameTotal) diffs.push(`comes to ${usd(x.invoice.total - expected)} ${x.invoice.total > expected ? 'more' : 'less'} than ${x.pay.kind === 'hourly' ? 'the approved hours at the rate on file' : 'the amount on file'}`)
  const matches = !diffs.length && expected != null
  const summary = diffs.length ? `It ${diffs.join(', and ')}.` : expected == null ? 'There is no rate or amount on file to check the total against.' : null
  const note = portal ? `Made by the portal from this timesheet before November 4, 2026: the hours are the timesheet's. Total ${usd(x.invoice.total)}.` : null
  return { rows, total, matches, summary, note }
}

// ── Invoice details submitted (owner, 5 November 2026) ──────────────────────
// What the contractor entered when sending, and the check beside it, row by
// row: the approver reads what was sent, not only whether it matches.

export interface DetailsInput extends CompareInput {
  /** The invoice's lines as sent (invoice_lines): the builder's, or the portal's own before November 2026. */
  lines: readonly { kind: string; client: string | null; description: string; hoursSeconds: number | null; rate: number | null; amount: number }[]
  /** What they typed with their own file (the latest version sent). */
  stated: { theirNumber: string | null; hours: number | null; total: number | null; covers: string | null }
  /** The sentence they confirmed when sending. */
  confirmed: string | null
}

export interface DetailRow {
  description: string
  /** A second, quieter line under the description ("Not on the invoice"). */
  sub: string | null
  hours: string
  rate: string
  amount: string
  /** Null: no check on this row (an invoice the portal made). */
  check: Check | null
  /** "Matches", "Differs +2h 00m", "Missing", "Not on timesheet", or "". */
  checkText: string
  /** "Timesheet 35h 00m": what it was checked against. */
  checkSub: string | null
}

export interface InvoiceDetails {
  kind: 'builder' | 'own_file' | 'portal'
  /** What they typed (own file) or wrote (what it covers), label and value. */
  facts: { label: string; value: string }[]
  /** Builder and portal: their lines, then reimbursements, then timesheet clients left out. */
  lines: DetailRow[]
  /** Own file: the check rows (hours in all, reimbursements left out, the total), as compareInvoice reads them. */
  checks: CompareRow[]
  /** Builder and portal: the total row under the lines. */
  total: { amount: string; expected: string | null; check: Check; checkText: string }
  note: string | null
  confirmed: string | null
}

/** The word a check row reads. */
export function checkWord(c: Check, difference = ''): string {
  return c === 'match' ? 'Matches' : c === 'on-file' ? '-' : c === 'differs' ? `Differs${difference ? ` ${difference}` : ''}` : c === 'only-timesheet' ? 'Missing' : 'Not on timesheet'
}

/** Everything the contractor sent, with the check beside each part. */
export function invoiceDetails(x: DetailsInput, cmp: Comparison = compareInvoice(x)): InvoiceDetails {
  const madeBy = x.invoice.madeBy
  const kind: InvoiceDetails['kind'] = madeBy === 'own_file' ? 'own_file' : madeBy === 'builder' ? 'builder' : 'portal'
  const hourly = x.pay.kind === 'hourly'
  const onIt = (label: string) => x.invoice.reimbursements.includes(label)
  const ticked = x.reimbursements.filter(r => onIt(r.label))
  const reimb = ticked.reduce((n, r) => n + r.amount, 0)
  const tSeconds = x.timesheet.reduce((n, c) => n + c.seconds, 0)
  const facts: InvoiceDetails['facts'] = []
  const lines: DetailRow[] = []
  const advDue = x.invoice.madeBy == null ? [] : x.advances ?? []
  const advSum = advDue.reduce((n, a) => n + a.amount, 0)
  const bonDue = x.invoice.madeBy == null ? [] : x.bonuses ?? []
  const bonSum = bonDue.reduce((n, b) => n + b.amount, 0)
  const plus = `${reimb ? ` + ${usd(reimb)} in reimbursements` : ''}${bonSum ? ` + ${usd(bonSum)} in bonuses` : ''}${advSum ? ` - ${usd(advSum)} in advance installments` : ''}`
  const expected = cmp.total.check === 'on-file'
    ? 'No rate or amount on file to check it against.'
    : hourly
      ? `Expected ${cmp.total.timesheet}: ${hm(tSeconds)} on the timesheet at ${usd((x.pay as { rate: number }).rate)}${plus}`
      : `Expected ${cmp.total.timesheet}: the amount on file${plus}`
  const total = { amount: usd(x.invoice.total), expected, check: cmp.total.check, checkText: checkWord(cmp.total.check, cmp.total.difference) }

  if (kind === 'own_file') {
    facts.push({ label: 'Their invoice number', value: x.stated.theirNumber ?? '-' })
    if (hourly || x.stated.hours != null) facts.push({ label: 'Hours on it', value: x.stated.hours == null ? '-' : hm(Math.round(x.stated.hours * 3600)) })
    facts.push({ label: 'Total (USD)', value: usd(x.stated.total ?? x.invoice.total) })
    if (x.stated.covers?.trim()) facts.push({ label: 'What it covers', value: x.stated.covers.trim() })
    facts.push({ label: 'Reimbursements on it', value: ticked.length ? ticked.map(r => `${r.label} (${usd(r.amount)})`).join(', ') : 'None' })
    if (advDue.length) facts.push({ label: 'Advance installments to take off', value: advDue.map(a => `${a.label} (-${usd(a.amount)})`).join(', ') })
    if (bonDue.length) facts.push({ label: 'Bonuses to add', value: bonDue.map(b => `${b.label} (+${usd(b.amount)})`).join(', ') })
    // The per-client timesheet rows are left out: the timesheet card lists the hours by client. Each advance installment and bonus stays.
    const isAdv = (label: string) => advDue.some(a => a.label === label) || bonDue.some(b => b.label === label)
    const checks = [...cmp.rows.filter(r => r.check !== 'on-file' && (r.label === 'Hours in all' || isAdv(r.label) || r.check !== 'match')), cmp.total]
    return { kind, facts, lines, checks, total, note: null, confirmed: x.confirmed }
  }

  if (x.stated.covers?.trim()) facts.push({ label: 'What it covers', value: x.stated.covers.trim() })
  const sold = x.lines.filter(l => kind === 'portal' || (l.kind !== 'reimbursement' && l.kind !== 'advance' && l.kind !== 'bonus'))

  if (kind === 'portal') {
    for (const l of sold) lines.push({
      description: l.description, sub: null, hours: l.hoursSeconds ? hm(l.hoursSeconds) : '-', rate: l.rate != null ? usd(l.rate) : '-', amount: usd(l.amount),
      check: null, checkText: '', checkSub: null,
    })
    return { kind, facts, lines, checks: [], total, note: "Made by the portal from this timesheet before November 4, 2026: the hours are the timesheet's.", confirmed: x.confirmed }
  }

  // Built in the portal: each line beside the timesheet's hours for its client. Lines typed by hand
  // name no client of the timesheet: then the hours are checked in all, below the lines (compareInvoice).
  const sheet = new Set(x.timesheet.map(c => c.client))
  const hourLines = sold.filter(l => l.hoursSeconds && l.client)
  const typed = hourLines.length > 0 && hourLines.every(l => !sheet.has(l.client!))
  const invByClient = new Map<string, number>()
  for (const l of sold) if (l.hoursSeconds && l.client) invByClient.set(l.client, (invByClient.get(l.client) ?? 0) + l.hoursSeconds)
  for (const l of sold) {
    const row: DetailRow = {
      description: l.description, sub: null, hours: l.hoursSeconds ? hm(l.hoursSeconds) : '-', rate: l.rate != null ? usd(l.rate) : '-', amount: usd(l.amount),
      check: null, checkText: '', checkSub: null,
    }
    if (hourly && typed) { row.check = 'on-file'; row.checkText = checkWord('on-file') }
    else if (hourly && l.hoursSeconds && l.client) {
      const t = x.timesheet.find(c => c.client === l.client)?.seconds ?? 0
      const iv = invByClient.get(l.client) ?? 0
      const several = sold.filter(o => o.client === l.client && o.hoursSeconds).length > 1
      if (!t) { row.check = 'only-invoice'; row.checkText = checkWord('only-invoice') }
      else {
        const same = sameSeconds(t, iv)
        row.check = same ? 'match' : 'differs'
        row.checkText = checkWord(row.check, same ? '' : signed(gap(t, iv), hm))
        row.checkSub = `Timesheet ${hm(t)}${several ? `, ${hm(iv)} on its lines` : ''}`
      }
    } else if (hourly) { row.check = 'on-file'; row.checkText = checkWord('on-file') }
    lines.push(row)
  }
  for (const r of x.reimbursements) {
    const on = onIt(r.label)
    lines.push({
      description: `Reimbursement ${r.label}`, sub: on ? null : `Not on the invoice: approved ${usd(r.amount)}`, hours: '-', rate: '-', amount: on ? usd(r.amount) : '-',
      check: on ? 'match' : 'only-timesheet', checkText: checkWord(on ? 'match' : 'only-timesheet'), checkSub: null,
    })
  }
  // Bonuses (December 2026): each its own row, as the check reads it. Missing: their invoice leaves out the +amount.
  for (const b of bonDue) {
    const row = cmp.rows.find(r => r.label === b.label)
    const on = row?.check === 'match'
    lines.push({
      description: b.label, sub: on ? 'From True North' : `Missing +${usd(b.amount)}: the bonus is due on this invoice`, hours: '-', rate: '-', amount: on ? `+${usd(b.amount)}` : '-',
      check: on ? 'match' : 'only-timesheet', checkText: checkWord(on ? 'match' : 'only-timesheet'), checkSub: null,
    })
  }
  // Advance installments (December 2026): each its own row, as the check reads it.
  for (const a of advDue) {
    const row = cmp.rows.find(r => r.label === a.label)
    const on = row?.check === 'match'
    lines.push({
      description: a.label, sub: on ? null : `Not taken off: -${usd(a.amount)} is due on this invoice`, hours: '-', rate: '-', amount: on ? `-${usd(a.amount)}` : '-',
      check: on ? 'match' : 'only-timesheet', checkText: checkWord(on ? 'match' : 'only-timesheet'), checkSub: null,
    })
  }
  if (hourly && !typed) {
    for (const c of x.timesheet) {
      if (!c.seconds || invByClient.has(c.client)) continue
      lines.push({ description: c.client, sub: 'Not on the invoice', hours: '-', rate: '-', amount: '-', check: 'only-timesheet', checkText: checkWord('only-timesheet'), checkSub: `Timesheet ${hm(c.seconds)}` })
    }
  }
  const inAll = typed ? cmp.rows.filter(r => r.label === 'Hours in all') : []
  return { kind, facts, lines, checks: inAll, total, note: null, confirmed: x.confirmed }
}


// ── Hours as people type them (Benjamin, owner, 1 December 2026) ────────────

/**
 * The hours someone typed, in hours: "40.25" and "40,25" as decimals, and
 * "40:15", "40h 15m", "40h15" or "40h" as hours and minutes. Benjamin wrote
 * "40.15" for 40 hours 15 minutes, which as a decimal is 40h 09m: the field
 * now takes the clock form too and says how it read the number (hoursWords).
 * Null when it is not a number of hours. Pure.
 */
export function parseHours(text: string): number | null {
  const s = text.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!s) return null
  const clock = /^(\d{1,4}):([0-5]?\d)$/.exec(s)
  if (clock) return Number(clock[1]) + Number(clock[2]) / 60
  const hm = /^(\d{1,4}(?:[.,]\d+)?) ?h(?:ours?|rs?)?(?: ?(\d{1,2}) ?m(?:in(?:utes?)?)?)?$/.exec(s) ?? /^(\d{1,4}) ?h ?(\d{1,2})$/.exec(s)
  if (hm) {
    const m = hm[2] ? Number(hm[2]) : 0
    return m < 60 ? Number(hm[1].replace(',', '.')) + m / 60 : null
  }
  const dec = /^\d{1,4}(?:[.,]\d+)?$/.test(s) ? Number(s.replace(',', '.')) : NaN
  return Number.isFinite(dec) ? dec : null
}

/** "40h 15m": hours in words, to the minute, so the person sees how their number was read. Pure. */
export function hoursWords(hours: number): string {
  const m = Math.round(hours * 60)
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
}

/**
 * The hours stated on someone's own invoice, read the way they meant them.
 * Written before the field took "40:15", "40.15" meant 40 hours 15 minutes
 * (Benjamin, November 2026): when the decimal reading differs from the
 * timesheet and the hours.minutes reading is exactly the timesheet's, the
 * hours.minutes reading is the one. Anything else is kept as typed. Pure.
 */
export function statedHoursMeant(stated: number | null, timesheetHours: number): number | null {
  if (stated == null) return null
  const same = (a: number, b: number) => Math.abs(a - b) < 1 / 120
  if (same(stated, timesheetHours)) return stated
  const whole = Math.trunc(stated)
  const minutes = Math.round((stated - whole) * 100)
  if (minutes >= 60 || Math.abs((stated - whole) * 100 - minutes) > 1e-6) return stated
  const clock = whole + minutes / 60
  return same(clock, timesheetHours) ? clock : stated
}
