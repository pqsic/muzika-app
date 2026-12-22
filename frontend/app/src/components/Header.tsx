import { IconBell, IconHome, IconSearch, IconUser } from '@tabler/icons-react'
import { Link, NavLink } from 'react-router-dom'
import { useSession } from '../session/SessionContext'
import { Avatar } from './Avatar'
import { cx } from '../utils'

const links = (me: string) => [
  { to: '/', label: 'Početna', icon: IconHome, end: true },
  { to: '/istrazi', label: 'Istraži', icon: IconSearch, end: false },
  { to: `/u/${me}`, label: 'Profil', icon: IconUser, end: false },
]

export function Header() {
  const { me } = useSession()
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-cream/90 backdrop-blur-md">
      <div className="mx-auto flex h-18 max-w-6xl items-center gap-6 px-7">
        <Link to="/" className="flex items-center gap-2 font-display text-2xl font-bold">
          <span className="relative size-7 rounded-full bg-ink after:absolute after:inset-2.5 after:rounded-full after:bg-coral" />
          vinyl
        </Link>

        <nav className="mx-auto flex gap-1 rounded-full border border-line bg-paper p-1.5">
          {links(me.username).map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cx(
                  'flex items-center gap-2 rounded-full px-5 py-2 font-semibold transition',
                  isActive ? 'bg-ink text-white' : 'text-muted hover:text-ink',
                )
              }
            >
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-4 text-muted">
          <IconBell size={22} />
          <Avatar user={me} size={38} />
        </div>
      </div>
    </header>
  )
}
