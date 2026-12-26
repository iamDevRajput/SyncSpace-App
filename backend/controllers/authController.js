const User = require('../models/User')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const { getPlatformSettings, recordAdminAudit } = require('../services/platformSettingsService')

const register = async (req, res) => {
    try {
        const settings = await getPlatformSettings()
        if (settings?.maintenanceMode?.enabled) {
            return res.status(503).json({
                message: settings.maintenanceMode.message || 'SyncSpace is undergoing scheduled maintenance.'
            })
        }
        if (settings?.featureFlags?.registrationsEnabled === false) {
            return res.status(403).json({
                message: 'New user registrations are currently disabled by the platform administrator.'
            })
        }

        const name = typeof req.body.name === 'string' ? req.body.name.trim() : ''
        const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
        const password = typeof req.body.password === 'string' ? req.body.password : ''

        if (!name || !email || !password) {
            return res.status(400).json({ message: 'Name, email and password are required' })
        }

        const existingUser = await User.findOne({ email })
        if (existingUser) {
            return res.status(400).json({ message: 'Email already exists' })
        }

        const hashedPassword = await bcrypt.hash(password, 10)
        // Always enforce lowest-privilege global role regardless of request payload
        const user = await User.create({
            name,
            email,
            password: hashedPassword,
            platformRole: 'user',
            accountStatus: 'active',
            tokenVersion: 0,
            lastLoginAt: new Date(),
            lastSeenAt: new Date()
        })

        const token = jwt.sign(
            { id: user._id, tokenVersion: 0 },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        )

        return res.status(201).json({
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                platformRole: user.platformRole,
                accountStatus: user.accountStatus
            }
        })
    } catch (error) {
        console.error('Email Register error', error)
        return res.status(500).json({ message: 'Unable to Register' })
    }
}

const login = async (req, res) => {
    try {
        const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
        const password = typeof req.body.password === 'string' ? req.body.password : ''

        if (!email || !password) {
            return res.status(400).json({ message: 'Email and password are required' })
        }

        const user = await User.findOne({ email })
        if (!user || !user.password) {
            return res.status(400).json({ message: 'Invalid Credentials' })
        }

        const isMatch = await bcrypt.compare(password, user.password)
        if (!isMatch) {
            return res.status(400).json({ message: 'Invalid Credentials' })
        }

        if (user.accountStatus === 'suspended') {
            return res.status(403).json({
                message: 'Your account has been suspended by a platform administrator.',
                code: 'ACCOUNT_SUSPENDED'
            })
        }

        const settings = await getPlatformSettings()
        if (settings?.maintenanceMode?.enabled && user.platformRole !== 'super_admin') {
            return res.status(503).json({
                message: settings.maintenanceMode.message || 'SyncSpace is undergoing scheduled maintenance.',
                code: 'MAINTENANCE_MODE'
            })
        }

        user.lastLoginAt = new Date()
        user.lastSeenAt = new Date()
        await user.save()

        const token = jwt.sign(
            { id: user._id, tokenVersion: user.tokenVersion || 0 },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        )

        if (user.platformRole === 'super_admin') {
            recordAdminAudit({
                actorId: user._id,
                actorEmail: user.email,
                action: 'admin_login',
                targetType: 'User',
                targetId: String(user._id),
                ipAddress: req.ip || ''
            }).catch(() => {})
        }

        return res.status(200).json({
            token,
            user: {
                id: user._id,
                email: user.email,
                name: user.name,
                platformRole: user.platformRole || 'user',
                accountStatus: user.accountStatus || 'active'
            }
        })
    } catch (error) {
        console.error('Email Login Error', error)
        return res.status(500).json({ message: 'Unable to Login' })
    }
}

const me = async (req, res) => {
    try {
        const user = await User.findById(req.user?.id)
            .select('name displayName email bio designation avatarUrl location platformRole accountStatus lastLoginAt createdAt')
        if (!user) {
            return res.status(404).json({ message: 'User not found' })
        }
        return res.status(200).json({
            user: {
                id: user._id,
                name: user.name,
                displayName: user.displayName || '',
                email: user.email,
                bio: user.bio || '',
                designation: user.designation || '',
                avatarUrl: user.avatarUrl || '',
                location: user.location || '',
                platformRole: user.platformRole || 'user',
                accountStatus: user.accountStatus || 'active',
                lastLoginAt: user.lastLoginAt,
                createdAt: user.createdAt
            }
        })
    } catch (error) {
        console.error('Fetch current user error', error)
        return res.status(500).json({ message: 'Unable to fetch user profile' })
    }
}

module.exports = { register, login, me }
