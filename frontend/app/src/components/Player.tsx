import { IconHeart, IconPlayerPauseFilled, IconPlayerPlayFilled, IconPlayerSkipBack, IconPlayerSkipForward } from '@tabler/icons-react'
import { PREVIEW_SECONDS, usePlayer } from '../player/PlayerContext'
import { cx } from '../utils'

const fmt = (s: number) => `0:${String(Math.floor(s)).padStart(2, '0')}`

/** Plejer koji "lebdi" na dnu ekrana; vidi se tek kad se nešto pusti */
export function Player() {
  const { song, playing, progress, sharedBy, toggle } = usePlayer()
  if (!song) return null

  return (
    <div className="fixed bottom-5 left-1/2 z-30 flex w-[min(760px,calc(100%-40px))] -translate-x-1/2 items-center gap-4 rounded-full bg-ink py-2.5 pr-6 pl-2.5 text-white shadow-[0_18px_40px_rgba(27,26,24,.25)]">
      <div
        className={cx('relative size-13 shrink-0 rounded-full after:absolute after:inset-5 after:rounded-full after:bg-ink', playing && 'animate-spin-slow')}
        style={{ background: `conic-gradient(${song.color}, #ffc53d, #b9a7ff, ${song.color})` }}
      />
      <div className="min-w-0">
        <div className="truncate font-semibold">{song.title}</div>
        <div className="truncate text-[13px] text-white/60">
          {song.artist}
          {sharedBy && ` · dijeli ${sharedBy}`}
        </div>
      </div>

      <span className="ml-2 text-xs text-white/60 tabular-nums">{fmt(progress)}</span>
      <div className="h-1 flex-1 rounded bg-white/20">
        <div className="h-full rounded bg-coral transition-[width]" style={{ width: `${(progress / PREVIEW_SECONDS) * 100}%` }} />
      </div>
      <span className="text-xs text-white/60 tabular-nums">{fmt(PREVIEW_SECONDS)}</span>

      <div className="flex items-center gap-3.5">
        <IconPlayerSkipBack size={20} className="opacity-70" />
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? 'Pauziraj' : 'Pusti'}
          className="grid size-10.5 cursor-pointer place-items-center rounded-full bg-white text-ink"
        >
          {playing ? <IconPlayerPauseFilled size={18} /> : <IconPlayerPlayFilled size={18} />}
        </button>
        <IconPlayerSkipForward size={20} className="opacity-70" />
        <IconHeart size={20} className="text-coral" />
      </div>
    </div>
  )
}
