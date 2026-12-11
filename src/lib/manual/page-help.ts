/**
 * The manual and the portal's pages, both ways (owner, 11 December 2026;
 * mockup "Manual popup"):
 *
 *   guide -> page   "Open on the Agenda page" in a guide takes you to its page
 *                   with the guide floating over it (OpenOnPage)
 *   page -> guide   the info icon beside a page's title opens that page's guide
 *                   floating over it (PageHelp)
 *
 * The floating guide (GuideFloat) shows the guide's own page in a frame
 * (/manual-embed/<slug>), at a part of it when the page is about one part
 * (Reviews: Your self-review, For reviewers), with Jump to for the other parts
 * or for the guides next to it (Agenda and Agenda settings). Pure.
 */

import { PAGES, type ManualPage } from './registry'

/** The page each guide is about: where its button goes, and the name it says. */
export const GUIDE_PAGE: Record<string, { href: string; name: string }> = {
  'home': { href: '/', name: 'Home' },
  'profile-and-settings': { href: '/settings', name: 'Settings' },
  'agenda': { href: '/agenda', name: 'Agenda' },
  'agenda-settings': { href: '/agenda/settings', name: 'Agenda settings' },
  'my-work': { href: '/my-work', name: 'My Work' },
  'report': { href: '/report', name: 'Report' },
  'my-team': { href: '/my-team', name: 'My Team' },
  'publishing-goals': { href: '/ops/publishing', name: 'Publishing Goals' },
  'client-reports': { href: '/ops/client-reports', name: 'Client Reports' },
  'client-report-i7': { href: '/ops/client-reports/i7', name: 'i7 report' },
  'client-report-project-hours': { href: '/ops/client-reports/project-hours', name: 'Project Hours' },
  'href-links': { href: '/seo/href-links', name: 'Href Links' },
  'time-off': { href: '/requests/time-off', name: 'Time off' },
  'reimbursements': { href: '/requests/reimbursements', name: 'Reimbursements' },
  'advances': { href: '/requests/advances', name: 'Advances' },
  'bonuses': { href: '/requests/bonuses', name: 'Bonuses' },
  'extra-hours': { href: '/requests/extra-hours', name: 'Extra hours' },
  'approvals': { href: '/clocky-hours/approvals', name: 'Approvals' },
  'directory': { href: '/directory', name: 'Directory' },
  'organization': { href: '/organization', name: 'Organization' },
  'history': { href: '/history', name: 'History' },
  'human-resources': { href: '/human-resources', name: 'Human Resources' },
  'annual-review': { href: '/human-resources/reviews', name: 'Reviews' },
  'company-settings': { href: '/admin/settings', name: 'Company settings' },
  'access-levels': { href: '/admin/access-levels', name: 'Access levels' },
  'notification-rules': { href: '/notifications', name: 'Notification rules' },
  'monday-and-automations': { href: '/admin/automations', name: 'Automations' },
  'north-time': { href: '/clocky-hours', name: 'Time entries' },
}

/** Pages whose address is not their guide's own: the guide, and the part of it the page is about. */
const MORE: { path: RegExp; slug: string; part?: string }[] = [
  { path: /^\/human-resources\/reviews\/priorities$/, slug: 'annual-review', part: 'for-the-vp-of-operations-the-ciso-and-hr' },
  { path: /^\/human-resources\/reviews\/\d+$/, slug: 'annual-review', part: 'your-self-review' },
  { path: /^\/human-resources\/reviews$/, slug: 'annual-review', part: 'for-reviewers' },
  { path: /^\/requests\/reimbursements\/[^/]+$/, slug: 'reimbursements' },
  { path: /^\/directory\/[^/]+$/, slug: 'directory' },
  { path: /^\/seo\/href-links\/(aaaf|hfa)$/, slug: 'href-links' },
  { path: /^\/settings\/.+$/, slug: 'profile-and-settings' },
  { path: /^\/admin\/monday-links$/, slug: 'monday-and-automations' },
]

export interface HelpTarget { slug: string; part?: string }

/** The guide a page has, if any: the info icon shows only then. Home has its own greeting, so no icon there. */
export function helpFor(pathname: string | null | undefined): HelpTarget | null {
  const path = (pathname ?? '').replace(/\/+$/, '') || '/'
  if (path === '/') return null
  for (const m of MORE) if (m.path.test(path)) return { slug: m.slug, ...(m.part ? { part: m.part } : {}) }
  for (const [slug, g] of Object.entries(GUIDE_PAGE)) if (g.href === path) return { slug }
  return null
}

/** "Your self-review" -> "your-self-review": a part's anchor in its guide (Part in AnnualReviewGuide). */
export const partId = (title: string): string => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** The parts of a guide that has them, in order: Jump to in the floating guide. */
export const PARTS: Record<string, readonly { title: string; label: string }[]> = {
  'annual-review': [
    { title: 'Your self-review', label: 'Your self-review' },
    { title: 'For reviewers', label: 'For reviewers' },
    { title: 'Two reviewers', label: 'Two reviewers' },
    { title: 'For the VP of Operations, the CISO and HR', label: 'VP, CISO and HR' },
    { title: 'The 6-month check-in', label: 'The 6-month check-in' },
  ],
}

export interface JumpTo { key: string; label: string; slug: string; part?: string }

/**
 * Jump to in the floating guide: its parts (Annual review), or the guides
 * next to it, a guide and the ones under it (Agenda, Agenda settings).
 */
export function jumpsFor(slug: string, pages: readonly ManualPage[] = PAGES): JumpTo[] {
  const parts = PARTS[slug]
  if (parts) return parts.map(p => ({ key: partId(p.title), label: p.label, slug, part: partId(p.title) }))
  const me = pages.find(p => p.tab === 'guides' && p.slug === slug)
  if (!me) return []
  const root = me.parent ?? me.slug
  const family = pages.filter(p => p.tab === 'guides' && (p.slug === root || p.parent === root))
  return family.length > 1 ? family.map(p => ({ key: p.slug, label: p.title, slug: p.slug })) : []
}

/** A guide's title, for the floating guide's bar. */
export const guideTitle = (slug: string, pages: readonly ManualPage[] = PAGES): string =>
  pages.find(p => p.tab === 'guides' && p.slug === slug)?.title ?? 'Manual'
