import type { FollowList } from '../types'
import { getFollowList } from '../api/api'
import { UserListDialog } from './UserListDialog'

/** Lista pratilaca ili praćenih — Neo4j (veze FOLLOWS) */
export function FollowDialog({ username, list, onClose }: { username: string; list: FollowList; onClose: () => void }) {
  return <UserListDialog title={list === 'followers' ? 'Pratioci' : 'Prati'} load={() => getFollowList(username, list)} onClose={onClose} />
}
