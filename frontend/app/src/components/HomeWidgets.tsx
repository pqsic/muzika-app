import { useEffect, useState } from 'react'
import { IconPlayerPlayFilled } from '@tabler/icons-react'
import { Link } from 'react-router-dom'
import type { NowListening, SimilarUser, Song } from '../types'
import { getNowListening, getSimilarUsers, getWeeklyMix, toggleFollow } from '../api/api'
import { usePlayer } from '../player/PlayerContext'
import { Avatar } from './Avatar'
import { cx } from '../utils'

/** "Ko trenutno sluša" — Neo4j (koga pratim) + Cassandra (now_listening_by_user, TTL 5 min) */
export function NowListeningStrip() {
  const [items, setItems] = useState<NowListening[]>([])
  useEffect(() => {
    void getNowListening().then(setItems)
  }, [])

  return (
    <div className="mb-8 flex gap-5.5 overflow-x-auto pb-2">
      {items.map(({ friend, song, lastSeen }) => (
        <Link key={friend.id} to={`/u/${friend.username}`} className="flex min-w-19.5 flex-col items-center gap-2">
          <span className={cx('rounded-full border-[2.5px] p-[3px]', song ? 'border-coral' : 'border-line')}>
            <Avatar user={friend} size={62} link={false} />
          </span>
          <small className="text-center text-xs leading-snug text-muted">
            <b className="block font-semibold text-ink">{friend.username}</b>
            {song ? song.title : lastSeen}
          </small>
        </Link>
      ))}
    </div>
  )
}

/** "Tvoj sedmični mix" — Neo4j N4 (collaborative filtering) */
export function WeeklyMix() {
  const [mix, setMix] = useState<Song[]>([])
  const player = usePlayer()
  useEffect(() => {
    void getWeeklyMix().then(setMix)
  }, [])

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
          onClick={() => mix[0] && player.play(mix[0])}
          className="flex cursor-pointer items-center gap-2 rounded-full bg-white px-5 py-2.5 font-semibold text-ink"
        >
          <IconPlayerPlayFilled size={16} />
          Pusti mix
        </button>
        <ul className="mt-5 space-y-1.5 text-sm">
          {mix.slice(0, 3).map((s) => (
            <li key={s.id} className="flex justify-between opacity-80">
              <span>{s.title}</span>
              <span className="opacity-70">{s.artist}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** "Ljudi sličnog ukusa" — Neo4j N3 (Jaccard sličnost) */
export function SimilarPeople() {
  const [people, setPeople] = useState<SimilarUser[]>([])
  const [followed, setFollowed] = useState<Record<string, boolean>>({})
  useEffect(() => {
    void getSimilarUsers().then(setPeople)
  }, [])

  const follow = async (username: string) => {
    const next = !followed[username]
    setFollowed((f) => ({ ...f, [username]: next }))
    await toggleFollow(username, next)
  }

  return (
    <div className="rounded-3xl border border-line bg-paper p-5">
      <h3 className="mb-3.5 font-display text-lg font-bold">Ljudi sličnog ukusa</h3>
      {people.map(({ user, matchPercent }) => (
        <div key={user.id} className="flex items-center gap-3 py-2">
          <Avatar user={user} size={42} />
          <div className="flex-1">
            <Link to={`/u/${user.username}`} className="block font-semibold hover:underline">
              {user.username}
            </Link>
            <span className="text-[13px] text-muted">{matchPercent}% podudaranje</span>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-cream">
              <div className="h-full rounded-full bg-teal" style={{ width: `${matchPercent}%` }} />
            </div>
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
