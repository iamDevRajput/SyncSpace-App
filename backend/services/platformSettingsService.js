const PlatformSetting = require('../models/PlatformSetting')
const AdminAuditLog = require('../models/AdminAuditLog')

const CACHE_TTL_MS = 10 * 1000
let cachedSettings = null
let cachedAt = 0

const getPlatformSettings = async ({ forceRefresh = false } = {}) => {
    if (!forceRefresh && cachedSettings && Date.now() - cachedAt < CACHE_TTL_MS) {
        return cachedSettings
    }
    let settings = await PlatformSetting.findOne({ key: 'global' }).lean()
    if (!settings) {
        const created = await PlatformSetting.create({ key: 'global' })
        settings = created.toObject()
    }
    cachedSettings = settings
    cachedAt = Date.now()
    return settings
}

const invalidateSettingsCache = () => {
    cachedSettings = null
    cachedAt = 0
}

const requireFeatureFlag = (flagName) => async (req, res, next) => {
    try {
        const settings = await getPlatformSettings()
        if (settings?.maintenanceMode?.enabled && req.user?.platformRole !== 'super_admin') {
            return res.status(503).json({
                success: false,
                message: settings.maintenanceMode.message || 'SyncSpace is undergoing scheduled maintenance.',
                code: 'MAINTENANCE_MODE'
            })
        }
        if (settings?.featureFlags && settings.featureFlags[flagName] === false && req.user?.platformRole !== 'super_admin') {
            return res.status(403).json({
                success: false,
                message: `Feature "${flagName}" is currently disabled by platform administrator.`,
                code: 'FEATURE_DISABLED'
            })
        }
        return next()
    } catch {
        return next()
    }
}

const recordAdminAudit = async ({
    actorId,
    actorEmail = '',
    action,
    targetType = 'System',
    targetId = '',
    ipAddress = '',
    metadata = {}
}) => {
    if (!actorId || !action) return null
    try {
        return await AdminAuditLog.create({
            actor: actorId,
            actorEmail,
            action,
            targetType,
            targetId: String(targetId || ''),
            ipAddress: String(ipAddress || '').slice(0, 64),
            metadata
        })
    } catch {
        return null
    }
}

module.exports = {
    getPlatformSettings,
    invalidateSettingsCache,
    requireFeatureFlag,
    recordAdminAudit
}
