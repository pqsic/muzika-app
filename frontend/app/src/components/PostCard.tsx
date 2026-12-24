import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { IconHeart, IconMessageCircle, IconPlus, IconSend } from '@tabler/icons-react'
import { Link } from 'react-router-dom'
import type { Comment, Post } from '../types'
import { addComment, COMMENTS_PAGE, deleteComment, deletePost, getComments, getPostLikes, togglePostLike } from '../api/api'
import { Avatar } from './Avatar'
import { Cover } from './Cover'
import { AddToPlaylist } from './AddToPlaylist'
import { DeleteButton } from './DeleteButton'
import { UserListDialog } from './UserListDialog'
import { useSession } from '../session/SessionContext'
import { cx, timeAgo } from '../utils'

interface Props {
  post: Post
  onDeleted: () => void
  inDialog?: boolean // bez okvira, a komentari su odmah otvoreni
}

export function PostCard({ post: initial, onDeleted, inDialog = false }: Props) {
  const { me } = useSession()
  const [post, setPost] = useState(initial)
  const [comments, setComments] = useState<Comment[] | null>(null)
  const [commentsFailed, setCommentsFailed] = useState(false)
  const [hasOlder, setHasOlder] = useState(false) // puna strana = možda ima još starijih
  const [older, setOlder] = useState<'idle' | 'loading' | 'failed'>('idle')
  const [open, setOpen] = useState(inDialog)
  const [showLikes, setShowLikes] = useState(false)
  const [text, setText] = useState('')

  const firstPage = (cs: Comment[]) => {
    setComments(cs)
    setHasOlder(cs.length === COMMENTS_PAGE)
  }

  const loadComments = () => {
    setCommentsFailed(false)
    getComments(post.id).then(firstPage, () => setCommentsFailed(true))
  }

  // U prozoru su komentari otvoreni od početka; odgovor koji stigne poslije zatvaranja se ignoriše
  useEffect(() => {
    if (!inDialog) return
    let current = true
    getComments(initial.id).then(
      (cs) => {
        if (!current) return
        setComments(cs)
        setHasOlder(cs.length === COMMENTS_PAGE)
      },
      () => current && setCommentsFailed(true),
    )
    return () => {
      current = false
    }
  }, [inDialog, initial.id])

  const loadOlder = async () => {
    const oldest = comments?.[0]?.id
    if (!oldest) return loadComments() // sve sa ekrana je obrisano: kreni od najnovijih
    setOlder('loading')
    try {
      const page = await getComments(post.id, oldest)
      setComments((cs) => [...page, ...(cs ?? [])])
      setHasOlder(page.length === COMMENTS_PAGE)
      setOlder('idle')
    } catch {
      setOlder('failed')
    }
  }

  const like = async () => {
    const next = !post.likedByMe
    setPost((p) => ({ ...p, likedByMe: next, likeCount: p.likeCount + (next ? 1 : -1) })) // odmah na ekranu
    try {
      await togglePostLike(post.id, next)
    } catch {
      setPost((p) => ({ ...p, likedByMe: !next, likeCount: p.likeCount + (next ? -1 : 1) })) // nije uspjelo: vrati
    }
  }

  const toggleComments = () => {
    const next = !open
    setOpen(next)
    if (next && comments === null) loadComments()
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    const c = await addComment(post.id, text.trim())
    setComments((cs) => [...(cs ?? []), c])
    setPost((p) => ({ ...p, commentCount: p.commentCount + 1 }))
    setText('')
  }

  const removed = (id: string) => {
    setComments((cs) => cs?.filter((c) => c.id !== id) ?? null)
    setPost((p) => ({ ...p, commentCount: p.commentCount - 1 }))
  }
  const isMyPost = post.author.id === me.id

  const pill = 'flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-semibold transition'

  return (
    <article className={cx('grid grid-cols-[180px_1fr] gap-5.5 max-sm:grid-cols-1', !inDialog && 'mb-5 rounded-3xl border border-line bg-paper p-5')}>
      {showLikes && <UserListDialog title="Lajkovali" load={() => getPostLikes(post.id)} onClose={() => setShowLikes(false)} />}
      <Cover song={post.song} className="size-45 max-sm:w-full max-sm:aspect-square max-sm:h-auto" sharedBy={post.author.username} />

      <div className="min-w-0">
        <div className="mb-2.5 flex items-center gap-2.5">
          <Avatar user={post.author} />
          <Link to={`/u/${post.author.username}`} className="font-semibold hover:underline">
            {post.author.username}
          </Link>
          <span className="text-[13px] text-muted">· {timeAgo(post.createdAt)}</span>
          {isMyPost && (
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
          {post.likeCount > 0 && (
            <button type="button" onClick={() => setShowLikes(true)} className="cursor-pointer text-sm text-muted hover:text-ink hover:underline">
              Ko je lajkovao
            </button>
          )}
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
            {comments === null && (
              <p className="mb-3 text-sm text-muted">
                {commentsFailed ? (
                  <>
                    Komentari se nisu učitali.{' '}
                    <button type="button" onClick={loadComments} className="cursor-pointer font-semibold text-ink underline">
                      Pokušaj ponovo
                    </button>
                  </>
                ) : (
                  'Učitavam…'
                )}
              </p>
            )}
            {hasOlder && (
              <button
                type="button"
                onClick={loadOlder}
                disabled={older === 'loading'}
                className="mb-3 cursor-pointer text-sm font-semibold text-muted hover:text-ink hover:underline disabled:cursor-default disabled:opacity-50"
              >
                {older === 'loading' ? 'Učitavam…' : older === 'failed' ? 'Nije uspjelo. Pokušaj ponovo' : 'Prikaži starije komentare'}
              </button>
            )}
            {comments?.length === 0 && !hasOlder && <p className="mb-3 text-sm text-muted">Još nema komentara. Budi prvi.</p>}
            <ul className="mb-3 space-y-2.5">
              {comments?.map((c) => (
                <li key={c.id} className="flex gap-2.5 text-sm">
                  <Avatar user={c.author} size={26} />
                  <div className="min-w-0 break-words">
                    <b className="mr-1.5 font-semibold">{c.author.username}</b>
                    {c.text}
                    <span className="ml-2 text-xs text-muted">{timeAgo(c.createdAt)}</span>
                  </div>
                  {(isMyPost || c.author.id === me.id) && (
                    <span className="ml-auto shrink-0">
                      <DeleteButton label="Obriši komentar" remove={() => deleteComment(post.id, c.id)} onDeleted={() => removed(c.id)} />
                    </span>
                  )}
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
