import { useState } from 'react'
import type { FormEvent } from 'react'
import { IconHeart, IconMessageCircle, IconPlus, IconSend } from '@tabler/icons-react'
import { Link } from 'react-router-dom'
import type { Comment, Post } from '../types'
import { addComment, deletePost, getComments, togglePostLike } from '../api/api'
import { Avatar } from './Avatar'
import { Cover } from './Cover'
import { AddToPlaylist } from './AddToPlaylist'
import { DeleteButton } from './DeleteButton'
import { useSession } from '../session/SessionContext'
import { cx, timeAgo } from '../utils'

export function PostCard({ post: initial, onDeleted }: { post: Post; onDeleted: () => void }) {
  const { me } = useSession()
  const [post, setPost] = useState(initial)
  const [comments, setComments] = useState<Comment[] | null>(null)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')

  const like = async () => {
    const next = !post.likedByMe
    setPost((p) => ({ ...p, likedByMe: next, likeCount: p.likeCount + (next ? 1 : -1) })) // odmah na ekranu
    try {
      await togglePostLike(post.id, next)
    } catch {
      setPost((p) => ({ ...p, likedByMe: !next, likeCount: p.likeCount + (next ? -1 : 1) })) // nije uspjelo: vrati
    }
  }

  const toggleComments = async () => {
    const next = !open
    setOpen(next)
    if (next && comments === null) setComments(await getComments(post.id))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    const c = await addComment(post.id, text.trim())
    setComments((cs) => [...(cs ?? []), c])
    setPost((p) => ({ ...p, commentCount: p.commentCount + 1 }))
    setText('')
  }

  const pill = 'flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-semibold transition'

  return (
    <article className="mb-5 grid grid-cols-[180px_1fr] gap-5.5 rounded-3xl border border-line bg-paper p-5 max-sm:grid-cols-1">
      <Cover song={post.song} className="size-45 max-sm:w-full max-sm:aspect-square max-sm:h-auto" sharedBy={post.author.username} />

      <div className="min-w-0">
        <div className="mb-2.5 flex items-center gap-2.5">
          <Avatar user={post.author} />
          <Link to={`/u/${post.author.username}`} className="font-semibold hover:underline">
            {post.author.username}
          </Link>
          <span className="text-[13px] text-muted">· {timeAgo(post.createdAt)}</span>
          {post.author.id === me.id && (
            <span className="ml-auto">
              <DeleteButton label="Obriši objavu" remove={() => deletePost(post.id)} onDeleted={onDeleted} />
            </span>
          )}
        </div>

        <div className="font-display text-[26px] leading-tight font-bold">{post.song.title}</div>
        <div className="mt-1 mb-3 text-muted">
          {post.song.artist}
          {post.song.album && ` — ${post.song.album}`}
        </div>

        {post.caption && <div className="mb-3.5 rounded-2xl bg-cream px-3.5 py-3 leading-relaxed">„{post.caption}”</div>}

        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={like} className={cx(pill, post.likedByMe ? 'border-coral bg-coral text-white' : 'border-line bg-paper hover:border-ink')}>
            <IconHeart size={18} />
            {post.likeCount}
          </button>
          <button type="button" onClick={toggleComments} className={cx(pill, open ? 'border-ink bg-paper' : 'border-line bg-paper hover:border-ink')}>
            <IconMessageCircle size={18} />
            {post.commentCount}
          </button>
          <AddToPlaylist song={post.song} className={cx(pill, 'border-line bg-paper hover:border-ink')}>
            <IconPlus size={18} />
            Plej-lista
          </AddToPlaylist>
          <div className="ml-auto flex gap-1.5">
            {post.song.genres.map((g) => (
              <span key={g} className="rounded-full bg-cream px-2.5 py-1 text-xs font-medium text-muted">
                {g}
              </span>
            ))}
          </div>
        </div>

        {open && (
          <div className="mt-4 border-t border-line pt-4">
            {comments === null && <p className="text-sm text-muted">Učitavam…</p>}
            {comments?.length === 0 && <p className="mb-3 text-sm text-muted">Još nema komentara. Budi prvi.</p>}
            <ul className="mb-3 space-y-2.5">
              {comments?.map((c) => (
                <li key={c.id} className="flex gap-2.5 text-sm">
                  <Avatar user={c.author} size={26} />
                  <div>
                    <b className="mr-1.5 font-semibold">{c.author.username}</b>
                    {c.text}
                    <span className="ml-2 text-xs text-muted">{timeAgo(c.createdAt)}</span>
                  </div>
                </li>
              ))}
            </ul>
            <form onSubmit={submit} className="flex items-center gap-2 rounded-full border border-line bg-cream py-1 pr-1 pl-4">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Napiši komentar…"
                maxLength={500}
                className="flex-1 bg-transparent text-sm outline-none"
              />
              <button type="submit" aria-label="Pošalji" className="grid size-8 cursor-pointer place-items-center rounded-full bg-ink text-white">
                <IconSend size={15} />
              </button>
            </form>
          </div>
        )}
      </div>
    </article>
  )
}
