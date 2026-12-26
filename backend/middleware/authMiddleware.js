const jwt = require('jsonwebtoken')
const User = require('../models/User')
const { getPlatformSettings } = require('../services/platformSettingsService')

const LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000

const requireAuth = async (req, res, next) => {
    const token = req.headers.authorization?.split(' ')[1]

    if (!token) {
        return res.status(401).json({
            message: 'Access denied, no token'
        })
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET)
        const user = await User.findById(decoded.id)
            .select('name email platformRole accountStatus tokenVersion lastSeenAt')
            .lean()

        if (!user) {
            return res.status(401).json({
                message: 'Invalid token'
            })
        }

        if (user.accountStatus === 'suspended') {
            return res.status(403).json({
                success: false,
                message: 'Your account has been suspended by a platform administrator.',
                code: 'ACCOUNT_SUSPENDED'
            })
        }

        const tokenVersion = decoded.tokenVersion ?? 0
        const currentVersion = user.tokenVersion ?? 0
        if (tokenVersion !== currentVersion) {
            return res.status(401).json({
                success: false,
                message: 'Session has been revoked. Please sign in again.',
                code: 'SESSION_REVOKED'
            })
        }

        // Enforce global maintenance mode for non-admin users (allow /api/auth/me so UI can detect status)
        const settings = await getPlatformSettings()
        if (
            settings?.maintenanceMode?.enabled &&
            user.platformRole !== 'super_admin' &&
            !req.originalUrl?.startsWith('/api/auth/me')
        ) {
            return res.status(503).json({
                success: false,
                message: settings.maintenanceMode.message || 'SyncSpace is undergoing scheduled maintenance.',
                code: 'MAINTENANCE_MODE'
            })
        }

        req.user = {
            id: user._id.toString(),
            name: user.name,
            email: user.email,
            platformRole: user.platformRole || 'user',
            accountStatus: user.accountStatus || 'active'
        }

        const lastSeenMs = user.lastSeenAt ? new Date(user.lastSeenAt).getTime() : 0
        if (Date.now() - lastSeenMs > LAST_SEEN_THROTTLE_MS) {
            User.updateOne({ _id: user._id }, { $set: { lastSeenAt: new Date() } }).catch(() => {})
        }

        return next()
    } catch {
        return res.status(401).json({
            message: 'Invalid token'
        })
    }
}

const requireSuperAdmin = (req, res, next) => {
    if (!req.user || req.user.platformRole !== 'super_admin') {
        return res.status(403).json({
            success: false,
            message: 'Global Super Admin access required.',
            code: 'SUPER_ADMIN_REQUIRED'
        })
    }
    return next()
}

const optionalAuth = async (req, res, next) => {
    const token = req.headers.authorization?.split(' ')[1]

    if (!token) {
        return next()
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET)
        const user = await User.findById(decoded.id)
            .select('name email platformRole accountStatus tokenVersion')
            .lean()
        if (
            user &&
            user.accountStatus !== 'suspended' &&
            (decoded.tokenVersion ?? 0) === (user.tokenVersion ?? 0)
        ) {
            req.user = {
                id: user._id.toString(),
                name: user.name,
                email: user.email,
                platformRole: user.platformRole || 'user',
                accountStatus: user.accountStatus || 'active'
            }
        }
    } catch {
        // Proceed unauthenticated for optional routes
    }
    return next()
}

module.exports = { requireAuth, requireSuperAdmin, optionalAuth }
