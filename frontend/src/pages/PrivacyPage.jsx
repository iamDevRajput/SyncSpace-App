import { Link } from 'react-router-dom'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'

export default function PrivacyPage() {
    return (
        <div className="min-h-screen bg-surface text-ink flex flex-col">
            <Navbar />
            <main className="flex-1 max-w-3xl mx-auto w-full px-6 py-12 space-y-6">
                <div>
                    <Link to="/" className="text-xs text-ink-2 hover:text-ink underline-offset-4 hover:underline">
                        ← Back to home
                    </Link>
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink mt-3">Privacy Policy</h1>
                    <p className="text-xs text-ink-2 mt-1">Last updated: December 2026</p>
                </div>

                <section className="space-y-2 text-sm text-ink-2 leading-relaxed">
                    <h2 className="text-base font-semibold text-ink">1. Data We Store</h2>
                    <p>
                        SyncSpace stores account details you provide (name, email, optional profile metadata), collaborative notes, workspace memberships, and discussion messages required to deliver the service.
                    </p>
                </section>

                <section className="space-y-2 text-sm text-ink-2 leading-relaxed">
                    <h2 className="text-base font-semibold text-ink">2. Private Messaging &amp; AI Boundaries</h2>
                    <p>
                        One-to-one private direct messages are strictly separated from Room Group Discussions. Private DMs are never indexed into Room RAG retrieval or sent to the Group AI Conclusion Engine.
                    </p>
                </section>

                <section className="space-y-2 text-sm text-ink-2 leading-relaxed">
                    <h2 className="text-base font-semibold text-ink">3. User Discovery</h2>
                    <p>
                        Public user discovery operates on display name and @username handles only. Your private email address is never exposed in search results or Room participant lists.
                    </p>
                </section>
            </main>
            <Footer />
        </div>
    )
}
