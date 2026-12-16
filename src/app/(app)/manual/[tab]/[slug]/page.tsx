// One page of the System manual (owner, 4 November 2026): a guide or a page
// of Behind the portal, in the manual's frame. Open to everyone (the manual
// item is always on); the Super Admins only pages ask for How it runs
// (man-runs), as that tab did: they name the server, its accounts and keys;
// the Admin guides need the Admin level or above.

import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { previewHref } from '@/lib/auth/view-as-server'
import { requireSurface } from '@/lib/access/resolve'
import { CATALOGUE, ITEM } from '@/lib/access/catalogue'
import { canRead, isTab, pageOf } from '@/lib/manual/registry'
import { ManualShell } from '@/components/manual/ManualShell'
import { ManualContent } from '@/components/manual/ManualContent'
import { WhatsNew } from '@/components/manual/WhatsNew'
import { loadWhatsNew, pinnedCount } from '@/lib/whats-new/data'
import { markWhatsNewSeen } from '../../actions'
import type { ManualPage } from '@/lib/manual/registry'

/** What's new (owner, 16 December 2026): its own page at the top of the guides, outside the reading order. */
const WHATS_NEW: ManualPage = { slug: 'whats-new', tab: 'guides', group: 'Portal updates', title: "What's new" }

/**
 * The catalogue's Super Admin only items, for the Access model page. Read here
 * on the server because client code never imports the catalogue (it names
 * every page, Super Admin ones included). A tab or action reads with its
 * page: "Company settings > APIs & tokens".
 */
function superOnlyLabels(): string[] {
  return CATALOGUE.filter(i => i.superOnly).map(i => {
    const label = i.label.replace(', with Check a person, Exceptions and the change log', '')
    const parent = i.parent ? ITEM.get(i.parent) : undefined
    return (i.kind === 'tab' || i.kind === 'action') && parent ? `${parent.label} > ${label}` : label
  })
}

type Params = Promise<{ tab: string; slug: string }>

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { tab, slug } = await params
  const page = tab === 'guides' && slug === WHATS_NEW.slug ? WHATS_NEW : isTab(tab) ? pageOf(tab, slug) : null
  return { title: page ? `${page.title} · System manual` : 'System manual' }
}

export default async function ManualPageRoute({ params }: { params: Params }) {
  const access = await requireSurface('manual')
  const { tab, slug } = await params
  const viewer = { superAdmin: access.can('man-runs'), admin: access.level === 'admin' || access.level === 'super_admin' }
  const count = await pinnedCount(access.personId ?? null, viewer).catch(() => null)
  const pinned = { slug: WHATS_NEW.slug, title: WHATS_NEW.title, href: '/manual/guides/whats-new', count }
  if (tab === 'guides' && slug === WHATS_NEW.slug) {
    const nights = await loadWhatsNew(viewer)
    return (
      <ManualShell tab="guides" page={WHATS_NEW} viewer={viewer} pinned={{ ...pinned, count: null }}>
        <WhatsNew nights={nights} markSeen={markWhatsNewSeen} />
      </ManualShell>
    )
  }
  const page = isTab(tab) ? pageOf(tab, slug) : null
  if (!page) notFound()
  if (!canRead(page, viewer)) redirect(await previewHref('/manual'))
  return (
    <ManualShell tab={page.tab} page={page} viewer={viewer} pinned={pinned}>
      <ManualContent slug={page.slug} superOnly={page.slug === 'access-model' ? superOnlyLabels() : []} />
    </ManualShell>
  )
}
