// PROBNI PODACI — zamjenjuju backend dok endpointi ne budu gotovi (faza 4).
import type { Comment, Post, Profile, Song, UserSummary } from '../types'

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString()

export const users: Record<string, UserSummary> = {
  amar: { id: 'u-amar', username: 'amar' },
  haris: { id: 'u-haris', username: 'haris' },
  ena: { id: 'u-ena', username: 'ena' },
  tarik: { id: 'u-tarik', username: 'tarik' },
  lejla: { id: 'u-lejla', username: 'lejla' },
  selma: { id: 'u-selma', username: 'selma' },
  damir: { id: 'u-damir', username: 'damir' },
}

export const ME = users.amar

export const songs: Record<string, Song> = {
  numb: { id: 's-numb', title: 'Numb', artist: 'Linkin Park', album: 'Meteora', year: 2003, genres: ['nu-metal', 'rock'], color: '#2f3640' },
  yellow: { id: 's-yellow', title: 'Yellow', artist: 'Coldplay', album: 'Parachutes', year: 2000, genres: ['britpop'], color: '#e0a400' },
  hotel: { id: 's-hotel', title: 'Hotel California', artist: 'Eagles', album: 'Hotel California', year: 1976, genres: ['classic rock'], color: '#c2410c' },
  clocks: { id: 's-clocks', title: 'Clocks', artist: 'Coldplay', album: 'A Rush of Blood to the Head', year: 2002, genres: ['britpop'], color: '#1d4ed8' },
  fixyou: { id: 's-fixyou', title: 'Fix You', artist: 'Coldplay', album: 'X&Y', year: 2005, genres: ['britpop'], color: '#0f766e' },
  viva: { id: 's-viva', title: 'Viva la Vida', artist: 'Coldplay', album: 'Viva la Vida', year: 2008, genres: ['pop'], color: '#7c3aed' },
  creep: { id: 's-creep', title: 'Creep', artist: 'Radiohead', album: 'Pablo Honey', year: 1993, genres: ['alternative'], color: '#be185d' },
  done: { id: 's-done', title: "What I've Done", artist: 'Linkin Park', album: 'Minutes to Midnight', year: 2007, genres: ['rock'], color: '#1e40af' },
  end: { id: 's-end', title: 'In the End', artist: 'Linkin Park', album: 'Hybrid Theory', year: 2000, genres: ['nu-metal'], color: '#b91c1c' },
  karma: { id: 's-karma', title: 'Karma Police', artist: 'Radiohead', album: 'OK Computer', year: 1997, genres: ['alternative'], color: '#475569' },
}

export const allSongs = Object.values(songs)

export const posts: Post[] = [
  { id: 'p1', author: users.haris, song: songs.numb, caption: 'Ovo slušam cijelo jutro, ne mogu prestati.', createdAt: minutesAgo(12), likeCount: 24, commentCount: 2, likedByMe: true },
  { id: 'p2', author: users.ena, song: songs.yellow, caption: 'Savršeno za kišno popodne.', createdAt: minutesAgo(60), likeCount: 11, commentCount: 0, likedByMe: false },
  { id: 'p3', author: users.tarik, song: songs.hotel, caption: 'Stara ljubav ne zaboravlja se.', createdAt: minutesAgo(60 * 22), likeCount: 37, commentCount: 1, likedByMe: false },
  { id: 'p4', author: users.haris, song: songs.done, caption: 'Za trening, glasno!', createdAt: minutesAgo(60 * 50), likeCount: 8, commentCount: 0, likedByMe: false },
  { id: 'p5', author: users.lejla, song: songs.karma, caption: 'OK Computer i dalje drži.', createdAt: minutesAgo(60 * 30), likeCount: 15, commentCount: 0, likedByMe: false },
]

export const comments: Record<string, Comment[]> = {
  p1: [
    { id: 'c1', author: users.ena, text: 'Klasik!', createdAt: minutesAgo(10) },
    { id: 'c2', author: users.tarik, text: 'Najbolji album ikad', createdAt: minutesAgo(8) },
  ],
  p3: [{ id: 'c3', author: users.amar, text: 'Solo na kraju 🔥', createdAt: minutesAgo(60 * 20) }],
}

export const profiles: Record<string, Omit<Profile, 'user'>> = {
  amar: { bio: 'Rock, alternativa i dugačke playliste.', followers: 54, following: 61, likeCount: 120, playCount: 860, followedByMe: false, topGenres: [{ name: 'Rock', score: 70 }, { name: 'Nu-metal', score: 55 }, { name: 'Alternative', score: 30 }, { name: 'Pop', score: 12 }] },
  haris: { bio: 'Rock, kafa i dugačke vožnje. Sarajevo.', followers: 128, following: 97, likeCount: 342, playCount: 1200, followedByMe: true, topGenres: [{ name: 'Rock', score: 82 }, { name: 'Alternative', score: 64 }, { name: 'Nu-metal', score: 47 }, { name: 'Pop', score: 21 }] },
  ena: { bio: 'Britpop i kišni dani.', followers: 88, following: 70, likeCount: 210, playCount: 950, followedByMe: true, topGenres: [{ name: 'Britpop', score: 90 }, { name: 'Pop', score: 60 }, { name: 'Indie', score: 35 }] },
  tarik: { bio: 'Classic rock zauvijek.', followers: 45, following: 52, likeCount: 98, playCount: 610, followedByMe: false, topGenres: [{ name: 'Classic rock', score: 88 }, { name: 'Rock', score: 70 }] },
  lejla: { bio: 'Radiohead je religija.', followers: 140, following: 80, likeCount: 400, playCount: 2100, followedByMe: false, topGenres: [{ name: 'Alternative', score: 92 }, { name: 'Rock', score: 58 }] },
}
