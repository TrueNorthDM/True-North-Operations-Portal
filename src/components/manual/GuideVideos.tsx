'use client'

/**
 * A guide page's videos beside its header (owner, 18 November 2026, option C):
 * the shell hands the page's videos down, and the guide's header puts one on its
 * right, beside the title and the opening text (under it on narrower windows).
 * Two or more sit side by side under the opening text, so no blank column is
 * left beside the text. A page with no videos keeps its plain header.
 */

import { createContext, useContext, type ReactNode } from 'react'
import type { ManualVideoRef } from '@/lib/manual/registry'
import { VimeoPlayer } from './ManualVideo'
import { OpenOnPage } from './OpenOnPage'

// `slug`: the guide, for "Open on the ... page" beside its title (owner, 11 December 2026); none inside the floating guide.
const Videos = createContext<{ videos: readonly ManualVideoRef[]; title: string; slug?: string }>({ videos: [], title: '' })

export function GuideVideosProvider({ videos, title, slug, children }: { videos: readonly ManualVideoRef[]; title: string; slug?: string; children: ReactNode }) {
  return <Videos value={{ videos, title, slug }}>{children}</Videos>
}

/** A video that belongs to one part of the guide, at the start of that part (owner, 6 December 2026). */
export function SectionVideo({ section }: { section: string }) {
  const { videos, title } = useContext(Videos)
  const v = videos.find(x => x.section === section)
  if (!v) return null
  return <div className="mt-3 max-w-[640px]"><VimeoPlayer video={v} title={`${title}, ${section}`} /></div>
}

export function GuideHeaderFrame({ children: text }: { children: ReactNode }) {
  const all = useContext(Videos)
  const { title } = all
  const videos = all.videos.filter(v => !v.section)
  // The guide's page, with the guide floating over it: on the right of the title, above it on a phone.
  const children = all.slug ? <><div className="flex justify-end md:absolute md:right-0 md:top-0 md:z-[1] order-first md:order-none"><OpenOnPage slug={all.slug} /></div>{text}</> : text
  if (!videos.length) return <header className="relative flex flex-col gap-2">{children}</header>
  if (videos.length > 1) return (
    <header className="relative flex flex-col gap-2">
      {children}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-3 max-w-[912px]">
        {videos.map(v => <VimeoPlayer key={v.vimeo} video={v} title={title} />)}
      </div>
    </header>
  )
  return (
    <header className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_440px] gap-x-8 gap-y-5 items-start">
      <div className="relative flex flex-col gap-2 min-w-0">{children}</div>
      <div className="flex flex-col gap-4 min-w-0 max-w-[560px] xl:max-w-none">
        {videos.map(v => <VimeoPlayer key={v.vimeo} video={v} title={title} />)}
      </div>
    </header>
  )
}
