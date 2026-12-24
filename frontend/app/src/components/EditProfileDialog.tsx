import { useState } from 'react'
import type { FormEvent } from 'react'
import type { Profile } from '../types'
import { updateProfile } from '../api/api'
import { Dialog } from './Dialog'

const field = 'w-full rounded-2xl border border-line bg-cream px-4 py-2.5 text-sm outline-none focus:border-ink'

/** Ime za prikaz i bio (Postgres). Username se ne mijenja. */
export function EditProfileDialog({ profile, onSaved, onClose }: { profile: Profile; onSaved: (p: Profile) => void; onClose: () => void }) {
  const [displayName, setDisplayName] = useState(profile.displayName ?? '')
  const [bio, setBio] = useState(profile.bio ?? '')
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (sending) return
    setSending(true)
    setFailed(false)
    try {
      onSaved(await updateProfile(displayName, bio))
      onClose()
    } catch {
      setFailed(true)
      setSending(false)
    }
  }

  return (
    <Dialog title="Uredi profil" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Ime</span>
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={100} placeholder={profile.user.username} className={field} />
        </label>
        <label className="block">
          <span className="mb-1.5 flex justify-between text-sm font-semibold">
            Bio
            <span className="font-normal text-muted tabular-nums">{bio.length}/300</span>
          </span>
          <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={300} rows={4} placeholder="Šta slušaš?" className={`${field} resize-none`} />
        </label>
        <p className="text-[13px] text-muted">Korisničko ime @{profile.user.username} se ne može mijenjati.</p>
        {failed && <p role="alert" className="text-sm text-coral">Izmjene nisu sačuvane. Pokušaj ponovo.</p>}
        <button type="submit" disabled={sending} className="w-full cursor-pointer rounded-full bg-ink py-3 font-semibold text-white disabled:opacity-50">
          {sending ? 'Čuvam…' : 'Sačuvaj'}
        </button>
      </form>
    </Dialog>
  )
}
