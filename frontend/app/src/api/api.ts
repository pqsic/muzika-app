// API sloj: JEDINO mjesto gdje frontend dobija podatke.
// Uz svaku funkciju piše koja baza stoji iza nje. Vite prosljeđuje /api na backend.

import type { Comment, FollowingSong, FollowList, NowListening, Playlist, PlaylistSummary, Post, Profile, ProfileTab, SearchResult, SimilarUser, Song, SuggestedUser, TasteMatch, UserSummary } from '../types'

// Token je u sessionStorage: prijava važi za ovaj tab, pa dva taba mogu biti dva korisnika.
const TOKEN_KEY = 'vinyl-token'
let onSignOut = () => {}

export const isSignedIn = () => sessionStorage.getItem(TOKEN_KEY) !== null

/** Poziva se kad se korisnik odjavi ili kad backend odbije token (istekao je). */
export const setSignOutHandler = (handler: () => void) => {
  onSignOut = handler
}

export function signOut() {
  sessionStorage.removeItem(TOKEN_KEY)
  onSignOut()
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function http<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = sessionStorage.getItem(TOKEN_KEY)
  const isForm = body instanceof URLSearchParams // browser sam postavi Content-Type
  const res = await fetch(`/api${path}`, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body !== undefined && !isForm && { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  })
  if (!res.ok) {
    // Samo ako je to i dalje isti token: stari odgovor ne smije odjaviti novu prijavu
    if (res.status === 401 && token && token === sessionStorage.getItem(TOKEN_KEY)) signOut()
    const detail = await res.json().then((b) => b.detail, () => null)
    throw new ApiError(res.status, typeof detail === 'string' ? detail : `${method} ${path}: ${res.status}`)
  }
  return (res.status === 204 ? undefined : await res.json()) as T
}

const get = <T>(path: string) => http<T>('GET', path)
const post = <T = void>(path: string, body?: unknown) => http<T>('POST', path, body)
/** Uključi = POST, isključi = DELETE (lajk, praćenje) */
const toggle = (path: string, on: boolean) => http<void>(on ? 'POST' : 'DELETE', path)
const enc = encodeURIComponent

/** null umjesto greške kad traženo ne postoji */
const orNull = <T>(request: Promise<T>): Promise<T | null> =>
  request.catch((e) => {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  })

// ───────── Prijava ─────────

interface Token {
  access_token: string
}

/** Postgres (bcrypt hash) · `name` je username ili email */
export async function login(name: string, password: string) {
  const token = await post<Token>('/auth/login', new URLSearchParams({ username: name, password }))
  sessionStorage.setItem(TOKEN_KEY, token.access_token)
}

/** Postgres: users · Neo4j: čvor User */
export async function register(username: string, email: string, password: string) {
  const token = await post<Token>('/auth/register', { username, email, password })
  sessionStorage.setItem(TOKEN_KEY, token.access_token)
}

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

/** Neo4j N13 (šta vole ljudi koje pratim) */
export const getSongsFromFollowing = () => get<FollowingSong[]>('/recommendations/following')

/** Neo4j N3 (Jaccard) */
export const getSimilarUsers = () => get<SimilarUser[]>('/recommendations/users')

/** Neo4j N5 (prijatelji prijatelja) */
export const getFriendsOfFriends = () => get<SuggestedUser[]>('/recommendations/friends')

// ───────── Objave ─────────

/** Cassandra: posts_by_user + feed_by_user (fan-out) · Neo4j: ko me prati */
export const createPost = (song: Song, caption: string) => post<Post>('/posts', { songId: song.id, caption })

/** Samo svoju · Cassandra: posts_by_user + kopije u feedovima, komentari i brojači · Neo4j: ko me prati */
export const deletePost = (postId: string) => http<void>('DELETE', `/posts/${postId}`)

/** Cassandra: post_likes_by_user + post_stats */
export const togglePostLike = (postId: string, like: boolean) => toggle(`/posts/${postId}/like`, like)

/** Cassandra: likes_by_post · ko je lajkovao objavu */
export const getPostLikes = (postId: string) => get<UserSummary[]>(`/posts/${postId}/likes`)

export const COMMENTS_PAGE = 20

/** Cassandra: comments_by_post · najnovija strana, ili starija od `before`; od najstarijeg ka najnovijem */
export const getComments = (postId: string, before?: string) =>
  get<Comment[]>(`/posts/${postId}/comments?limit=${COMMENTS_PAGE}${before ? `&before=${before}` : ''}`)

/** Cassandra: comments_by_post + post_stats */
export const addComment = (postId: string, text: string) => post<Comment>(`/posts/${postId}/comments`, { text })

/** Svoj komentar ili bilo koji na svojoj objavi · Cassandra: comments_by_post + post_stats */
export const deleteComment = (postId: string, commentId: string) => http<void>('DELETE', `/posts/${postId}/comments/${commentId}`)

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
export const getProfile = (name: string) => orNull(get<Profile>(`/users/${enc(name)}`))

/** Postgres (ime, bio) · Neo4j: kopija imena za pretragu. Prazno polje briše vrijednost */
export const updateProfile = (displayName: string, bio: string) => http<Profile>('PUT', '/me', { displayName, bio })

/** Neo4j: FOLLOWS · Cassandra: dopuni ili očisti feed */
export const toggleFollow = (name: string, follow: boolean) => toggle(`/users/${enc(name)}/follow`, follow)

/** Neo4j: FOLLOWS u jednom ili drugom smjeru */
export const getFollowList = (name: string, list: FollowList) => get<UserSummary[]>(`/users/${enc(name)}/${list}`)

/** Neo4j N8 */
export const getTasteMatch = (name: string) => get<TasteMatch>(`/users/${enc(name)}/taste-match`)

/** Cassandra: posts_by_user / liked_songs_by_user / listening_history_by_user */
export async function getProfileTab(name: string, tab: Exclude<ProfileTab, 'playlists'>): Promise<{ song: Song; when: string; post?: Post }[]> {
  if (tab === 'posts') {
    const posts = await get<Post[]>(`/users/${enc(name)}/posts`)
    return posts.map((p) => ({ song: p.song, when: p.createdAt, post: p })) // cijela objava: za prozor sa detaljima
  }
  return get(`/users/${enc(name)}/${tab}`)
}

// ───────── Plej-liste (Cassandra: playlists_by_user, songs_by_playlist · Neo4j: kopija) ─────────

/** Uz songId svaka lista kaže da li već sadrži tu pjesmu */
export const getPlaylists = (name: string, songId?: string) =>
  get<PlaylistSummary[]>(`/users/${enc(name)}/playlists${songId ? `?song_id=${enc(songId)}` : ''}`)

export const createPlaylist = (name: string) => post<PlaylistSummary>('/playlists', { name })

/** null = ne postoji */
export const getPlaylist = (id: string) => orNull(get<Playlist>(`/playlists/${enc(id)}`))

export const deletePlaylist = (id: string) => http<void>('DELETE', `/playlists/${enc(id)}`)

export const togglePlaylistSong = (id: string, songId: string, add: boolean) => toggle(`/playlists/${enc(id)}/songs/${enc(songId)}`, add)

/** Neo4j N12: pjesme koje su u drugim listama zajedno sa ovima */
export const getPlaylistSuggestions = (id: string) => get<Song[]>(`/playlists/${enc(id)}/recommendations`)
