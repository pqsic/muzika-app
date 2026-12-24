import { useEffect, useState } from 'react'
import type { Post } from '../types'
import { FEED_PAGE, getFeed } from '../api/api'
import { Composer } from '../components/Composer'
import { FollowingSongs, FriendsOfFriends, NowListeningStrip, SimilarPeople, WeeklyMix } from '../components/HomeWidgets'
import { PostCard } from '../components/PostCard'

export function HomePage() {
  const [feed, setFeed] = useState<Post[] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [failed, setFailed] = useState(false)
  const [version, setVersion] = useState(0) // raste kad nekoga zapratim: feed se mijenja

  useEffect(() => {
    let current = true
    getFeed().then(
      (page) => {
        if (!current) return
        setFeed(page)
        setHasMore(page.length === FEED_PAGE)
        setFailed(false)
      },
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [version])

  const loadMore = async () => {
    const lastId = feed?.at(-1)?.id
    if (!lastId) return
    try {
      const page = await getFeed(lastId)
      // Ako se feed u međuvremenu promijenio, ova strana više ne pripada na kraj
      setFeed((f) => (f?.at(-1)?.id === lastId ? [...f, ...page] : f))
      setHasMore(page.length === FEED_PAGE)
    } catch {
      setFailed(true)
    }
  }
  const refresh = () => setVersion((v) => v + 1)

  return (
    <>
      <NowListeningStrip version={version} />

      <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-8 max-lg:grid-cols-1">
        <div>
          <Composer onPosted={(p) => setFeed((f) => [p, ...(f ?? [])])} />

          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="font-display text-2xl font-bold">Šta dijele prijatelji</h2>
            <span className="text-sm text-muted">Najnovije</span>
          </div>

          {failed && <p className="mb-4 text-coral">Feed se nije učitao. Provjeri da li backend radi.</p>}
          {feed === null && !failed && <p className="text-muted">Učitavam feed…</p>}
          {feed?.length === 0 && <p className="text-muted">Zaprati nekoga da vidiš njihove objave.</p>}
          {feed?.map((p) => <PostCard key={p.id} post={p} onDeleted={() => setFeed((f) => f?.filter((x) => x.id !== p.id) ?? null)} />)}
          {hasMore && (
            <button type="button" onClick={loadMore} className="w-full cursor-pointer rounded-full border border-line bg-paper py-3 font-semibold hover:border-ink">
              Učitaj još
            </button>
          )}
        </div>

        <aside>
          <WeeklyMix />
          <FollowingSongs version={version} />
          <SimilarPeople onFollow={refresh} />
          <FriendsOfFriends onFollow={refresh} />
        </aside>
      </div>
    </>
  )
}
