import { useEffect, useState } from 'react'
import { parseRoute, type Route } from '../lib/route'

const ROUTE_EVENT = 'augrin:navigate'

export function navigate(href: string): void {
  window.history.pushState(null, '', href)
  window.dispatchEvent(new Event(ROUTE_EVENT))
  window.scrollTo(0, 0)
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.pathname))
  useEffect(() => {
    const update = () => setRoute(parseRoute(window.location.pathname))
    window.addEventListener('popstate', update)
    window.addEventListener(ROUTE_EVENT, update)
    return () => {
      window.removeEventListener('popstate', update)
      window.removeEventListener(ROUTE_EVENT, update)
    }
  }, [])
  return route
}
