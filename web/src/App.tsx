import { Link } from './components/Link'
import { useRoute } from './hooks/use-route'
import type { Route } from './lib/route'
import { BoardPage } from './pages/BoardPage'
import { TerminalPage } from './pages/TerminalPage'
import { CardPage } from './pages/CardPage'
import { TickerPage } from './pages/TickerPage'
import { CallsPage } from './pages/CallsPage'
import { AccuracyPage } from './pages/AccuracyPage'

function NotFound() {
  return (
    <section className="page-hero">
      <h1>Page not found</h1>
      <p>
        <Link href="/">Back to the brief</Link>
      </p>
    </section>
  )
}

const NAV: readonly { readonly href: string; readonly label: string; readonly page: Route['page'] }[] = [
  { href: '/', label: 'Brief', page: 'board' },
  { href: '/terminal', label: 'Terminal', page: 'terminal' },
  { href: '/calls', label: 'Calls', page: 'calls' },
  { href: '/accuracy', label: 'Track record', page: 'accuracy' },
]

export function App() {
  const route = useRoute()
  // Share cards render alone (no masthead) at 1200×630 for Browser Run.
  if (route.page === 'card') return <CardPage id={route.id} />
  return (
    <div className={`shell${route.page === 'terminal' ? ' shell-wide' : ''}`}>
      <header className="masthead">
        <Link href="/" className="wordmark">
          Augrin
        </Link>
        <nav aria-label="Main">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} current={route.page === item.page}>
              {item.label}
            </Link>
          ))}
        </nav>
      </header>
      <main>
        {route.page === 'board' && <BoardPage />}
        {route.page === 'terminal' && <TerminalPage />}
        {route.page === 'ticker' && <TickerPage key={route.ticker} ticker={route.ticker} />}
        {route.page === 'calls' && <CallsPage />}
        {route.page === 'accuracy' && <AccuracyPage />}
        {route.page === 'not-found' && <NotFound />}
      </main>
    </div>
  )
}
