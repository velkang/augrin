import { basescanTx } from '../lib/calls'

/** " · label" linking to Basescan; nothing when the hash is missing or malformed. */
export function TxLink({ hash, label }: { readonly hash: string | null; readonly label: string }) {
  const href = basescanTx(hash)
  if (!href) return null
  return (
    <>
      {' · '}
      <a href={href} target="_blank" rel="noreferrer">
        {label}
      </a>
    </>
  )
}
