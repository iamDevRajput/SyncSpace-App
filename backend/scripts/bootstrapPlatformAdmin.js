const mongoose = require('mongoose')
require('dotenv').config()
const User = require('../models/User')
const AdminAuditLog = require('../models/AdminAuditLog')

const run = async () => {
    const rawEmail = process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL || ''
    const email = rawEmail.trim().toLowerCase()

    if (!email) {
        console.error('ERROR: BOOTSTRAP_SUPER_ADMIN_EMAIL environment variable is required.')
        process.exit(1)
    }
    if (!process.env.MONGO_URI) {
        console.error('ERROR: MONGO_URI environment variable is required.')
        process.exit(1)
    }

    await mongoose.connect(process.env.MONGO_URI)
    try {
        const user = await User.findOne({ email })
        if (!user) {
            console.error(`ERROR: No registered SyncSpace account found for "${email}". Register the account first.`)
            process.exitCode = 1
            return
        }

        if (user.platformRole === 'super_admin' && user.accountStatus === 'active') {
            console.log(`Account "${email}" is already an active super_admin. No change needed.`)
            return
        }

        user.platformRole = 'super_admin'
        user.accountStatus = 'active'
        await user.save()

        await AdminAuditLog.create({
            actor: user._id,
            actorEmail: user.email,
            action: 'bootstrap_super_admin',
            targetType: 'User',
            targetId: String(user._id),
            metadata: { source: 'cli_bootstrap_script' }
        })

        console.log(`SUCCESS: Promoted "${user.email}" to platformRole=super_admin.`)
    } finally {
        await mongoose.disconnect()
    }
}

run().catch((err) => {
    console.error('Bootstrap failed:', err.message)
    process.exit(1)
})
