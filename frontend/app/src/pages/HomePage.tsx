import { useEffect, useState } from 'react'
import type { Post } from '../types'
import { getFeed } from '../api/api'
import { Composer } from '../components/Composer'
import { NowListeningStrip, SimilarPeople, WeeklyMix } from '../components/HomeWidgets'
import { PostCard } from '../components/PostCard'

export function HomePage() {
  const [feed, setFeed] = useState<Post[] | null>(null)

  useEffect(() => {
    void getFeed().then(setFeed)
  }, [])

  return (
    <>
      <NowListeningStrip />

      <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-8 max-lg:grid-cols-1">
        <div>
          <Composer onPosted={(p) => setFeed((f) => [p, ...(f ?? [])])} />

          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="font-display text-2xl font-bold">Šta dijele prijatelji</h2>
            <span className="text-sm text-muted">Najnovije</span>
          </div>

          {feed === null && <p className="text-muted">Učitavam feed…</p>}
          {feed?.length === 0 && <p className="text-muted">Zaprati nekoga da vidiš njihove objave.</p>}
          {feed?.map((p) => <PostCard key={p.id} post={p} />)}
        </div>

        <aside className="sticky top-24">
          <WeeklyMix />
          <SimilarPeople />
        </aside>
      </div>
    </>
  )
}
