import { Link } from 'react-router-dom'

function Footer() {
  return (
    <footer className="border-t border-edge px-6 py-5">
      <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
        <p className="text-ink-2 text-xs">
          © 2026 SyncSpace · Made by Dev Rajput
        </p>
        <nav aria-label="Footer" className="flex items-center gap-2 text-xs text-ink-2">
          <Link
            to="/privacy"
            className="inline-flex items-center min-h-[44px] px-2 hover:text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink rounded"
          >
            Privacy
          </Link>
          <Link
            to="/terms"
            className="inline-flex items-center min-h-[44px] px-2 hover:text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink rounded"
          >
            Terms
          </Link>
        </nav>
      </div>
    </footer>
  )
}

export default Footer
