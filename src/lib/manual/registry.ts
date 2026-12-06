/**
 * The System manual's pages (owner, 4 November 2026): two tabs, Guides (a
 * tutorial for each module, for everyone) and Behind the portal (how it
 * works, with a group for Super Admins only). Each page has its own address,
 * /manual/<tab>/<slug>. The drawer shows each tab's groups in this order, with
 * a rule between them, and the pages of a group A to Z; a page with a
 * `parent` sits under it. A new page only needs a line here and its content
 * in components/manual/ManualContent.tsx.
 */

export type ManualTab = 'guides' | 'behind'

export interface ManualPage {
  slug: string
  tab: ManualTab
  group: string
  title: string
  /** A step of a bigger guide: listed under it in the drawer. */
  parent?: string
  /** About how long it takes to read. */
  minutes?: number
  /** Super Admins only (the server, its accounts and keys). */
  superOnly?: boolean
  /** Admins and Super Admins only (the Admin guides). */
  adminOnly?: boolean
  /**
   * The page's tutorial videos on Vimeo (owner, 17 and 18 November 2026). They
   * play beside a guide's header (GuideHeader); North Time's videos sit in their
   * own parts of NorthTimeManual instead.
   */
  videos?: readonly ManualVideoRef[]
}

/**
 * One tutorial video: the end of its vimeo.com link, the number and, for an
 * unlisted video, its code after the slash ("1247981310/791d71cdbe"), and an
 * optional label above it when a page has videos for different people.
 */
export interface ManualVideoRef { vimeo: string; label?: string; /** Plays at the start of the guide's part with this title, not beside the header (owner, 6 December 2026). */ section?: string }

/** Who reads the manual: what their level lets them see of it. */
export interface ManualViewer { admin: boolean; superAdmin: boolean }
const sees = (p: ManualPage, v: ManualViewer) => (!p.superOnly || v.superAdmin) && (!p.adminOnly || v.admin)

export const TAB_LABEL: Record<ManualTab, string> = { guides: 'Guides', behind: 'Behind the portal' }

export const GROUPS: Record<ManualTab, readonly string[]> = {
  guides: ['Getting started', 'Your work', 'Tools', 'Requests', 'People', 'Admin', 'North Time'],
  behind: ['How the portal works', 'Super Admins only'],
}

const g = (group: string, slug: string, title: string, minutes?: number, more: Partial<ManualPage> = {}): ManualPage => ({ slug, tab: 'guides', group, title, minutes, ...more })

export const PAGES: readonly ManualPage[] = [
  g('Getting started', 'getting-around', 'Getting around', 4),
  g('Getting started', 'home', 'Home', 3),
  g('Getting started', 'where-do-i-find', 'Where do I find...', 2),
  g('Getting started', 'profile-and-settings', 'Your profile & settings', 4),
  g('Your work', 'agenda', 'Agenda', 4),
  g('Your work', 'agenda-settings', 'Agenda settings and Google', 4, { parent: 'agenda' }),
  g('Your work', 'my-work', 'My Work', 5),
  g('Your work', 'report', 'Report', 5, { parent: 'my-work' }),
  g('Your work', 'my-team', 'My Team', 3, { parent: 'my-work' }),
  g('Tools', 'publishing-goals', 'Publishing Goals', 4),
  g('Tools', 'client-reports', 'Client Reports', 3),
  g('Tools', 'client-report-i7', 'i7 report', 6, { parent: 'client-reports' }),
  g('Tools', 'client-report-project-hours', 'Project Hours & Others', 5, { parent: 'client-reports' }),
  g('Tools', 'href-links', 'Href Links', 5),
  g('Requests', 'time-off', 'Time off', 4, { videos: [{ vimeo: '1247981310/791d71cdbe' }] }),
  g('Requests', 'reimbursements', 'Reimbursements', 5, { videos: [{ vimeo: '1247981307/1e85a093b9' }] }),
  g('Requests', 'advances', 'Advances', 5, { videos: [{ vimeo: '1252394801/0529486409' }] }),
  g('Requests', 'bonuses', 'Bonuses', 4, { videos: [{ vimeo: '1252396111/6d807df8f0' }] }),
  g('Requests', 'extra-hours', 'Extra hours', 3, { videos: [{ vimeo: '1247981235/a54bdea76c' }] }),
  g('Requests', 'approvals', 'Approvals', 4, { videos: [{ vimeo: '1247981238/fa528c07d6' }] }),
  g('People', 'directory', 'Directory', 6),
  g('People', 'organization', 'Organization', 2),
  g('People', 'history', 'History', 2),
  g('People', 'human-resources', 'Human Resources', 4),
  g('People', 'annual-review', 'Annual review', 10, { videos: [
    { vimeo: '1253065286/b559e14660', section: 'Your self-review' },
    { vimeo: '1253065285/d9ca70a7b1', section: 'For reviewers' },
    { vimeo: '1253065284/ac662194e7', section: 'The 6-month check-in' },
  ] }),
  g('Admin', 'company-settings', 'Company settings', 7, { adminOnly: true }),
  g('Admin', 'access-levels', 'Access levels and View Stage', 7, { adminOnly: true }),
  g('Admin', 'notification-rules', 'Notification rules', 3, { adminOnly: true }),
  g('Admin', 'monday-and-automations', 'Monday accounts and Automations', 5, { adminOnly: true }),
  // North Time's pages follow the rules leadership decided on 4 November 2026.
  g('North Time', 'north-time', 'North Time'),
  g('North Time', 'north-time-quick-start', 'North Time quick start'),
  g('North Time', 'send-an-invoice', 'Sending an invoice without the portal', 3, { videos: [
    { vimeo: '1247945675/5690e18968', label: 'For contractors' },
    { vimeo: '1247981269/a3c7eef94e', label: 'For Admins' },
  ] }),
  { slug: 'overview', tab: 'behind', group: 'How the portal works', title: 'Overview' },
  { slug: 'pages-and-sections', tab: 'behind', group: 'How the portal works', title: 'Pages & sections' },
  { slug: 'access-model', tab: 'behind', group: 'How the portal works', title: 'Access model' },
  { slug: 'how-monday-feeds-it', tab: 'behind', group: 'How the portal works', title: 'How Monday feeds it' },
  { slug: 'data-sources', tab: 'behind', group: 'How the portal works', title: 'Data sources' },
  { slug: 'moving-from-tsheets', tab: 'behind', group: 'How the portal works', title: 'Moving from TSheets' },
  { slug: 'how-it-runs', tab: 'behind', group: 'Super Admins only', title: 'How it runs', superOnly: true },
]

export const isTab = (t: string): t is ManualTab => t === 'guides' || t === 'behind'

export type NavPage = ManualPage & { children: ManualPage[] }

const az = <T extends { title: string }>(xs: T[]) => xs.sort((a, b) => a.title.localeCompare(b.title))

/** A tab's drawer: its groups in order, each with its pages A to Z, steps under their guide. */
export function drawerFor(tab: ManualTab, viewer: ManualViewer): { group: string; pages: NavPage[] }[] {
  const mine = PAGES.filter(p => p.tab === tab && sees(p, viewer))
  return GROUPS[tab]
    .map(group => ({
      group,
      pages: az(mine.filter(p => p.group === group && !p.parent))
        .map(p => ({ ...p, children: az(mine.filter(c => c.parent === p.slug)) })),
    }))
    .filter(g => g.pages.length)
}

/** The pages of a tab in reading order (the drawer, top to bottom), for Previous and Next. */
export function readingOrder(tab: ManualTab, viewer: ManualViewer): ManualPage[] {
  return drawerFor(tab, viewer).flatMap(g => g.pages.flatMap(p => [p, ...p.children]))
}

export function pageOf(tab: ManualTab, slug: string): ManualPage | null {
  return PAGES.find(p => p.tab === tab && p.slug === slug) ?? null
}

/** Whether this viewer may open the page. */
export const canRead = (p: ManualPage, v: ManualViewer) => sees(p, v)

export const pageHref = (p: Pick<ManualPage, 'tab' | 'slug'>) => `/manual/${p.tab}/${p.slug}`
