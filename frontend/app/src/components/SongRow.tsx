import type { ReactNode } from 'react'
import { IconPlayerPauseFilled, IconPlayerPlayFilled } from '@tabler/icons-react'
import type { Song } from '../types'
import { usePlayer } from '../player/PlayerContext'
import { cx, songColor } from '../utils'
import { LikeButton } from './LikeButton'

interface Props {
  song: Song
  queue: Song[] // lista u kojoj je pjesma: plejer poslije nje pušta sljedeću
  detail?: string // red ispod izvođača
  className?: string
  children?: ReactNode // dugmad na kraju reda
}

/** Pjesma kao red u listi: omot sa dugmetom za puštanje, naziv, izvođač i srce */
export function SongRow({ song, queue, detail, className, children }: Props) {
  const player = usePlayer()
  const isCurrent = player.song?.id === song.id
  const isPlaying = isCurrent && player.playing

  return (
    <li className={cx('flex items-center gap-3.5 rounded-2xl p-2', className)}>
      <button
        type="button"
        aria-label={`${isPlaying ? 'Pauziraj' : 'Pusti'}: ${song.title}`}
        onClick={() => (isCurrent ? player.toggle() : player.play(song, undefined, queue))}
        className="relative grid size-12 shrink-0 cursor-pointer place-items-center rounded-xl bg-cover text-white"
        style={{ backgroundColor: songColor(song.id), backgroundImage: song.coverUrl ? `linear-gradient(#0005, #0005), url("${song.coverUrl}")` : undefined }}
      >
        {isPlaying ? <IconPlayerPauseFilled size={18} /> : <IconPlayerPlayFilled size={18} />}
      </button>
      <div className="min-w-0 flex-1">
        <b className="block truncate font-semibold">{song.title}</b>
        <span className="block truncate text-sm text-muted">{song.artist}</span>
        {detail && <span className="block truncate text-[13px] text-teal">{detail}</span>}
      </div>
      <LikeButton song={song} className="cursor-pointer" />
      {children}
    </li>
  )
}
