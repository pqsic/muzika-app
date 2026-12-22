// API sloj: JEDINO mjesto gdje frontend dobija podatke.
// Uz svaku funkciju piše koja baza stoji iza nje. Vite prosljeđuje /api na backend.

import type { Comment, NowListening, Post, Profile, ProfileTab, SearchResult, SimilarUser, Song, SuggestedUser, TasteMatch } from '../types'

/**
 * PRIVREMENO, do prijave (faza 5): korisnik se bira sa ?kao=username i pamti se za ovaj tab.
 * Dva taba = dva korisnika, što je zgodno za demo.
 */
function username(): string {
  const chosen = new URLSearchParams(window.location.search).get('kao')
  if (chosen) sessionStorage.setItem('vinyl-user', chosen)
  return sessionStorage.getItem('vinyl-user') ?? 'amar'
}
const ME = username()

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function http<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-User-Id': encodeURIComponent(ME) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) throw new ApiError(res.status, `${method} ${path}: ${res.status}`)
  return (res.status === 204 ? undefined : await res.json()) as T
}

const get = <T>(path: string) => http<T>('GET', path)
const post = <T = void>(path: string, body?: unknown) => http<T>('POST', path, body)
/** Uključi = POST, isključi = DELETE (lajk, praćenje) */
const toggle = (path: string, on: boolean) => http<void>(on ? 'POST' : 'DELETE', path)
const enc = encodeURIComponent

/** Sve tri baze */
export const getMe = () => get<Profile>('/me')

// ───────── Početna ─────────

export const FEED_PAGE = 20

/** Cassandra: feed_by_user + post_stats + post_likes_by_user */
export const getFeed = (before?: string) => get<Post[]>(`/feed?limit=${FEED_PAGE}${before ? `&before=${before}` : ''}`)

/** Cassandra: now_listening_by_user (sada) + Neo4j N1 (zadnji put) */
export const getNowListening = () => get<NowListening[]>('/now-listening')

/** Neo4j N4 (collaborative filtering) */
export const getWeeklyMix = () => get<Song[]>('/recommendations/songs')

/** Neo4j N3 (Jaccard) */
export const getSimilarUsers = () => get<SimilarUser[]>('/recommendations/users')

/** Neo4j N5 (prijatelji prijatelja) */
export const getFriendsOfFriends = () => get<SuggestedUser[]>('/recommendations/friends')

// ───────── Objave ─────────

/** Cassandra: posts_by_user + feed_by_user (fan-out) · Neo4j: ko me prati */
export const createPost = (song: Song, caption: string) => post<Post>('/posts', { songId: song.id, caption })

/** Cassandra: post_likes_by_user + post_stats */
export const togglePostLike = (postId: string, like: boolean) => toggle(`/posts/${postId}/like`, like)

/** Cassandra: comments_by_post */
export const getComments = (postId: string) => get<Comment[]>(`/posts/${postId}/comments`)

/** Cassandra: comments_by_post + post_stats */
export const addComment = (postId: string, text: string) => post<Comment>(`/posts/${postId}/comments`, { text })

// ───────── Pjesme ─────────

/** Cassandra: song_likes_by_user, liked_songs_by_user, brojači · Neo4j: LIKED */
export const toggleSongLike = (songId: string, like: boolean) => toggle(`/songs/${songId}/like`, like)

/** Cassandra: istorija + brojači + now_listening (fan-out) · Neo4j: LISTENED */
export const recordPlay = (songId: string) => post(`/songs/${songId}/play`)

/** Svjež Deezer link za 30 s isječak (ističe za 15 min, pa se ne čuva) */
export const getPreviewUrl = async (songId: string) => (await get<{ previewUrl: string | null }>(`/songs/${songId}/preview`)).previewUrl

/** Neo4j N9 (full-text indeksi) */
export const search = (q: string) => get<SearchResult>(`/search?q=${enc(q)}`)

/** Neo4j */
export const getGenres = () => get<string[]>('/genres')

/** Neo4j N10 */
export const getGenreSongs = (genre: string) => get<Song[]>(`/genres/${enc(genre)}/songs`)

// ───────── Profil ─────────

/** Postgres (bio) + Neo4j N6/N7 + Cassandra: user_stats. null = ne postoji */
export async function getProfile(name: string): Promise<Profile | null> {
  try {
    return await get<Profile>(`/users/${enc(name)}`)
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}

/** Neo4j: FOLLOWS · Cassandra: dopuni ili očisti feed */
export const toggleFollow = (name: string, follow: boolean) => toggle(`/users/${enc(name)}/follow`, follow)

/** Neo4j N8 */
export const getTasteMatch = (name: string) => get<TasteMatch>(`/users/${enc(name)}/taste-match`)

/** Cassandra: posts_by_user / liked_songs_by_user / listening_history_by_user */
export async function getProfileTab(name: string, tab: ProfileTab): Promise<{ song: Song; when: string }[]> {
  if (tab === 'posts') {
    const posts = await get<Post[]>(`/users/${enc(name)}/posts`)
    return posts.map((p) => ({ song: p.song, when: p.createdAt }))
  }
  return get(`/users/${enc(name)}/${tab}`)
}
