import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { IconShare } from '@tabler/icons-react'
import type { Post, Song } from '../types'
import { createPost, currentUser, searchSongs } from '../api/api'
import { Avatar } from './Avatar'

/** Polje "Podijeli pjesmu" — POST /posts (Cassandra: posts_by_user + fan-out u feed_by_user) */
export function Composer({ onPosted }: { onPosted: (p: Post) => void }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Song[]>([])
  const [song, setSong] = useState<Song | null>(null)
  const [caption, setCaption] = useState('')

  useEffect(() => {
    if (song) return
    const t = setTimeout(() => void searchSongs(query).then(setResults), 200)
    return () => clearTimeout(t)
  }, [query, song])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!song) return
    onPosted(await createPost(song, caption.trim()))
    setSong(null)
    setQuery('')
    setCaption('')
  }

  return (
    <form onSubmit={submit} className="relative mb-6 rounded-3xl border border-line bg-paper p-4">
      <div className="flex items-center gap-3">
        <Avatar user={currentUser()} size={40} link={false} />
        {song ? (
          <button type="button" onClick={() => setSong(null)} className="flex cursor-pointer items-center gap-2 rounded-full bg-cream px-3 py-1.5 text-sm font-semibold" title="Promijeni pjesmu">
            <span className="size-4 rounded" style={{ background: song.color }} />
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
            className="flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
            autoFocus
          />
        )}
        <button type="submit" disabled={!song} className="flex cursor-pointer items-center gap-2 rounded-full bg-coral px-4.5 py-2.5 font-semibold text-white disabled:cursor-default disabled:opacity-40">
          <IconShare size={17} />
          Objavi
        </button>
      </div>

      {!song && results.length > 0 && (
        <ul className="absolute inset-x-4 top-full z-10 mt-2 overflow-hidden rounded-2xl border border-line bg-paper shadow-lg">
          {results.slice(0, 5).map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => setSong(s)} className="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left hover:bg-cream">
                <span className="size-8 rounded-lg" style={{ background: s.color }} />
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
