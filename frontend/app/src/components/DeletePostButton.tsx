import { useState } from 'react'
import { IconTrash } from '@tabler/icons-react'
import { deletePost } from '../api/api'

/** Kanta na mojoj objavi: prvi klik pita, drugi briše */
export function DeletePostButton({ postId, onDeleted }: { postId: string; onDeleted: () => void }) {
  const [step, setStep] = useState<'idle' | 'asking' | 'deleting' | 'failed'>('idle')

  const remove = async () => {
    setStep('deleting')
    try {
      await deletePost(postId)
      onDeleted()
    } catch {
      setStep('failed')
    }
  }

  if (step === 'idle') {
    return (
      <button type="button" onClick={() => setStep('asking')} aria-label="Obriši objavu" title="Obriši objavu" className="cursor-pointer text-muted hover:text-coral">
        <IconTrash size={18} />
      </button>
    )
  }
  return (
    <span className="flex items-center gap-2.5 text-[13px]">
      <span className="text-muted">{step === 'failed' ? 'Nije uspjelo.' : 'Obrisati?'}</span>
      <button type="button" onClick={remove} disabled={step === 'deleting'} className="cursor-pointer font-semibold text-coral disabled:opacity-50">
        {step === 'failed' ? 'Ponovo' : 'Obriši'}
      </button>
      <button type="button" onClick={() => setStep('idle')} disabled={step === 'deleting'} className="cursor-pointer font-semibold disabled:opacity-50">
        Odustani
      </button>
    </span>
  )
}
