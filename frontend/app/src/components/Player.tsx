import { IconPlayerPauseFilled, IconPlayerPlayFilled, IconPlayerSkipBack, IconPlayerSkipForward } from '@tabler/icons-react'
import { PREVIEW_SECONDS, usePlayer } from '../player/PlayerContext'
import { cx, songColor } from '../utils'
import { AddToPlaylist } from './AddToPlaylist'
import { LikeButton } from './LikeButton'

const fmt = (s: number) => `0:${String(Math.floor(s)).padStart(2, '0')}`

/** Plejer koji "lebdi" na dnu ekrana; vidi se tek kad se nešto pusti */
export function Player() {
  const { song, playing, progress, sharedBy, silent, toggle, skip } = usePlayer()
  if (!song) return null
  const color = songColor(song.id)

  return (
    <div className="fixed bottom-5 left-1/2 z-30 flex w-[min(760px,calc(100%-40px))] -translate-x-1/2 items-center gap-4 rounded-full bg-ink py-2.5 pr-6 pl-2.5 text-white shadow-[0_18px_40px_rgba(27,26,24,.25)]">
      <div
        className={cx('relative size-13 shrink-0 rounded-full after:absolute after:inset-5 after:rounded-full after:bg-ink', playing && 'animate-spin-slow')}
        style={{ background: `conic-gradient(${color}, #ffc53d, #b9a7ff, ${color})` }}
      />
      <div className="min-w-0">
        <div className="truncate font-semibold">{song.title}</div>
        <div className="truncate text-[13px] text-white/60">
          {song.artist}
          {sharedBy && ` · dijeli ${sharedBy}`}
          {silent && ' · isječak nije dostupan'}
        </div>
      </div>

      <span className="ml-2 text-xs text-white/60 tabular-nums">{fmt(progress)}</span>
      <div className="h-1 flex-1 rounded bg-white/20">
        <div className="h-full rounded bg-coral transition-[width]" style={{ width: `${(progress / PREVIEW_SECONDS) * 100}%` }} />
      </div>
      <span className="text-xs text-white/60 tabular-nums">{fmt(PREVIEW_SECONDS)}</span>

      <div className="flex items-center gap-3.5">
        <button type="button" onClick={skip.prev} disabled={!skip.prev} aria-label="Prethodna" className="cursor-pointer disabled:cursor-default disabled:opacity-40">
          <IconPlayerSkipBack size={20} />
        </button>
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? 'Pauziraj' : 'Pusti'}
          className="grid size-10.5 cursor-pointer place-items-center rounded-full bg-white text-ink"
        >
          {playing ? <IconPlayerPauseFilled size={18} /> : <IconPlayerPlayFilled size={18} />}
        </button>
        <button type="button" onClick={skip.next} disabled={!skip.next} aria-label="Sljedeća" className="cursor-pointer disabled:cursor-default disabled:opacity-40">
          <IconPlayerSkipForward size={20} />
        </button>
        <LikeButton song={song} className="cursor-pointer" />
        <AddToPlaylist song={song} className="cursor-pointer" />
      </div>
    </div>
  )
}
