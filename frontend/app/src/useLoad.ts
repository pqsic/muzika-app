import { useEffect, useState } from 'react'

/**
 * Učitaj podatke kad se promijeni `key`.
 * Odgovor koji stigne za stari ključ se ignoriše (npr. brzo kucanje u pretrazi).
 * `last` su zadnji učitani podaci, i dok se novi učitavaju: lista ne trepne pri osvježavanju.
 */
export function useLoad<T>(key: string, load: () => Promise<T>) {
  const [state, setState] = useState<{ key: string; data?: T; last?: T; failed?: boolean }>({ key: '' })

  useEffect(() => {
    let current = true
    load().then(
      (data) => current && setState({ key, data, last: data }),
      () => current && setState((s) => ({ key, last: s.last, failed: true })),
    )
    return () => {
      current = false
    }
    // `load` je nova funkcija pri svakom renderu; `key` govori kad treba ponovo učitati
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const fresh = state.key === key
  return { data: fresh ? state.data : undefined, last: state.last, failed: fresh && !!state.failed }
}
