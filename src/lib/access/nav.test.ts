import { describe, it, expect } from 'vitest'
import { buildRail, type ResolvedEntry } from './nav'
import { badgeText, hubCount, NAV_COUNT_LABEL, NAV_COUNTS, railCountKeys } from '@/lib/nav/counts'
import { canAs, rulesWithTools } from './simulate'
import type { AccessLevel } from './catalogue'

// The rail, resolved for each level by the access rule with nothing configured
// beyond the catalogue's starting answers (7 October 2026), and the given tools
// open to every team.

const railFor = (level: AccessLevel, tools: string[] = []) => {
  const can = canAs(level, { teams: [['t1', level === 'team_leader']], rules: rulesWithTools(tools) })
  return buildRail({ can, canTool: can })
}
const keys = (rail: ResolvedEntry[]) => rail.map(e => (e.kind === 'page' ? e.item.key : e.kind === 'hub' ? e.key : '|'))
const hub = (rail: ResolvedEntry[], key: string) =>
  rail.find((e): e is Extract<ResolvedEntry, { kind: 'hub' }> => e.kind === 'hub' && e.key === key)
const rows = (rail: ResolvedEntry[], key: string) => hub(rail, key)?.groups.flatMap(g => g.items.map(i => i.key)) ?? []

describe('the rail', () => {
  // The owner's order (25 October 2026): the day's work, messages, the company, Admin.
  it('gives a Super Admin everything, in the owner\'s order, with three rules', () => {
    expect(keys(railFor('super_admin'))).toEqual(['home', 'agenda', 'my-work', 'clocky', 'requests', '|', 'chat', 'emails', 'manual', 'tickets', '|', 'tools', 'people', '|', 'admin'])
  })

  // Clocky is for every level (16 October 2026: Time entries and the clock),
  // so a user sees it in the first group; not Admin. My Hours is gone.
  it('gives a user North Time, but neither Admin nor My Hours', () => {
    expect(keys(railFor('user', ['publishing']))).toEqual(['home', 'agenda', 'my-work', 'clocky', 'requests', '|', 'chat', 'emails', 'manual', 'tickets', '|', 'tools', 'people'])
  })

  // A rule with nothing on one side is not drawn, and never two in a row.
  it('leaves Tools off for someone with no tool open, and draws no rule for it', () => {
    const k = keys(railFor('user'))
    expect(k).not.toContain('tools')
    expect(k.some((x, i) => x === '|' && k[i + 1] === '|')).toBe(false)
    expect(k[0]).not.toBe('|')
    expect(k[k.length - 1]).not.toBe('|')
  })

  it('gives an Admin the Admin area and North Time, but not Access levels or View Stage', () => {
    const rail = railFor('admin')
    expect(rows(rail, 'admin')).not.toContain('access-levels')
    expect(rows(rail, 'admin')).not.toContain('view-stage')
    expect(rows(rail, 'admin')).toContain('company-settings')
    expect(keys(rail)).toContain('clocky')
  })

  // Settings is in the avatar menu, never on the rail.
  it('never puts Settings on the rail', () => {
    expect(keys(railFor('super_admin'))).not.toContain('settings')
  })

  it('shows only the tools open to them, in their groups', () => {
    const tools = hub(railFor('team_leader', ['href-links', 'publishing']), 'tools')!
    expect(tools.groups.map(g => [g.label, g.items.map(i => i.key)])).toEqual([
      ['SEO Tools', ['href-links']],
      ['Operations', ['publishing']],
    ])
  })

  // Two tools behind one row: either client report shows Client Reports.
  it('shows one Client Reports row for either client report', () => {
    for (const tool of ['i7-budget', 'grant-pass-report']) {
      const ops = hub(railFor('team_leader', [tool]), 'tools')!.groups.find(g => g.label === 'Operations')!
      expect(ops.items.map(i => i.key)).toEqual(['client-reports'])
    }
  })

  // Organization, Human Resources (everyone's own review and goals, since the
  // annual review of 3 November 2026) and History are for everyone signed in;
  // the Directory and Rates & Costs (its own row since 10A-2) follow their ticks.
  it('gives a user Organization, Human Resources and History, and a Team Leader the Directory too', () => {
    expect(rows(railFor('user'), 'people')).toEqual(['human-resources', 'history'])
    expect(rows(railFor('team_leader'), 'people')).toEqual(['directory', 'human-resources', 'history'])
    // Rates & Costs is everyone's money: Super Admins, and Finance (money lockdown, owner, 5 November 2026).
    expect(rows(railFor('admin'), 'people')).toEqual(['directory', 'human-resources', 'history'])
    expect(rows(railFor('super_admin'), 'people')).toEqual(['directory', 'rates', 'human-resources', 'history'])
  })

  it('opens Rates & Costs for Finance whatever their level', () => {
    const can = canAs('user', { teams: [['t1', false]], rules: rulesWithTools([]) })
    expect(rows(buildRail({ can, canTool: can, facts: new Set(['finance']) }), 'people')).toContain('rates')
    expect(rows(buildRail({ can, canTool: can, facts: new Set() }), 'people')).not.toContain('rates')
  })

  // The Clocky menu as the design handoff draws it (README "Clocky menu in
  // the rail"), filtered by level.
  // Invoices.dc.html: an employee gets no invoice, so the row is not in their menu.
  it('leaves Invoices out for someone without the invoices fact (an employee)', () => {
    const can = canAs('user', { teams: [['t1', false]], rules: rulesWithTools([]) })
    expect(rows(buildRail({ can, canTool: can, facts: new Set() }), 'clocky')).toEqual(['clocky-hours', 'clocky-reports', 'clocky-which-job'])
    expect(rows(buildRail({ can, canTool: can, facts: new Set(['invoices']) }), 'clocky')).toEqual(['clocky-hours', 'clocky-invoices', 'clocky-reports', 'clocky-which-job'])
  })

  it('gives each level its North Time rows, in the designed order', () => {
    expect(rows(railFor('super_admin'), 'clocky')).toEqual(['clocky-hours', 'clocky-approvals', 'clocky-whos-working', 'clocky-invoices', 'clocky-reports', 'clocky-which-job', 'clocky-safety', 'clocky-transition', 'clocky-import'])
    expect(rows(railFor('admin'), 'clocky')).toEqual(['clocky-hours', 'clocky-approvals', 'clocky-whos-working', 'clocky-invoices', 'clocky-reports', 'clocky-which-job', 'clocky-safety', 'clocky-transition', 'clocky-import'])
    expect(rows(railFor('team_leader'), 'clocky')).toEqual(['clocky-hours', 'clocky-approvals', 'clocky-whos-working', 'clocky-invoices', 'clocky-reports', 'clocky-which-job'])
    expect(rows(railFor('user'), 'clocky')).toEqual(['clocky-hours', 'clocky-invoices', 'clocky-reports', 'clocky-which-job'])
  })

  it('names the North Time rows and groups them as designed', () => {
    const clocky = hub(railFor('super_admin'), 'clocky')!
    expect(clocky.groups.map(g => [g.label, g.items.map(i => [i.label, i.href])])).toEqual([
      [null, [['Time entries', '/clocky-hours'], ['Approvals', '/clocky-hours/approvals'], ["Who's working", '/clocky-hours/whos-working'], ['Invoices', '/clocky-hours/invoices'], ['Reports', '/clocky-hours/reports']]],
      ['The module', [['Which job?', '/clocky-hours/which-job'], ['Clock safety', '/clocky-hours/safety'], ['TSheets transition', '/clocky-hours/transition'], ['Import', '/clocky-hours/import']]],
    ])
    expect(clocky.groups[0].items.find(i => i.key === 'clocky-approvals')?.count).toBe('approvals')
    // Finance's To pay sits on the row Finance opens (owner, 25 October 2026); the counter gives it to Finance alone.
    expect(clocky.groups[0].items.find(i => i.key === 'clocky-invoices')?.count).toBe('to-pay')
    expect(clocky.groups[0].items.find(i => i.key === 'clocky-reports')?.soon).toBeUndefined()
    expect(clocky.readiness).toBeUndefined()
  })

  it('tells each level what the North Time hub holds for them', () => {
    expect(hub(railFor('super_admin'), 'clocky')!.hint).toBe("The time module: everyone's hours, and the rules behind them.")
    expect(hub(railFor('admin'), 'clocky')!.hint).toBe("The time module: everyone's hours, and the rules behind them.")
    expect(hub(railFor('team_leader'), 'clocky')!.hint).toBe("Your hours and your team's. Clock in and Who's working also open from the top bar.")
    expect(hub(railFor('user'), 'clocky')!.hint).toBe('Your own hours: what you clocked, and the time you asked to add. Clock in opens from the top bar.')
  })

  it('lights a hub on every page under its rows', () => {
    const tools = hub(railFor('super_admin'), 'tools')!
    expect(tools.matches).toContain('/ops')
    expect(tools.matches).toContain('/seo')
    expect(hub(railFor('super_admin'), 'admin')!.matches).toContain('/admin')
  })

  it('lights only North Time on Approvals, though Requests has a shortcut to it', () => {
    const rail = railFor('super_admin')
    expect(hub(rail, 'clocky')!.matches).toContain('/clocky-hours/approvals')
    expect(hub(rail, 'requests')!.matches).not.toContain('/clocky-hours/approvals')
    expect(hub(rail, 'requests')!.groups.flatMap(g => g.items).map(i => i.key)).toContain('requests-approvals')
  })
})

// The attention counters (owner, 25 October 2026): a number on each rail icon
// whenever something in it needs the person.
describe('the rail counts', () => {
  const ALL = { approvals: 3, 'my-late': 5, 'integration-errors': 2, 'monday-unlinked': 4, 'automations-down': 1, 'no-rate': 2, 'to-pay': 4 } as const

  it('sums the distinct counts of a hub\'s visible rows', () => {
    const rail = railFor('super_admin')
    // Approvals, and To pay on Invoices.
    expect(hubCount(hub(rail, 'clocky')!, ALL)).toBe(3 + 4)
    // Requests repeats Approvals as a shortcut: its own hub shows it once.
    expect(hubCount(hub(rail, 'requests')!, ALL)).toBe(3)
    expect(hubCount(hub(rail, 'my-work')!, ALL)).toBe(5)
    expect(hubCount(hub(rail, 'people')!, ALL)).toBe(2)
    expect(hubCount(hub(rail, 'admin')!, ALL)).toBe(2 + 4 + 1)
    expect(hubCount(hub(rail, 'tools')!, ALL)).toBe(0)
  })

  it('adds nothing for a count not read yet, or a row the person does not have', () => {
    const rail = railFor('super_admin')
    expect(hubCount(hub(rail, 'admin')!, { 'monday-unlinked': 4 })).toBe(4)
    expect(hubCount(hub(rail, 'admin')!, {})).toBe(0)
    // A team leader has no Rates & Costs row, so People carries no money count.
    const people = hub(railFor('team_leader'), 'people')
    expect(people ? hubCount(people, ALL) : 0).toBe(0)
  })

  it('asks for each count the rail carries, once', () => {
    expect(railCountKeys(railFor('super_admin'))).toEqual([...NAV_COUNTS])
    expect(railCountKeys(railFor('team_leader'))).not.toContain('no-rate')
    expect(new Set(railCountKeys(railFor('super_admin'))).size).toBe(NAV_COUNTS.length)
  })

  it('caps the icon\'s number at 99+', () => {
    expect(badgeText(1)).toBe('1')
    expect(badgeText(99)).toBe('99')
    expect(badgeText(100)).toBe('99+')
    expect(badgeText(1234)).toBe('99+')
  })

  it('names what every count means', () => {
    for (const k of NAV_COUNTS) expect(NAV_COUNT_LABEL[k]).toBeTruthy()
  })
})
