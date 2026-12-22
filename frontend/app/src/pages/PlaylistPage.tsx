import { useState } from 'react'
import { IconPlayerPauseFilled, IconPlayerPlayFilled, IconPlus, IconX } from '@tabler/icons-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { Song } from '../types'
import { ApiError, deletePlaylist, getPlaylist, getPlaylistSuggestions, togglePlaylistSong } from '../api/api'
import { DeleteButton } from '../components/DeleteButton'
import { LikeButton } from '../components/LikeButton'
import { PlaylistCover } from '../components/PlaylistGrid'
import { usePlayer } from '../player/PlayerContext'
import { useSession } from '../session/SessionContext'
import { useLoad } from '../useLoad'
import { songColor, songCount } from '../utils'

export function PlaylistPage() {
  const { id = '' } = useParams()
  return <PlaylistView key={id} id={id} />
}

function PlaylistView({ id }: { id: string }) {
  const { me } = useSession()
  const player = usePlayer()
  const navigate = useNavigate()
  const [version, setVersion] = useState(0) // raste kad se lista promijeni
  const [error, setError] = useState<string | null>(null)
  const { last: playlist, failed } = useLoad(`list-${version}`, () => getPlaylist(id))
  const { last: suggestions } = useLoad(`suggestions-${version}`, () => getPlaylistSuggestions(id))

  if (playlist === null) return <p className="text-muted">Plej-lista ne postoji.</p>
  if (!playlist) return <p className="text-muted">{failed ? 'Plej-lista se nije učitala. Provjeri da li backend radi.' : 'Učitavam…'}</p>

  const { songs } = playlist
  const isMine = playlist.owner.id === me.id

  const change = async (song: Song, add: boolean) => {
    setError(null)
    try {
      await togglePlaylistSong(id, song.id, add)
      setVersion((v) => v + 1)
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? e.message : 'Nije uspjelo. Pokušaj ponovo.')
    }
  }

  const row = (song: Song, queue: Song[], action?: { label: string; add: boolean }) => {
    const isCurrent = player.song?.id === song.id
    const isPlaying = isCurrent && player.playing
    const ActionIcon = action?.add ? IconPlus : IconX
    return (
      <li key={song.id} className="flex items-center gap-3.5 rounded-2xl p-2 hover:bg-paper">
        <button
          type="button"
          aria-label={`${isPlaying ? 'Pauziraj' : 'Pusti'}: ${song.title}`}
          onClick={() => (isCurrent ? player.toggle() : player.play(song, undefined, queue))}
          className="relative grid size-12 shrink-0 cursor-pointer place-items-center rounded-xl bg-cover text-white"
          style={{ backgroundColor: songColor(song.id), backgroundImage: song.coverUrl ? `linear-gradient(#0005, #0005), url("${song.coverUrl}")` : undefined }}
        >
          {isPlaying ? <IconPlayerPauseFilled size={18} /> : <IconPlayerPlayFilled size={18} />}
        </button>
        <div className="min-w-0 flex-1">
          <b className="block truncate font-semibold">{song.title}</b>
          <span className="block truncate text-sm text-muted">{song.artist}</span>
        </div>
        <LikeButton song={song} className="cursor-pointer" />
        {action && (
          <button type="button" onClick={() => change(song, action.add)} aria-label={`${action.label}: ${song.title}`} title={action.label} className="cursor-pointer text-muted hover:text-ink">
            <ActionIcon size={20} />
          </button>
        )}
      </li>
    )
  }

  return (
    <>
      <div className="mb-7 flex items-center gap-7 max-sm:flex-col max-sm:items-start">
        <PlaylistCover covers={songs.flatMap((s) => s.coverUrl ?? []).slice(0, 4)} className="size-48 shrink-0" />
        <div className="min-w-0">
          <small className="text-xs tracking-wider text-muted uppercase">Plej-lista</small>
          <h1 className="font-display text-[42px] leading-tight font-bold break-words">{playlist.name}</h1>
          <p className="mb-4 text-muted">
            <Link to={`/u/${playlist.owner.username}`} className="font-semibold text-ink hover:underline">
              {playlist.owner.username}
            </Link>{' '}
            · {songCount(songs.length)}
          </p>
          <div className="flex items-center gap-5">
            <button
              type="button"
              disabled={!songs.length}
              onClick={() => player.play(songs[0], undefined, songs)}
              className="flex cursor-pointer items-center gap-2 rounded-full bg-coral px-5 py-2.5 font-semibold text-white disabled:cursor-default disabled:opacity-40"
            >
              <IconPlayerPlayFilled size={16} />
              Pusti sve
            </button>
            {isMine && <DeleteButton label="Obriši plej-listu" remove={() => deletePlaylist(id)} onDeleted={() => navigate(`/u/${me.username}`, { replace: true })} />}
          </div>
        </div>
      </div>

      {error && <p role="alert" className="mb-4 text-coral">{error}</p>}
      {songs.length === 0 && (
        <p className="text-muted">
          Lista je prazna.
          {isMine && (
            <>
              {' '}
              <Link to="/istrazi" className="font-semibold text-ink underline">
                Pronađi pjesme
              </Link>{' '}
              i dodaj ih dugmetom +.
            </>
          )}
        </p>
      )}
      <ul>{songs.map((s) => row(s, songs, isMine ? { label: 'Ukloni sa liste', add: false } : undefined))}</ul>

      {suggestions && suggestions.length > 0 && (
        <section className="mt-9">
          <h2 className="font-display text-2xl font-bold">Ide uz ovo</h2>
          <p className="mb-3 text-sm text-muted">Pjesme koje su u drugim plej-listama zajedno sa ovima</p>
          <ul>{suggestions.map((s) => row(s, suggestions, isMine ? { label: 'Dodaj na listu', add: true } : undefined))}</ul>
        </section>
      )}
    </>
  )
}
