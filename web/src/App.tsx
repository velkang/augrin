import { Link } from './components/Link'
import { useRoute } from './hooks/use-route'
import { BoardPage } from './pages/BoardPage'
import { TickerPage } from './pages/TickerPage'

function NotFound() {
  return (
    <>
      <h1>Page not found</h1>
      <p>
        <Link href="/">Back to the board</Link>
      </p>
    </>
  )
}

export function App() {
  const route = useRoute()
  return (
    <div className="shell">
      <nav className="topbar">
        <Link href="/" className="brand">
          Augrin
        </Link>
        <span className="muted topbar-note">Weekend stock prices on Base</span>
      </nav>
      <main>
        {route.page === 'board' && <BoardPage />}
        {route.page === 'ticker' && <TickerPage key={route.ticker} ticker={route.ticker} />}
        {route.page === 'not-found' && <NotFound />}
      </main>
    </div>
  )
}
