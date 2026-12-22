import { useEffect, useState } from 'react'
import {
  IconGuitarPick,
  IconHeadphones,
  IconHeart,
  IconMicrophone2,
  IconMusic,
  IconPiano,
  IconSearch,
  IconVinyl,
  IconWaveSine,
} from '@tabler/icons-react'
import type { Icon } from '@tabler/icons-react'
import { Link } from 'react-router-dom'
import type { SearchResult } from '../types'
import { getGenres, getGenreSongs, search } from '../api/api'
import { Avatar } from '../components/Avatar'
import { Cover } from '../components/Cover'
import { useLoad } from '../useLoad'

// Izgled žanrova; koji žanrovi postoje dolazi iz Neo4j
const genreStyle: Record<string, { color: string; icon: Icon }> = {
  Rock: { color: '#1b1a18', icon: IconGuitarPick },
  Pop: { color: '#ff5a36', icon: IconMicrophone2 },
  'Hip-hop': { color: '#0f766e', icon: IconHeadphones },
  Elektronika: { color: '#7c3aed', icon: IconWaveSine },
  Jazz: { color: '#e0a400', icon: IconMusic },
  Indie: { color: '#be185d', icon: IconVinyl },
  Klasika: { color: '#1d4ed8', icon: IconPiano },
  Sevdah: { color: '#3a7d44', icon: IconHeart },
}
const otherGenre = { color: '#475569', icon: IconMusic }
const nothing: SearchResult = { songs: [], artists: [], users: [] }

export function SearchPage() {
  const [query, setQuery] = useState('')
  const [genre, setGenre] = useState<string | null>(null)
  const [term, setTerm] = useState('') // query kad korisnik prestane da kuca

  useEffect(() => {
    const t = setTimeout(() => setTerm(query.trim()), 200)
    return () => clearTimeout(t)
  }, [query])

  const { data: genres } = useLoad('genres', getGenres)
  // Žanr ide preko veza u grafu (N10), a tekst preko full-text indeksa (N9)
  const { last, failed } = useLoad(genre ? `genre:${genre}` : `text:${term}`, async () => {
    if (genre) return { ...nothing, songs: await getGenreSongs(genre) }
    return term ? search(term) : nothing
  })
  const { songs, artists, users } = last ?? nothing
  const empty = !songs.length && !artists.length && !users.length

  const type = (text: string) => {
    setGenre(null)
    setQuery(text)
  }

  return (
    <>
      <div className="pt-7 pb-9 text-center">
        <h1 className="mb-5.5 font-display text-5xl leading-none font-bold max-sm:text-4xl">
          Šta želiš <em className="text-coral not-italic">čuti</em> danas?
        </h1>
        <label className="mx-auto flex max-w-160 items-center gap-3 rounded-full border-2 border-ink bg-paper px-6 py-4">
          <IconSearch size={22} />
          <input
            value={query}
            onChange={(e) => type(e.target.value)}
            placeholder="Pjesma, izvođač ili korisnik"
            maxLength={100}
            className="flex-1 bg-transparent text-lg outline-none"
            autoFocus
          />
        </label>
      </div>

      {(genre || term) && (
        <section className="mb-10">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="font-display text-2xl font-bold">{genre ?? 'Rezultati'}</h2>
            <span className="text-sm text-muted">{genre ? 'Najpopularnije pjesme' : 'Pjesme · Izvođači · Ljudi'}</span>
          </div>

          {failed && <p className="text-coral">Pretraga nije uspjela. Provjeri da li backend radi.</p>}
          {!failed && empty && <p className="text-muted">Nema rezultata za „{genre ?? term}”.</p>}

          {(users.length > 0 || artists.length > 0) && (
            <div className="mb-6 flex flex-wrap gap-2.5">
              {users.map((u) => (
                <Link key={u.id} to={`/u/${u.username}`} className="flex items-center gap-2 rounded-full border border-line bg-paper py-1.5 pr-4 pl-1.5 font-semibold hover:border-ink">
                  <Avatar user={u} size={30} link={false} />
                  {u.username}
                </Link>
              ))}
              {artists.map((a) => (
                <button key={a.id} type="button" onClick={() => type(a.name)} className="flex cursor-pointer items-center gap-2 rounded-full border border-line bg-paper py-1.5 pr-4 pl-1.5 font-semibold hover:border-ink">
                  {a.imageUrl && <img src={a.imageUrl} alt="" className="size-7.5 rounded-full object-cover" />}
                  {a.name}
                  <span className="text-xs font-normal text-muted">izvođač</span>
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-4 gap-5 max-lg:grid-cols-2">
            {songs.map((s) => (
              <div key={s.id}>
                <Cover song={s} className="aspect-square w-full" />
                <b className="mt-2.5 block font-semibold">{s.title}</b>
                <span className="text-sm text-muted">{s.artist}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-4 font-display text-2xl font-bold">Istraži žanrove</h2>
        <div className="grid grid-cols-4 gap-4 max-lg:grid-cols-2">
          {genres?.map((name) => {
            const { color, icon: GenreIcon } = genreStyle[name] ?? otherGenre
            return (
              <button
                key={name}
                type="button"
                onClick={() => {
                  setQuery('')
                  setGenre(name)
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
                className="relative h-32.5 cursor-pointer overflow-hidden rounded-[20px] p-4.5 text-left font-display text-[22px] font-bold text-white transition hover:scale-[1.02] hover:-rotate-1"
                style={{ background: color }}
              >
                {name}
                <GenreIcon size={90} className="absolute -right-1.5 -bottom-3.5 opacity-25" />
              </button>
            )
          })}
        </div>
      </section>
    </>
  )
}
