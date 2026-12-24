import { useState } from 'react'
import { IconHeart, IconMessageCircle, IconPencil, IconUserCheck, IconUserPlus } from '@tabler/icons-react'
import { useParams } from 'react-router-dom'
import type { FollowList, Post, Profile, ProfileTab, Song } from '../types'
import { deletePost, getProfile, getProfileTab, getTasteMatch, toggleFollow } from '../api/api'
import { useSession } from '../session/SessionContext'
import { useLoad } from '../useLoad'
import { Avatar } from '../components/Avatar'
import { Cover } from '../components/Cover'
import { DeleteButton } from '../components/DeleteButton'
import { EditProfileDialog } from '../components/EditProfileDialog'
import { FollowDialog } from '../components/FollowDialog'
import { PlaylistGrid } from '../components/PlaylistGrid'
import { PostDialog } from '../components/PostDialog'
import { avatarColor, cx, timeAgo } from '../utils'

const tabs: { key: ProfileTab; label: string }[] = [
  { key: 'posts', label: 'Objave' },
  { key: 'playlists', label: 'Plej-liste' },
  { key: 'likes', label: 'Lajkovano' },
  { key: 'history', label: 'Nedavno slušano' },
]
const barColors = ['bg-ink', 'bg-coral', 'bg-teal', 'bg-sun']
const fmtNum = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))

export function ProfilePage() {
  const { username = '' } = useParams()
  return <ProfileView key={username} username={username} /> // drugi korisnik = početno stanje
}

function ProfileView({ username }: { username: string }) {
  const { me, isLiked, likesVersion } = useSession()
  const isMe = username === me.username

  const [tab, setTab] = useState<ProfileTab>('posts')
  const [deleted, setDeleted] = useState<string[]>([]) // objave obrisane od otvaranja profila
  const [openList, setOpenList] = useState<FollowList | null>(null)
  const [followedNow, setFollowedNow] = useState<boolean>() // promjena od otvaranja profila
  const [editing, setEditing] = useState(false)
  const [edited, setEdited] = useState<Pick<Profile, 'displayName' | 'bio'>>() // sačuvano od otvaranja profila
  const [openPost, setOpenPost] = useState<Post | null>(null)
  const [postsVersion, setPostsVersion] = useState(0) // raste kad se zatvori prozor objave: tab se osvježi
  // Moj lajk mijenja moj profil (broj lajkova, ukus, tab Lajkovano), pa se tada ponovo učita
  const version = isMe ? likesVersion : 0
  const { last: loaded, failed } = useLoad(`profile-${version}`, () => getProfile(username))
  const { data: match } = useLoad('match', async () => (isMe ? null : getTasteMatch(username)))
  const { last: loadedTab, failed: tabFailed } = useLoad(`${tab}-${tab === 'likes' ? version : tab === 'posts' ? postsVersion : 0}`, async () => ({
    tab,
    items: tab === 'playlists' ? [] : await getProfileTab(username, tab), // liste učitava PlaylistGrid
  }))
  const visible = ({ song, post }: { song: Song; post?: Post }) =>
    post ? !deleted.includes(post.id) : !(isMe && tab === 'likes') || isLiked(song)
  // Dok se drugi tab učitava ne prikazuj stari; odlajkovana pjesma nestaje odmah
  const items = loadedTab?.tab === tab ? loadedTab.items.filter(visible) : undefined

  const followed = followedNow ?? loaded?.followedByMe ?? false
  const profile = loaded && {
    ...loaded,
    ...edited,
    followedByMe: followed,
    followers: loaded.followers + Number(followed) - Number(loaded.followedByMe),
  }

  if (failed && !loaded) return <p className="text-coral">Profil se nije učitao. Provjeri da li backend radi.</p>
  if (profile === undefined) return <p className="text-muted">Učitavam profil…</p>
  if (profile === null) return <p className="text-muted">Korisnik „{username}” ne postoji.</p>

  const follow = async () => {
    const next = !followed
    setFollowedNow(next)
    try {
      await toggleFollow(username, next)
    } catch {
      setFollowedNow(!next)
    }
  }
  const maxScore = Math.max(...profile.topGenres.map((g) => g.score), 1)

  return (
    <>
      {openList && <FollowDialog username={username} list={openList} onClose={() => setOpenList(null)} />}
      {openPost && (
        <PostDialog
          post={openPost}
          onDeleted={() => {
            setDeleted((d) => [...d, openPost.id])
            setOpenPost(null)
          }}
          onClose={() => {
            setOpenPost(null)
            setPostsVersion((v) => v + 1) // u prozoru su se možda promijenili lajkovi i komentari
          }}
        />
      )}
      {editing && (
        <EditProfileDialog profile={profile} onSaved={({ displayName, bio }) => setEdited({ displayName, bio })} onClose={() => setEditing(false)} />
      )}
      <div className="mb-6 grid grid-cols-[auto_1fr_auto] items-center gap-7 rounded-[28px] border border-line bg-paper p-7 max-md:grid-cols-1">
        <span className="rounded-full p-[6px]" style={{ boxShadow: `0 0 0 2px ${avatarColor(profile.user.id)}` }}>
          <Avatar user={profile.user} size={130} link={false} />
        </span>
        <div>
          <h1 className="font-display text-[42px] leading-none font-bold">{profile.displayName ?? profile.user.username}</h1>
          {profile.displayName && <p className="mt-1 text-sm text-muted">@{profile.user.username}</p>}
          <p className="mt-1.5 mb-3.5 whitespace-pre-line text-muted">{profile.bio ?? (isMe && 'Dodaj nešto o sebi u „Uredi profil”.')}</p>
          <div className="flex gap-7">
            {([[profile.followers, 'pratilaca', 'followers'], [profile.following, 'prati', 'following']] as const).map(([n, label, list]) => (
              <button key={list} type="button" onClick={() => setOpenList(list)} className="group cursor-pointer text-left">
                <b className="block font-display text-2xl">{fmtNum(n)}</b>
                <span className="text-[13px] text-muted group-hover:text-ink group-hover:underline">{label}</span>
              </button>
            ))}
            {([[profile.likeCount, 'lajka'], [profile.playCount, 'preslušano']] as const).map(([n, label]) => (
              <div key={label}>
                <b className="block font-display text-2xl">{fmtNum(n)}</b>
                <span className="text-[13px] text-muted">{label}</span>
              </div>
            ))}
          </div>
        </div>
        {isMe && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="flex cursor-pointer items-center gap-2 rounded-full border border-line bg-paper px-6.5 py-3.5 text-base font-semibold hover:border-ink"
          >
            <IconPencil size={18} />
            Uredi profil
          </button>
        )}
        {!isMe && (
          <button
            type="button"
            onClick={follow}
            className={cx(
              'flex cursor-pointer items-center gap-2 rounded-full px-6.5 py-3.5 text-base font-semibold',
              profile.followedByMe ? 'border border-line bg-paper' : 'bg-coral text-white',
            )}
          >
            {profile.followedByMe ? <IconUserCheck size={18} /> : <IconUserPlus size={18} />}
            {profile.followedByMe ? 'Pratiš' : 'Prati'}
          </button>
        )}
      </div>

      <div className={cx('mb-6 grid gap-5', match ? 'grid-cols-2 max-md:grid-cols-1' : 'grid-cols-1')}>
        <div className="rounded-3xl border border-line bg-paper p-5">
          <h3 className="mb-3.5 font-display text-lg font-bold">Muzički ukus</h3>
          {profile.topGenres.length === 0 && <p className="text-sm text-muted">Još nema dovoljno lajkova i slušanja.</p>}
          {profile.topGenres.map((g, i) => (
            <div key={g.name} className="my-2.5 flex items-center gap-3 text-sm">
              <span className="w-24 text-muted">{g.name}</span>
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-cream">
                <div className={cx('h-full rounded-full', barColors[i % barColors.length])} style={{ width: `${(g.score / maxScore) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>

        {match && (
          <div className="rounded-3xl border border-line bg-paper p-5">
            <h3 className="mb-3.5 font-display text-lg font-bold">Vi i {profile.user.username}</h3>
            <div className="flex items-center gap-4.5">
              <div className="font-display text-[56px] font-bold text-teal">{match.matchPercent}%</div>
              <div className="leading-relaxed text-muted">
                podudaranje ukusa
                <br />
                <b className="text-ink">{match.commonSongs} zajedničkih pjesama</b> · {match.commonArtists} izvođača
                <br />
                {match.commonFriends} zajednička prijatelja
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="mb-5 flex flex-wrap gap-2.5">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={cx(
              'cursor-pointer rounded-full border px-4.5 py-2.5 font-semibold',
              tab === t.key ? 'border-ink bg-ink text-white' : 'border-line bg-paper text-muted hover:text-ink',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'playlists' ? (
        <PlaylistGrid username={username} isMe={isMe} />
      ) : items === undefined ? (
        <p className="text-muted">{tabFailed ? 'Nije se učitalo.' : 'Učitavam…'}</p>
      ) : items.length === 0 ? (
        <p className="text-muted">Ovdje još nema ništa.</p>
      ) : (
        <div className="grid grid-cols-5 gap-4 max-lg:grid-cols-3 max-sm:grid-cols-2">
          {items.map(({ song, when, post }) => {
            return (
              <div key={post?.id ?? song.id + when} className="group relative">
                <Cover song={song} className="aspect-square w-full text-base" />
                <b className={cx('mt-2.5 block truncate font-semibold', post && 'group-hover:underline')}>{song.title}</b>
                <span className="block truncate text-sm text-muted">{song.artist}</span>
                {post && (
                  // Cijela kartica otvara objavu; dugmad na omotu i kanta su iznad (z-10) i rade svoje
                  <button type="button" onClick={() => setOpenPost(post)} aria-label={`Otvori objavu: ${song.title}`} className="absolute inset-0 z-[5] cursor-pointer" />
                )}
                <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm text-muted">
                  {timeAgo(when)}
                  {post && (
                    <span className="flex items-center gap-2.5">
                      <span className="flex items-center gap-1" title="Lajkova">
                        <IconHeart size={14} />
                        {post.likeCount}
                      </span>
                      <span className="flex items-center gap-1" title="Komentara">
                        <IconMessageCircle size={14} />
                        {post.commentCount}
                      </span>
                      {isMe && (
                        <span className="relative z-10">
                          <DeleteButton label="Obriši objavu" remove={() => deletePost(post.id)} onDeleted={() => setDeleted((d) => [...d, post.id])} />
                        </span>
                      )}
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}
