import { IconPlaylist } from '@tabler/icons-react'
import { Link, useNavigate } from 'react-router-dom'
import { getPlaylists } from '../api/api'
import { useLoad } from '../useLoad'
import { cx, songCount } from '../utils'
import { NewPlaylistForm } from './NewPlaylistForm'

/** Omot liste: 4 omota pjesama, ili jedan ako ih nema dovoljno */
export function PlaylistCover({ covers, className }: { covers: string[]; className?: string }) {
  const shown = covers.length >= 4 ? covers : covers.slice(0, 1)
  return (
    <div className={cx('grid place-items-center overflow-hidden rounded-2xl bg-ink text-white', className)}>
      {shown.length === 0 ? (
        <IconPlaylist size={44} className="opacity-60" />
      ) : (
        <div className={cx('grid size-full', shown.length === 4 && 'grid-cols-2')}>
          {shown.map((c, i) => (
            <img key={i} src={c} alt="" className="size-full object-cover" />
          ))}
        </div>
      )}
    </div>
  )
}

/** Tab "Plej-liste" na profilu — Cassandra: playlists_by_user + songs_by_playlist */
export function PlaylistGrid({ username, isMe }: { username: string; isMe: boolean }) {
  const navigate = useNavigate()
  const { data: lists, failed } = useLoad('playlists', () => getPlaylists(username))

  return (
    <>
      {isMe && (
        <div className="mb-5 max-w-90">
          <NewPlaylistForm onCreated={(p) => navigate(`/plej-lista/${p.id}`)} />
        </div>
      )}
      {!lists && <p className="text-muted">{failed ? 'Nije se učitalo.' : 'Učitavam…'}</p>}
      {lists?.length === 0 && <p className="text-muted">Ovdje još nema nijedne plej-liste.</p>}
      <div className="grid grid-cols-5 gap-4 max-lg:grid-cols-3 max-sm:grid-cols-2">
        {lists?.map((p) => (
          <Link key={p.id} to={`/plej-lista/${p.id}`} className="group">
            <PlaylistCover covers={p.covers} className="aspect-square w-full" />
            <b className="mt-2.5 block truncate font-semibold group-hover:underline">{p.name}</b>
            <span className="text-sm text-muted">{songCount(p.songCount)}</span>
          </Link>
        ))}
      </div>
    </>
  )
}
