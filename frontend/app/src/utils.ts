/** "prije 12 min", "prije 3 h", "juče", "prije 4 dana" */
export function timeAgo(iso: string): string {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000
  if (Number.isNaN(diff)) return iso
  if (diff < 60) return 'upravo'
  const m = Math.floor(diff / 60)
  if (m < 60) return `prije ${m} min`
  const h = Math.floor(m / 60)
  if (h < 24) return `prije ${h} h`
  const d = Math.floor(h / 24)
  if (d === 1) return 'juče'
  if (d < 7) return `prije ${d} dana`
  return new Date(iso).toLocaleDateString('bs-BA')
}

const PALETTE = ['#ff5a36', '#0f766e', '#d9468f', '#e08a00', '#5b5bd6', '#3a7d44', '#9a3412', '#1d4ed8']

/** Boja avatara iz id-a korisnika: ista osoba uvijek ima istu boju, a ništa se ne čuva u bazi. */
export function avatarColor(id: string): string {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0
  return PALETTE[Math.abs(h) % PALETTE.length]
}

/** Boja omota dok se slika ne učita, i za disk u plejeru. */
export const songColor = avatarColor

export const cx =(...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(' ')
