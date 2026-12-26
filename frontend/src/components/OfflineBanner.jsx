import { useState, useEffect } from 'react'

export default function OfflineBanner() {
    const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))

    useEffect(() => {
        const goOnline = () => setOnline(true)
        const goOffline = () => setOnline(false)
        window.addEventListener('online', goOnline)
        window.addEventListener('offline', goOffline)
        return () => {
            window.removeEventListener('online', goOnline)
            window.removeEventListener('offline', goOffline)
        }
    }, [])

    if (online) return null

    return (
        <div
            role="status"
            aria-live="polite"
            className="bg-amber-600 text-white text-xs font-medium px-4 py-2 text-center sticky top-0 z-50"
        >
            You are offline — real-time collaboration, AI tools, and server saves require an internet connection.
        </div>
    )
}
