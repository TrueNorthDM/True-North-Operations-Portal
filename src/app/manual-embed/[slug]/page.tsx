// One guide of the System manual on its own, with no portal around it: what the
// floating guide shows over a page (GuideFloat; owner, 11 December 2026). The same
// reading rules as the manual's own page.

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireSurface } from '@/lib/access/resolve'
import { canRead, pageOf } from '@/lib/manual/registry'
import { ManualContent } from '@/components/manual/ManualContent'
import { GuideVideosProvider } from '@/components/manual/GuideVideos'
import { EmbedLinks } from '@/components/manual/EmbedLinks'

type Params = Promise<{ slug: string }>

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params
  return { title: `${pageOf('guides', slug)?.title ?? 'Guide'} · System manual` }
}

export default async function ManualEmbedRoute({ params }: { params: Params }) {
  const access = await requireSurface('manual')
  const { slug } = await params
  const page = pageOf('guides', slug)
  if (!page) notFound()
  const viewer = { superAdmin: access.can('man-runs'), admin: access.level === 'admin' || access.level === 'super_admin' }
  if (!canRead(page, viewer)) notFound()
  return (
    <main className="min-h-screen bg-white px-4 sm:px-5 py-4">
      <EmbedLinks />
      <GuideVideosProvider videos={page.videos ?? []} title={page.title}>
        <ManualContent slug={page.slug} superOnly={[]} />
      </GuideVideosProvider>
    </main>
  )
}
