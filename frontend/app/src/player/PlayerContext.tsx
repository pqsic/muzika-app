import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Song } from '../types'
import { recordPlay } from '../api/api'

const PREVIEW_SECONDS = 30

interface PlayerState {
  song: Song | null
  playing: boolean
  progress: number // sekunde
  sharedBy?: string
  play: (song: Song, sharedBy?: string) => void
  toggle: () => void
}

const PlayerCtx = createContext<PlayerState | null>(null)

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [song, setSong] = useState<Song | null>(null)
  const [sharedBy, setSharedBy] = useState<string>()
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0)
  const audio = useRef<HTMLAudioElement | null>(null)

  const play = useCallback((s: Song, by?: string) => {
    setSong(s)
    setSharedBy(by)
    setProgress(0)
    setPlaying(true)
    void recordPlay(s.id) // backend: istorija slušanja, brojači, "ko trenutno sluša"
    audio.current?.pause()
    audio.current = s.previewUrl ? new Audio(s.previewUrl) : null
    void audio.current?.play()
  }, [])

  const toggle = useCallback(() => {
    setPlaying((p) => {
      if (audio.current) {
        if (p) audio.current.pause()
        else void audio.current.play()
      }
      return !p
    })
  }, [])

  // Napredak: pravi audio ako postoji preview, inače simulacija 30 s
  useEffect(() => {
    if (!playing) return
    const t = setInterval(() => {
      setProgress((x) => {
        const next = audio.current ? audio.current.currentTime : x + 0.25
        if (next >= PREVIEW_SECONDS) {
          setPlaying(false)
          return PREVIEW_SECONDS
        }
        return next
      })
    }, 250)
    return () => clearInterval(t)
  }, [playing])

  return <PlayerCtx.Provider value={{ song, playing, progress, sharedBy, play, toggle }}>{children}</PlayerCtx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePlayer() {
  const ctx = useContext(PlayerCtx)
  if (!ctx) throw new Error('usePlayer mora biti unutar PlayerProvider')
  return ctx
}

export { PREVIEW_SECONDS }
