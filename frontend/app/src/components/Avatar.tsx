import { Link } from 'react-router-dom'
import type { UserSummary } from '../types'
import { avatarColor, cx } from '../utils'

interface Props {
  user: UserSummary
  size?: number
  link?: boolean
  className?: string
}

export function Avatar({ user, size = 36, link = true, className }: Props) {
  const el = (
    <span
      className={cx('inline-grid shrink-0 place-items-center rounded-full font-display font-bold text-white select-none', className)}
      style={{ width: size, height: size, background: avatarColor(user.id), fontSize: size * 0.38 }}
      title={user.username}
    >
      {user.username[0].toUpperCase()}
    </span>
  )
  return link ? <Link to={`/u/${user.username}`}>{el}</Link> : el
}
