import { Link } from 'react-router-dom'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'

export default function NotFoundPage() {
    return (
        <div className="min-h-screen bg-surface text-ink flex flex-col">
            <Navbar />
            <main className="flex-1 flex flex-col items-center justify-center px-6 py-20 text-center">
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-surface-2 border border-edge text-accent font-mono text-xs mb-4">
                    404
                </span>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink mb-2">
                    Page not found
                </h1>
                <p className="text-ink-2 text-sm max-w-md mb-6 leading-relaxed">
                    The page or session link you opened does not exist or may have been moved.
                </p>
                <Link
                    to="/"
                    className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-full bg-accent text-accent-fg text-xs font-semibold hover:bg-accent-hover transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                    Back to SyncSpace
                </Link>
            </main>
            <Footer />
        </div>
    )
}
