import { IconHeart, IconHeartFilled } from '@tabler/icons-react'
import type { Song } from '../types'
import { useSession } from '../session/SessionContext'

/** Srce za PJESMU (utiče na preporuke); lajk objave je u PostCard */
export function LikeButton({ song, size = 20, className }: { song: Song; size?: number; className?: string }) {
  const { isLiked, toggleLike } = useSession()
  const liked = isLiked(song)
  const Icon = liked ? IconHeartFilled : IconHeart
  const label = liked ? 'Ukloni pjesmu iz lajkovanih' : 'Lajkuj pjesmu'
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={liked} onClick={() => toggleLike(song)} className={className}>
      <Icon size={size} className="text-coral" />
    </button>
  )
}
