// API sloj: JEDINO mjesto gdje frontend dobija podatke.
// Sada vraća probne podatke iz mockData.ts.
// Kad backend endpoint bude gotov, tijelo funkcije se zamijeni pozivom `http(...)`,
// a komponente ostaju iste. Uz svaku funkciju piše koji endpoint i koja baza.

import type { Comment, NowListening, Post, Profile, ProfileTab, SimilarUser, Song, TasteMatch, UserSummary } from '../types'
import { allSongs, comments, ME, posts, profiles, songs, users } from './mockData'

const delay = <T,>(value: T, ms = 150) => new Promise<T>((r) => setTimeout(() => r(value), ms))

// Za kasnije, kad backend bude spreman:
// async function http<T>(path: string, init?: RequestInit): Promise<T> {
//   const res = await fetch(`/api${path}`, { headers: { 'Content-Type': 'application/json' }, ...init })
//   if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
//   return res.json() as Promise<T>
// }

export const currentUser = (): UserSummary => ME

/** GET /feed  ·  Cassandra: feed_by_user + post_stats + post_likes_by_user */
export function getFeed(): Promise<Post[]> {
  return delay([...posts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
}

/** GET /now-listening  ·  Neo4j (koga pratim) + Cassandra: now_listening_by_user */
export function getNowListening(): Promise<NowListening[]> {
  const now = new Date().toISOString()
  return delay([
    { friend: users.haris, song: songs.numb, lastSeen: now },
    { friend: users.ena, song: songs.yellow, lastSeen: now },
    { friend: users.tarik, song: songs.creep, lastSeen: now },
    { friend: users.lejla, song: null, lastSeen: 'prije 2h' },
    { friend: users.selma, song: null, lastSeen: 'juče' },
    { friend: users.damir, song: null, lastSeen: 'juče' },
  ])
}

/** GET /recommendations/users  ·  Neo4j N3 (Jaccard) */
export function getSimilarUsers(): Promise<SimilarUser[]> {
  return delay([
    { user: users.lejla, matchPercent: 87 },
    { user: users.damir, matchPercent: 74 },
    { user: users.selma, matchPercent: 69 },
  ])
}

/** GET /recommendations/songs  ·  Neo4j N4 (collaborative filtering) */
export function getWeeklyMix(): Promise<Song[]> {
  return delay([songs.clocks, songs.end, songs.karma, songs.fixyou, songs.viva])
}

/** POST /posts/{id}/like  ·  DELETE /posts/{id}/like  ·  Cassandra: post_likes_by_user + post_stats */
export function togglePostLike(postId: string, like: boolean): Promise<void> {
  const p = posts.find((x) => x.id === postId)
  if (p && p.likedByMe !== like) {
    p.likedByMe = like
    p.likeCount += like ? 1 : -1
  }
  return delay(undefined, 50)
}

/** GET /posts/{id}/comments  ·  Cassandra: comments_by_post */
export function getComments(postId: string): Promise<Comment[]> {
  return delay(comments[postId] ?? [])
}

/** POST /posts/{id}/comments  ·  Cassandra: comments_by_post + post_stats */
export function addComment(postId: string, text: string): Promise<Comment> {
  const c: Comment = { id: crypto.randomUUID(), author: ME, text, createdAt: new Date().toISOString() }
  ;(comments[postId] ??= []).push(c)
  const p = posts.find((x) => x.id === postId)
  if (p) p.commentCount += 1
  return delay(c, 50)
}

/** POST /posts  ·  Cassandra: posts_by_user + feed_by_user (fan-out) · Neo4j: ko me prati */
export function createPost(song: Song, caption: string): Promise<Post> {
  const p: Post = { id: crypto.randomUUID(), author: ME, song, caption, createdAt: new Date().toISOString(), likeCount: 0, commentCount: 0, likedByMe: false }
  posts.unshift(p)
  return delay(p)
}

/** GET /search?q=  ·  Neo4j N9 (full-text indeks) */
export function searchSongs(q: string): Promise<Song[]> {
  const t = q.trim().toLowerCase()
  if (!t) return delay([])
  return delay(allSongs.filter((s) => s.title.toLowerCase().includes(t) || s.artist.toLowerCase().includes(t)))
}

/** GET /genres  ·  Neo4j */
export function getGenres(): Promise<{ name: string; color: string; icon: string }[]> {
  return delay([
    { name: 'Rock', color: '#1b1a18', icon: 'guitar' },
    { name: 'Pop', color: '#ff5a36', icon: 'mic' },
    { name: 'Hip-hop', color: '#0f766e', icon: 'headphones' },
    { name: 'Elektronika', color: '#7c3aed', icon: 'wave' },
    { name: 'Jazz', color: '#e0a400', icon: 'music' },
    { name: 'Indie', color: '#be185d', icon: 'vinyl' },
    { name: 'Klasika', color: '#1d4ed8', icon: 'piano' },
    { name: 'Sevdah', color: '#3a7d44', icon: 'heart' },
  ])
}

/** GET /users/{username}  ·  Neo4j N6/N7 + Cassandra: user_stats */
export function getProfile(username: string): Promise<Profile | null> {
  const user = users[username]
  const p = profiles[username]
  return delay(user && p ? { user, ...p } : null)
}

/** POST/DELETE /users/{id}/follow  ·  Neo4j: FOLLOWS */
export function toggleFollow(username: string, follow: boolean): Promise<void> {
  const p = profiles[username]
  if (p && p.followedByMe !== follow) {
    p.followedByMe = follow
    p.followers += follow ? 1 : -1
  }
  return delay(undefined, 50)
}

/** GET /users/{id}/taste-match  ·  Neo4j N8 */
export function getTasteMatch(username: string): Promise<TasteMatch> {
  const seed = username.length * 7
  return delay({ matchPercent: 50 + (seed % 40), commonSongs: 20 + seed, commonArtists: 3 + (seed % 5), commonFriends: seed % 4 })
}

/**
 * Tabovi profila:
 *  posts   → GET /users/{id}/posts    · Cassandra: posts_by_user
 *  likes   → GET /users/{id}/likes    · Cassandra: liked_songs_by_user
 *  history → GET /users/{id}/history  · Cassandra: listening_history_by_user
 */
export function getProfileTab(username: string, tab: ProfileTab): Promise<{ song: Song; when: string }[]> {
  const user = users[username]
  if (!user) return delay([])
  if (tab === 'posts') {
    return delay(posts.filter((p) => p.author.id === user.id).map((p) => ({ song: p.song, when: p.createdAt })))
  }
  const list = tab === 'likes' ? [songs.numb, songs.creep, songs.hotel, songs.clocks, songs.karma] : [songs.done, songs.numb, songs.yellow, songs.end, songs.viva]
  return delay(list.map((song, i) => ({ song, when: new Date(Date.now() - (i + 1) * 3_600_000 * (tab === 'likes' ? 24 : 1)).toISOString() })))
}

/** POST /songs/{id}/play  ·  Cassandra: istorija + brojači + now_listening (fan-out) · Neo4j: LISTENED */
export function recordPlay(_songId: string): Promise<void> {
  return delay(undefined, 0)
}
