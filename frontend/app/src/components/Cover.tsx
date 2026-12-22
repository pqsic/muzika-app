import { IconPlayerPauseFilled, IconPlayerPlayFilled } from '@tabler/icons-react'
import type { Song } from '../types'
import { usePlayer } from '../player/PlayerContext'
import { cx, songColor } from '../utils'
import { AddToPlaylist } from './AddToPlaylist'
import { LikeButton } from './LikeButton'

interface Props {
  song: Song
  className?: string
  sharedBy?: string
}

/** Omot pjesme sa dugmetom za puštanje i srcem; bez slike je obojeni kvadrat sa "diskom" */
export function Cover({ song, className, sharedBy }: Props) {
  const player = usePlayer()
  const isCurrent = player.song?.id === song.id
  const isPlaying = isCurrent && player.playing

  return (
    <div
      className={cx('relative flex items-end overflow-clip rounded-2xl p-3.5 font-display text-xl leading-tight font-bold text-white', className)}
      style={{ background: song.coverUrl ? `center / cover url("${song.coverUrl}") ${songColor(song.id)}` : songColor(song.id) }}
    >
      {!song.coverUrl && (
        <>
          <span className="disc" />
          <span className="relative pr-12">{song.title}</span>
        </>
      )}
      <AddToPlaylist
        song={song}
        className="absolute top-3 left-3 z-10 grid size-9 cursor-pointer place-items-center rounded-full bg-white text-ink shadow-md transition hover:scale-110"
      />
      <LikeButton
        song={song}
        size={18}
        className="absolute top-3 right-3 z-10 grid size-9 cursor-pointer place-items-center rounded-full bg-white shadow-md transition hover:scale-110"
      />
      <button
        type="button"
        aria-label={isPlaying ? 'Pauziraj' : 'Pusti'}
        onClick={() => (isCurrent ? player.toggle() : player.play(song, sharedBy))}
        className="absolute right-3 bottom-3 z-10 grid size-11 cursor-pointer place-items-center rounded-full bg-white shadow-md text-ink transition hover:scale-110"
      >
        {isPlaying ? <IconPlayerPauseFilled size={18} /> : <IconPlayerPlayFilled size={18} />}
      </button>
    </div>
  )
}
