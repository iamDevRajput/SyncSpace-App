import { Link } from 'react-router-dom'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'

export default function TermsPage() {
    return (
        <div className="min-h-screen bg-surface text-ink flex flex-col">
            <Navbar />
            <main className="flex-1 max-w-3xl mx-auto w-full px-6 py-12 space-y-6">
                <div>
                    <Link to="/" className="text-xs text-ink-2 hover:text-ink underline-offset-4 hover:underline">
                        ← Back to home
                    </Link>
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink mt-3">Terms of Service</h1>
                    <p className="text-xs text-ink-2 mt-1">Last updated: December 2026</p>
                </div>

                <section className="space-y-2 text-sm text-ink-2 leading-relaxed">
                    <h2 className="text-base font-semibold text-ink">1. Acceptable Use</h2>
                    <p>
                        You agree to use SyncSpace responsibly for collaborative note-taking, team discussion, and project planning, without attempting unauthorized access to other users&apos; rooms, workspaces, or private messages.
                    </p>
                </section>

                <section className="space-y-2 text-sm text-ink-2 leading-relaxed">
                    <h2 className="text-base font-semibold text-ink">2. AI-Assisted Content</h2>
                    <p>
                        AI-generated summaries, action items, and decision suggestions are drafts intended for human review. Verify important decisions and deadlines before approving or executing them.
                    </p>
                </section>

                <section className="space-y-2 text-sm text-ink-2 leading-relaxed">
                    <h2 className="text-base font-semibold text-ink">3. Account Responsibility</h2>
                    <p>
                        Keep your login credentials secure. You can revoke other active sessions anytime from Profile &amp; Account Settings.
                    </p>
                </section>
            </main>
            <Footer />
        </div>
    )
}
