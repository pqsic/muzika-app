import { useState } from 'react'
import type { ReactNode } from 'react'
import { IconCheck, IconPlus } from '@tabler/icons-react'
import type { PlaylistSummary, Song } from '../types'
import { ApiError, getPlaylists, togglePlaylistSong } from '../api/api'
import { useSession } from '../session/SessionContext'
import { useLoad } from '../useLoad'
import { cx } from '../utils'
import { Dialog } from './Dialog'
import { NewPlaylistForm } from './NewPlaylistForm'

/** Dugme koje otvara izbor plej-liste za pjesmu */
export function AddToPlaylist({ song, className, children }: { song: Song; className?: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Dodaj u plej-listu" title="Dodaj u plej-listu" className={className}>
        {children ?? <IconPlus size={18} />}
      </button>
      {open && <PickPlaylist song={song} onClose={() => setOpen(false)} />}
    </>
  )
}

function PickPlaylist({ song, onClose }: { song: Song; onClose: () => void }) {
  const { me } = useSession()
  const { data, failed } = useLoad('mine', () => getPlaylists(me.username, song.id))
  const [created, setCreated] = useState<PlaylistSummary[]>([])
  const [changed, setChanged] = useState<Record<string, boolean>>({}) // klikovi od otvaranja prozora
  const [error, setError] = useState<string | null>(null)

  const toggle = async (id: string, add: boolean) => {
    setChanged((c) => ({ ...c, [id]: add })) // odmah na ekranu
    setError(null)
    try {
      await togglePlaylistSong(id, song.id, add)
    } catch (e) {
      setChanged((c) => ({ ...c, [id]: !add }))
      setError(e instanceof ApiError && e.status === 409 ? e.message : 'Nije uspjelo. Pokušaj ponovo.')
    }
  }

  const lists = data && [...created, ...data]
  return (
    <Dialog title="Dodaj u plej-listu" onClose={onClose}>
      <p className="mb-3 truncate text-sm text-muted">
        {song.title} · {song.artist}
      </p>
      <NewPlaylistForm
        onCreated={(p) => {
          setCreated((c) => [p, ...c])
          void toggle(p.id, true) // nova lista odavde je za ovu pjesmu
        }}
      />
      {error && <p role="alert" className="mt-3 text-sm text-coral">{error}</p>}
      {failed && <p className="mt-3 text-coral">Plej-liste se nisu učitale.</p>}
      {!lists && !failed && <p className="mt-3 text-muted">Učitavam…</p>}
      {lists?.length === 0 && <p className="mt-3 text-sm text-muted">Još nemaš plej-listu. Upiši ime i napravi prvu.</p>}
      <ul className="mt-3 max-h-[45vh] overflow-y-auto">
        {lists?.map((p) => {
          const has = changed[p.id] ?? p.containsSong
          return (
            <li key={p.id}>
              <button type="button" aria-pressed={has} onClick={() => toggle(p.id, !has)} className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-left font-semibold hover:bg-cream">
                <span className="truncate">{p.name}</span>
                <span className={cx('grid size-6 shrink-0 place-items-center rounded-full border', has ? 'border-teal bg-teal text-white' : 'border-line')}>
                  {has && <IconCheck size={15} />}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </Dialog>
  )
}
