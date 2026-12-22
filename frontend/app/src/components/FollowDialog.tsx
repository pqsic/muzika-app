import { useEffect, useRef } from 'react'
import { IconX } from '@tabler/icons-react'
import { Link } from 'react-router-dom'
import type { FollowList } from '../types'
import { getFollowList } from '../api/api'
import { useLoad } from '../useLoad'
import { Avatar } from './Avatar'

/** Lista pratilaca ili praćenih — Neo4j (veze FOLLOWS) */
export function FollowDialog({ username, list, onClose }: { username: string; list: FollowList; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { data: people, failed } = useLoad(list, () => getFollowList(username, list))

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      aria-label={list === 'followers' ? 'Pratioci' : 'Prati'}
      onClose={onClose} // i tipka Esc
      onClick={(e) => e.target === dialog.current && dialog.current.close()} // klik pored prozora
      className="m-auto w-[min(400px,calc(100%-40px))] rounded-3xl border border-line bg-paper text-ink backdrop:bg-ink/40"
    >
      <div className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-xl font-bold">{list === 'followers' ? 'Pratioci' : 'Prati'}</h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Zatvori" className="cursor-pointer text-muted hover:text-ink">
            <IconX size={22} />
          </button>
        </div>
        {failed && <p className="text-coral">Lista se nije učitala.</p>}
        {!people && !failed && <p className="text-muted">Učitavam…</p>}
        {people?.length === 0 && <p className="text-muted">Ovdje još nema nikoga.</p>}
        <ul className="max-h-[55vh] overflow-y-auto">
          {people?.map((u) => (
            <li key={u.id}>
              <Link to={`/u/${u.username}`} onClick={() => dialog.current?.close()} className="flex items-center gap-3 rounded-2xl p-2 font-semibold hover:bg-cream">
                <Avatar user={u} size={38} link={false} />
                {u.username}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  )
}
