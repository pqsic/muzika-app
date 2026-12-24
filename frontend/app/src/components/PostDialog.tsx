import type { Post } from '../types'
import { Dialog } from './Dialog'
import { PostCard } from './PostCard'

/** Objava sa svim detaljima (opis, lajk, komentari) u prozoru: otvara se klikom na objavu na profilu */
export function PostDialog({ post, onDeleted, onClose }: { post: Post; onDeleted: () => void; onClose: () => void }) {
  return (
    <Dialog title={`Objava · ${post.author.username}`} onClose={onClose} wide>
      <PostCard post={post} onDeleted={onDeleted} inDialog />
    </Dialog>
  )
}
