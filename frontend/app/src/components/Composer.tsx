import { useState } from 'react'
import type { FormEvent } from 'react'
import { IconShare } from '@tabler/icons-react'
import type { Post, Song } from '../types'
import { createPost, search } from '../api/api'
import { useSession } from '../session/SessionContext'
import { songColor } from '../utils'
import { useLoad } from '../useLoad'
import { Avatar } from './Avatar'

/** Polje "Podijeli pjesmu" — POST /posts (Cassandra: posts_by_user + fan-out u feed_by_user) */
export function Composer({ onPosted }: { onPosted: (p: Post) => void }) {
  const { me } = useSession()
  const [query, setQuery] = useState('')
  const [song, setSong] = useState<Song | null>(null)
  const [caption, setCaption] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'failed'>('idle')

  const { last } = useLoad(query.trim(), async () => (query.trim() ? (await search(query.trim())).songs : []))
  const results = query.trim() ? (last ?? []) : []

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!song || status === 'sending') return
    setStatus('sending')
    try {
      onPosted(await createPost(song, caption.trim()))
    } catch {
      return setStatus('failed')
    }
    setStatus('idle')
    setSong(null)
    setQuery('')
    setCaption('')
  }

  return (
    <form onSubmit={submit} className="relative mb-6 rounded-3xl border border-line bg-paper p-4">
      <div className="flex items-center gap-3">
        <Avatar user={me} size={40} link={false} />
        {song ? (
          <button type="button" onClick={() => setSong(null)} className="flex cursor-pointer items-center gap-2 rounded-full bg-cream px-3 py-1.5 text-sm font-semibold" title="Promijeni pjesmu">
            <span className="size-4 rounded" style={{ background: songColor(song.id) }} />
            {song.title} · {song.artist} ✕
          </button>
        ) : (
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Koju pjesmu želiš podijeliti?"
            className="flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
          />
        )}
        {song && (
          <input
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Dodaj par riječi…"
            maxLength={300}
            className="flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
            autoFocus
          />
        )}
        <button type="submit" disabled={!song || status === 'sending'} className="flex cursor-pointer items-center gap-2 rounded-full bg-coral px-4.5 py-2.5 font-semibold text-white disabled:cursor-default disabled:opacity-40">
          <IconShare size={17} />
          Objavi
        </button>
      </div>

      {status === 'failed' && <p className="mt-2 text-sm text-coral">Objava nije uspjela. Pokušaj ponovo.</p>}

      {!song && results.length > 0 && (
        <ul className="absolute inset-x-4 top-full z-10 mt-2 overflow-hidden rounded-2xl border border-line bg-paper shadow-lg">
          {results.slice(0, 5).map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => setSong(s)} className="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left hover:bg-cream">
                <span className="size-8 rounded-lg bg-cover" style={{ backgroundColor: songColor(s.id), backgroundImage: s.coverUrl ? `url("${s.coverUrl}")` : undefined }} />
                <span className="font-semibold">{s.title}</span>
                <span className="text-sm text-muted">{s.artist}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}
