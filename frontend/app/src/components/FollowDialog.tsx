import { Link } from 'react-router-dom'
import type { FollowList } from '../types'
import { getFollowList } from '../api/api'
import { useLoad } from '../useLoad'
import { Avatar } from './Avatar'
import { Dialog } from './Dialog'

/** Lista pratilaca ili praćenih — Neo4j (veze FOLLOWS) */
export function FollowDialog({ username, list, onClose }: { username: string; list: FollowList; onClose: () => void }) {
  const { data: people, failed } = useLoad(list, () => getFollowList(username, list))

  return (
    <Dialog title={list === 'followers' ? 'Pratioci' : 'Prati'} onClose={onClose}>
      {failed && <p className="text-coral">Lista se nije učitala.</p>}
      {!people && !failed && <p className="text-muted">Učitavam…</p>}
      {people?.length === 0 && <p className="text-muted">Ovdje još nema nikoga.</p>}
      <ul className="max-h-[55vh] overflow-y-auto">
        {people?.map((u) => (
          <li key={u.id}>
            <Link to={`/u/${u.username}`} onClick={onClose} className="flex items-center gap-3 rounded-2xl p-2 font-semibold hover:bg-cream">
              <Avatar user={u} size={38} link={false} />
              {u.username}
            </Link>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
