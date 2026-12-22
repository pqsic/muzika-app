import { useState } from 'react'
import type { FormEvent } from 'react'
import { IconPlus } from '@tabler/icons-react'
import type { PlaylistSummary } from '../types'
import { ApiError, createPlaylist } from '../api/api'

export function NewPlaylistForm({ onCreated }: { onCreated: (p: PlaylistSummary) => void }) {
  const [name, setName] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim() || sending) return
    setSending(true)
    setError(null)
    try {
      onCreated(await createPlaylist(name.trim()))
      setName('')
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? e.message : 'Lista nije napravljena. Pokušaj ponovo.')
    }
    setSending(false)
  }

  return (
    <form onSubmit={submit}>
      <div className="flex items-center gap-2 rounded-full border border-line bg-cream py-1 pr-1 pl-4 text-ink">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nova plej-lista…"
          aria-label="Ime nove plej-liste"
          maxLength={60}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
        <button type="submit" disabled={!name.trim() || sending} aria-label="Napravi plej-listu" className="grid size-8 cursor-pointer place-items-center rounded-full bg-ink text-white disabled:cursor-default disabled:opacity-40">
          <IconPlus size={16} />
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-coral">{error}</p>}
    </form>
  )
}
