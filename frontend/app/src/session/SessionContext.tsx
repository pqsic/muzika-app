import { createContext, useCallback, useContext, useState } from 'react'
import type { ReactNode } from 'react'
import type { Song, UserSummary } from '../types'
import { getMe, toggleSongLike } from '../api/api'
import { useLoad } from '../useLoad'

interface Session {
  me: UserSummary
  isLiked: (song: Song) => boolean
  toggleLike: (song: Song) => void
  likesVersion: number // raste poslije svakog lajka: preporuke se tada ponovo učitaju
}

const SessionCtx = createContext<Session | null>(null)

/** Ko sam ja i koje sam pjesme lajkovao. Lajk je ovdje jer se isto srce vidi na više mjesta. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const { data: profile, failed } = useLoad('me', getMe)
  const [likes, setLikes] = useState<Record<string, boolean>>({}) // promjene od otvaranja stranice
  const [likesVersion, setLikesVersion] = useState(0)

  const isLiked = useCallback((song: Song) => likes[song.id] ?? song.likedByMe, [likes])

  const toggleLike = (song: Song) => {
    const next = !isLiked(song)
    setLikes((l) => ({ ...l, [song.id]: next })) // odmah na ekranu
    toggleSongLike(song.id, next).then(
      () => setLikesVersion((v) => v + 1),
      () => setLikes((l) => ({ ...l, [song.id]: !next })), // nije uspjelo: vrati
    )
  }

  if (failed) {
    return (
      <p className="mx-auto max-w-md p-10 text-center text-muted">
        Ne mogu da učitam korisnika. Provjeri da li backend radi (<code>docker compose up -d</code>), da li je baza napunjena i da li korisnik postoji.
      </p>
    )
  }
  if (!profile) return null
  return <SessionCtx.Provider value={{ me: profile.user, isLiked, toggleLike, likesVersion }}>{children}</SessionCtx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSession() {
  const ctx = useContext(SessionCtx)
  if (!ctx) throw new Error('useSession mora biti unutar SessionProvider')
  return ctx
}
