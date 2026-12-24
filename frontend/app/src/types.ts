// Tipovi podataka koje frontend dobija od backenda.
// Nazivi prate Cassandra tabele i Neo4j upite (docs/cassandra-model.md, docs/neo4j-model.md).

export interface UserSummary {
  id: string
  username: string // avatar (boja + inicijal) frontend računa iz id-a i username-a, vidi avatarColor()
}

export interface Song {
  id: string
  title: string
  artist: string
  album: string | null
  coverUrl: string | null
  genres: string[]
  likedByMe: boolean // Cassandra: song_likes_by_user
}

/** Cassandra: feed_by_user + post_stats + post_likes_by_user */
export interface Post {
  id: string
  author: UserSummary
  song: Song
  caption: string
  createdAt: string // ISO
  likeCount: number
  commentCount: number
  likedByMe: boolean
}

/** Cassandra: comments_by_post */
export interface Comment {
  id: string
  author: UserSummary
  text: string
  createdAt: string
}

/** Cassandra: now_listening_by_user (+ Neo4j: koga pratim) */
export interface NowListening {
  friend: UserSummary
  song: Song | null // null = ne sluša sada (prikazuje se "prije 2h")
  lastSeen: string
}

/** Neo4j N3: ljudi sličnog ukusa */
export interface SimilarUser {
  user: UserSummary
  matchPercent: number
}

/** Neo4j N5: prijatelji prijatelja */
export interface SuggestedUser {
  user: UserSummary
  mutual: number
  via: string[] // do 3 username-a
}

/** Neo4j N13: pjesma koju vole ljudi koje pratim */
export interface FollowingSong {
  song: Song
  people: number
  via: string[] // do 2 username-a
}

export interface Artist {
  id: string
  name: string
  imageUrl: string | null
}

/** Neo4j N9: pretraga */
export interface SearchResult {
  songs: Song[]
  artists: Artist[]
  users: UserSummary[]
}

/** Profil: Postgres (ime, bio) + Neo4j N6/N7 + Cassandra user_stats */
export interface Profile {
  user: UserSummary
  displayName: string | null
  bio: string | null
  followers: number
  following: number
  likeCount: number
  playCount: number
  followedByMe: boolean
  topGenres: { name: string; score: number }[]
}

/** Neo4j N8: "Vi i X" */
export interface TasteMatch {
  matchPercent: number
  commonSongs: number
  commonArtists: number
  commonFriends: number
}

export type FollowList = 'followers' | 'following'
/** Cassandra: playlists_by_user + songs_by_playlist */
export interface PlaylistSummary {
  id: string
  name: string
  songCount: number
  covers: string[]
  containsSong: boolean
}

export interface Playlist {
  id: string
  name: string
  owner: UserSummary
  songs: Song[]
}

export type ProfileTab = 'posts' | 'playlists' | 'likes' | 'history'
