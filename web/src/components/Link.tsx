import type { MouseEvent, ReactNode } from 'react'
import { navigate } from '../hooks/use-route'

interface LinkProps {
  readonly href: string
  readonly className?: string
  readonly children: ReactNode
  readonly ariaLabel?: string
}

/** In-app link: client-side navigation, but a real <a> so new-tab and copy-link still work. */
export function Link({ href, className, children, ariaLabel }: LinkProps) {
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
    event.preventDefault()
    navigate(href)
  }
  return (
    <a href={href} className={className} onClick={onClick} aria-label={ariaLabel}>
      {children}
    </a>
  )
}
