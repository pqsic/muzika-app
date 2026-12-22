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
  album?: string
  year?: number
  genres: string[]
  color: string // boja omota (dok nema slika)
  previewUrl?: string // 30s isječak (Deezer)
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
  song: Song | null // null = slušao ranije (prikazuje se "prije 2h")
  lastSeen: string
}

/** Neo4j N3: ljudi sličnog ukusa */
export interface SimilarUser {
  user: UserSummary
  matchPercent: number
}

/** Profil: Neo4j N6/N7 + Cassandra user_stats */
export interface Profile {
  user: UserSummary
  bio: string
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

export type ProfileTab = 'posts' | 'likes' | 'history'
