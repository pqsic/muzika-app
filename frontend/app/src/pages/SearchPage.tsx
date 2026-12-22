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
import type { Song } from '../types'
import { getGenres, searchSongs } from '../api/api'
import { Cover } from '../components/Cover'

const genreIcons: Record<string, Icon> = {
  guitar: IconGuitarPick,
  mic: IconMicrophone2,
  headphones: IconHeadphones,
  wave: IconWaveSine,
  music: IconMusic,
  vinyl: IconVinyl,
  piano: IconPiano,
  heart: IconHeart,
}

export function SearchPage() {
  const [query, setQuery] = useState('coldplay')
  const [results, setResults] = useState<Song[]>([])
  const [genres, setGenres] = useState<{ name: string; color: string; icon: string }[]>([])

  useEffect(() => {
    void getGenres().then(setGenres)
  }, [])

  useEffect(() => {
    const t = setTimeout(() => void searchSongs(query).then(setResults), 200)
    return () => clearTimeout(t)
  }, [query])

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
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Pjesma, izvođač ili korisnik"
            className="flex-1 bg-transparent text-lg outline-none"
            autoFocus
          />
        </label>
      </div>

      {query.trim() && (
        <section className="mb-10">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="font-display text-2xl font-bold">Rezultati</h2>
            <span className="text-sm text-muted">Pjesme · Izvođači · Ljudi</span>
          </div>
          {results.length === 0 ? (
            <p className="text-muted">Nema rezultata za „{query}”.</p>
          ) : (
            <div className="grid grid-cols-4 gap-5 max-lg:grid-cols-2">
              {results.map((s) => (
                <div key={s.id}>
                  <Cover song={s} className="aspect-square w-full" />
                  <b className="mt-2.5 block font-semibold">{s.title}</b>
                  <span className="text-sm text-muted">{s.artist}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <section>
        <h2 className="mb-4 font-display text-2xl font-bold">Istraži žanrove</h2>
        <div className="grid grid-cols-4 gap-4 max-lg:grid-cols-2">
          {genres.map((g) => {
            const GenreIcon = genreIcons[g.icon] ?? IconMusic
            return (
              <button
                key={g.name}
                type="button"
                onClick={() => setQuery(g.name)}
                className="relative h-32.5 cursor-pointer overflow-hidden rounded-[20px] p-4.5 text-left font-display text-[22px] font-bold text-white transition hover:scale-[1.02] hover:-rotate-1"
                style={{ background: g.color }}
              >
                {g.name}
                <GenreIcon size={90} className="absolute -right-1.5 -bottom-3.5 opacity-25" />
              </button>
            )
          })}
        </div>
      </section>
    </>
  )
}
