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

/** 1 pjesma, 2 pjesme, 5 pjesama, 21 pjesma, 12 pjesama */
export function songCount(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 14
  const word = !teen && n % 10 === 1 ? 'pjesma' : !teen && n % 10 >= 2 && n % 10 <= 4 ? 'pjesme' : 'pjesama'
  return `${n} ${word}`
}

/** "haris, ena i još 2" */
export function namesAndMore(names: string[], total: number): string {
  const more = total - names.length
  return names.join(', ') + (more > 0 ? ` i još ${more}` : '')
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
