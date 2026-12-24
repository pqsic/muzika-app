import { useEffect, useState } from 'react'
import { IconPlayerPlayFilled } from '@tabler/icons-react'
import { Link } from 'react-router-dom'
import type { UserSummary } from '../types'
import { getFriendsOfFriends, getNowListening, getSimilarUsers, getSongsFromFollowing, getWeeklyMix, toggleFollow } from '../api/api'
import { usePlayer } from '../player/PlayerContext'
import { useSession } from '../session/SessionContext'
import { useLoad } from '../useLoad'
import { Avatar } from './Avatar'
import { SongRow } from './SongRow'
import { cx, namesAndMore, timeAgo } from '../utils'

/** "Ko trenutno sluša" — Cassandra (now_listening_by_user, TTL 5 min) + Neo4j (kad je ko zadnji put slušao) */
export function NowListeningStrip({ version }: { version: number }) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 15_000) // da se vidi kad neko pusti pjesmu
    return () => clearInterval(t)
  }, [])
  const items = useLoad(`${version}-${tick}`, getNowListening).last ?? []

  return (
    <div className="mb-8 flex gap-5.5 overflow-x-auto pb-2">
      {items.map(({ friend, song, lastSeen }) => (
        <Link key={friend.id} to={`/u/${friend.username}`} className="flex min-w-19.5 flex-col items-center gap-2">
          <span className={cx('rounded-full border-[2.5px] p-[3px]', song ? 'border-coral' : 'border-line')}>
            <Avatar user={friend} size={62} link={false} />
          </span>
          <small className="text-center text-xs leading-snug text-muted">
            <b className="block font-semibold text-ink">{friend.username}</b>
            {song ? song.title : timeAgo(lastSeen)}
          </small>
        </Link>
      ))}
    </div>
  )
}

/** "Tvoj sedmični mix" — Neo4j N4 (collaborative filtering) */
export function WeeklyMix() {
  const player = usePlayer()
  const { likesVersion } = useSession()
  const mix = useLoad(`mix-${likesVersion}`, getWeeklyMix).last ?? [] // novi lajk = nove preporuke

  return (
    <div className="relative mb-5 overflow-clip rounded-3xl bg-ink p-6 text-white">
      <span className="absolute -top-22 -right-20 size-55 rounded-full bg-coral" />
      <span className="absolute top-10 right-10 size-30 rounded-full bg-sun opacity-90 mix-blend-screen" />
      <div className="relative">
        <small className="text-xs tracking-wider uppercase opacity-70">Napravljeno za tebe</small>
        <h3 className="mt-17 mb-1.5 font-display text-[28px] leading-none font-bold">
          Tvoj sedmični
          <br />
          mix
        </h3>
        <p className="mb-4.5 text-sm opacity-75">{mix.length} pjesama koje vole ljudi sličnog ukusa</p>
        <button
          type="button"
          disabled={!mix.length}
          onClick={() => mix[0] && player.play(mix[0], undefined, mix)}
          className="flex cursor-pointer items-center gap-2 rounded-full bg-white px-5 py-2.5 font-semibold text-ink"
        >
          <IconPlayerPlayFilled size={16} />
          Pusti mix
        </button>
        <ul className="mt-5 space-y-1.5 text-sm">
          {mix.slice(0, 5).map((s) => (
            <li key={s.id} className="flex justify-between gap-3 opacity-80">
              <span className="truncate">{s.title}</span>
              <span className="max-w-1/2 shrink-0 truncate opacity-70">{s.artist}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** "Vole ljudi koje pratiš" — Neo4j N13. `version` raste kad nekoga zapratim ili otpratim. */
export function FollowingSongs({ version }: { version: number }) {
  const { likesVersion } = useSession()
  const items = useLoad(`${version}-${likesVersion}`, getSongsFromFollowing).last ?? []
  if (!items.length) return null
  const queue = items.map((i) => i.song)

  return (
    <div className="mb-5 rounded-3xl border border-line bg-paper p-5">
      <h3 className="mb-2 font-display text-lg font-bold">Vole ljudi koje pratiš</h3>
      <ul className="-mx-2">
        {items.map(({ song, people, via }) => (
          <SongRow key={song.id} song={song} queue={queue} detail={namesAndMore(via, people)} className="hover:bg-cream" />
        ))}
      </ul>
    </div>
  )
}

interface Suggestion {
  user: UserSummary
  detail: string
  percent?: number
}

/** Lista ljudi sa dugmetom "Prati". Zapraćeni ostaju na listi do osvježavanja, da se može predomisliti. */
function PeopleCard({ title, people, onFollow }: { title: string; people: Suggestion[]; onFollow: () => void }) {
  const [followed, setFollowed] = useState<Record<string, boolean>>({})
  if (!people.length) return null

  const follow = async (username: string) => {
    const next = !followed[username]
    setFollowed((f) => ({ ...f, [username]: next }))
    try {
      await toggleFollow(username, next)
      onFollow() // feed je dopunjen ili očišćen
    } catch {
      setFollowed((f) => ({ ...f, [username]: !next }))
    }
  }

  return (
    <div className="mb-5 rounded-3xl border border-line bg-paper p-5">
      <h3 className="mb-3.5 font-display text-lg font-bold">{title}</h3>
      {people.map(({ user, detail, percent }) => (
        <div key={user.id} className="flex items-center gap-3 py-2">
          <Avatar user={user} size={42} />
          <div className="min-w-0 flex-1">
            <Link to={`/u/${user.username}`} className="block truncate font-semibold hover:underline">
              {user.username}
            </Link>
            <span className="block text-[13px] text-muted">{detail}</span>
            {percent !== undefined && (
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-cream">
                <div className="h-full rounded-full bg-teal" style={{ width: `${percent}%` }} />
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => follow(user.username)}
            className={cx(
              'cursor-pointer rounded-full px-3.5 py-1.5 text-[13px] font-semibold',
              followed[user.username] ? 'border border-line bg-paper text-ink' : 'bg-ink text-white',
            )}
          >
            {followed[user.username] ? 'Pratiš' : 'Prati'}
          </button>
        </div>
      ))}
    </div>
  )
}

/** "Ljudi sličnog ukusa" — Neo4j N3 (Jaccard sličnost) */
export function SimilarPeople({ onFollow }: { onFollow: () => void }) {
  const { data } = useLoad('similar', getSimilarUsers)
  const people = (data ?? []).map((p) => ({ user: p.user, detail: `${p.matchPercent}% podudaranje`, percent: p.matchPercent }))
  return <PeopleCard title="Ljudi sličnog ukusa" people={people} onFollow={onFollow} />
}

/** "Možda poznaješ" — Neo4j N5 (prijatelji prijatelja) */
export function FriendsOfFriends({ onFollow }: { onFollow: () => void }) {
  const { data } = useLoad('fof', getFriendsOfFriends)
  const people = (data ?? []).slice(0, 5).map((p) => ({ user: p.user, detail: `Prate: ${namesAndMore(p.via, p.mutual)}` }))
  return <PeopleCard title="Možda poznaješ" people={people} onFollow={onFollow} />
}
