import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Song } from '../types'
import { getPreviewUrl, recordPlay } from '../api/api'

const PREVIEW_SECONDS = 30

interface PlayerState {
  song: Song | null
  playing: boolean
  silent: boolean // isječak nije dostupan, pa ide samo prikaz napretka
  progress: number // sekunde
  sharedBy?: string
  play: (song: Song, sharedBy?: string, queue?: Song[]) => void
  toggle: () => void
  skip: { prev?: () => void; next?: () => void }
}

const PlayerCtx = createContext<PlayerState | null>(null)

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [song, setSong] = useState<Song | null>(null)
  const [queue, setQueue] = useState<Song[]>([])
  const [sharedBy, setSharedBy] = useState<string>()
  const [playing, setPlaying] = useState(false)
  const [silent, setSilent] = useState(false)
  const [progress, setProgress] = useState(0)
  const audio = useRef<HTMLAudioElement | null>(null)
  const wanted = useRef(false) // isto što i `playing`, ali čitljivo iz odgovora koji stigne kasnije
  const request = useRef(0) // broj zadnjeg klika: stariji Deezer odgovori se ignorišu

  const play = (s: Song, by?: string, list: Song[] = []) => {
    const id = ++request.current
    audio.current?.pause()
    audio.current = null
    setSong(s)
    setQueue(list)
    setSharedBy(by)
    setProgress(0)
    setSilent(false)
    setPlaying(true)
    recordPlay(s.id).catch(() => {}) // istorija slušanja, brojači, "ko trenutno sluša"

    getPreviewUrl(s.id)
      .catch(() => null)
      .then((url) => {
        if (id !== request.current) return
        if (!url) return setSilent(true)
        const a = new Audio(url)
        audio.current = a
        a.onerror = () => {
          if (id !== request.current) return
          audio.current = null
          setSilent(true)
        }
        // Korisnik je možda pauzirao dok se link učitavao
        if (wanted.current) a.play().catch(() => id === request.current && setPlaying(false))
      })
  }

  const toggle = () => {
    const next = !playing
    if (next && progress >= PREVIEW_SECONDS) {
      setProgress(0)
      if (audio.current) audio.current.currentTime = 0
    }
    if (next) audio.current?.play().catch(() => setPlaying(false))
    else audio.current?.pause()
    setPlaying(next)
  }

  const at = song ? queue.findIndex((q) => q.id === song.id) : -1
  const go = (s?: Song) => (at >= 0 && s ? () => play(s, sharedBy, queue) : undefined)
  const prev = go(queue[at - 1])
  const next = go(queue[at + 1])

  useEffect(() => {
    wanted.current = playing
  }, [playing])

  // Odjava: zaustavi zvuk i odbaci odgovor koji još nije stigao
  useEffect(
    () => () => {
      request.current++
      audio.current?.pause()
    },
    [],
  )

  // Napredak: iz zvuka ako postoji; bez isječka se samo broji. Dok se link učitava, stoji.
  useEffect(() => {
    if (!playing) return
    const t = setInterval(() => {
      if (audio.current) setProgress(audio.current.ended ? PREVIEW_SECONDS : Math.min(audio.current.currentTime, PREVIEW_SECONDS))
      else if (silent) setProgress((x) => Math.min(x + 0.25, PREVIEW_SECONDS))
    }, 250)
    return () => clearInterval(t)
  }, [playing, silent])

  // Kraj isječka: sljedeća iz liste (mix) ili stani
  const finished = playing && progress >= PREVIEW_SECONDS
  const onFinish = useRef(() => {})
  useEffect(() => {
    onFinish.current = next ?? (() => setPlaying(false))
  })
  useEffect(() => {
    if (finished) onFinish.current()
  }, [finished])

  return <PlayerCtx.Provider value={{ song, playing, silent, progress, sharedBy, play, toggle, skip: { prev, next } }}>{children}</PlayerCtx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePlayer() {
  const ctx = useContext(PlayerCtx)
  if (!ctx) throw new Error('usePlayer mora biti unutar PlayerProvider')
  return ctx
}

export { PREVIEW_SECONDS }
