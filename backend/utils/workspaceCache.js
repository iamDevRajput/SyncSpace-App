const DEFAULT_TTL_MS = 30 * 1000
const MAX_ENTRIES = 500

class WorkspaceCache {
    constructor(ttlMs = DEFAULT_TTL_MS, maxEntries = MAX_ENTRIES) {
        this.ttlMs = ttlMs
        this.maxEntries = maxEntries
        this.store = new Map()
    }

    _makeKey(workspaceId, namespace) {
        return `${String(workspaceId)}::${String(namespace)}`
    }

    get(workspaceId, namespace) {
        if (!workspaceId || !namespace) return null
        const key = this._makeKey(workspaceId, namespace)
        const entry = this.store.get(key)
        if (!entry) return null
        if (Date.now() > entry.expiresAt) {
            this.store.delete(key)
            return null
        }
        return entry.value
    }

    set(workspaceId, namespace, value, ttlMs = this.ttlMs) {
        if (!workspaceId || !namespace) return
        if (this.store.size >= this.maxEntries) {
            const oldestKey = this.store.keys().next().value
            if (oldestKey) this.store.delete(oldestKey)
        }
        const key = this._makeKey(workspaceId, namespace)
        this.store.set(key, {
            value,
            expiresAt: Date.now() + ttlMs
        })
    }

    invalidateWorkspace(workspaceId, namespaces = null) {
        if (!workspaceId) return
        const prefix = `${String(workspaceId)}::`
        for (const key of this.store.keys()) {
            if (!key.startsWith(prefix)) continue
            if (!Array.isArray(namespaces) || namespaces.some((ns) => key === `${prefix}${ns}`)) {
                this.store.delete(key)
            }
        }
    }

    clear() {
        this.store.clear()
    }
}

module.exports = new WorkspaceCache()
