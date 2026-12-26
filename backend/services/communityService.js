const Community = require('../models/Community')
const CommunityMember = require('../models/CommunityMember')
const Conversation = require('../models/Conversation')

const listCommunities = async ({ search = '', category = 'all', userId }) => {
    const query = { isArchived: { $ne: true } }
    if (category && category !== 'all') query.category = category
    if (search && search.trim()) {
        const regex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
        query.$or = [{ name: regex }, { description: regex }]
    }

    const [communities, myMemberships] = await Promise.all([
        Community.find(query).sort({ memberCount: -1, createdAt: -1 }).limit(50).lean(),
        CommunityMember.find({ user: userId }).lean()
    ])
    const myMap = new Map(myMemberships.map((m) => [String(m.community), m]))

    return communities.map((c) => ({
        ...c,
        membershipStatus: myMap.get(String(c._id))?.status || null,
        myRole: myMap.get(String(c._id))?.role || null
    }))
}

const createCommunity = async ({ name, description = '', category = 'general', visibility = 'public', userId }) => {
    const cleanName = String(name || '').trim()
    if (!cleanName) {
        const err = new Error('Community name is required')
        err.status = 400
        throw err
    }

    const baseSlug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'community'
    const slug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`

    const community = await Community.create({
        name: cleanName.slice(0, 80),
        slug,
        description: String(description || '').slice(0, 600),
        category,
        visibility: ['public', 'private'].includes(visibility) ? visibility : 'public',
        owner: userId,
        memberCount: 1
    })

    await CommunityMember.create({
        community: community._id,
        user: userId,
        role: 'owner',
        status: 'active'
    })

    const channels = await Conversation.insertMany([
        { type: 'community_channel', community: community._id, title: 'General', channelSlug: 'general', description: 'General discussions', createdBy: userId },
        { type: 'community_channel', community: community._id, title: 'Announcements', channelSlug: 'announcements', description: 'Moderator announcements', isAnnouncementOnly: true, createdBy: userId }
    ])

    return { community, channels }
}

const getCommunityDetails = async (communityId, userId) => {
    const community = await Community.findById(communityId).lean()
    if (!community) return null

    const myMember = await CommunityMember.findOne({ community: communityId, user: userId }).lean()
    if (myMember?.status === 'banned') {
        const err = new Error('You are banned from this community')
        err.status = 403
        throw err
    }

    const canViewChannels = community.visibility === 'public' || myMember?.status === 'active'
    const channels = canViewChannels
        ? await Conversation.find({ community: communityId, type: 'community_channel' }).sort({ createdAt: 1 }).lean()
        : []

    const members = canViewChannels
        ? await CommunityMember.find({ community: communityId, status: { $in: ['active', 'muted'] } })
            .populate('user', 'name displayName username avatarUrl')
            .limit(50)
            .lean()
        : []

    const pendingRequests = ['owner', 'moderator'].includes(myMember?.role)
        ? await CommunityMember.find({ community: communityId, status: 'pending' })
            .populate('user', 'name displayName username avatarUrl')
            .lean()
        : []

    return { community, myMember, channels, members, pendingRequests }
}

const joinCommunity = async (communityId, userId) => {
    const community = await Community.findById(communityId)
    if (!community) return null

    const existing = await CommunityMember.findOne({ community: communityId, user: userId })
    if (existing) {
        if (existing.status === 'banned') {
            const err = new Error('You are banned from this community')
            err.status = 403
            throw err
        }
        return { membership: existing, joined: existing.status === 'active' }
    }

    const status = community.visibility === 'private' ? 'pending' : 'active'
    const membership = await CommunityMember.create({
        community: communityId,
        user: userId,
        role: 'member',
        status
    })

    if (status === 'active') {
        community.memberCount += 1
        await community.save()
    }
    return { membership, joined: status === 'active' }
}

const leaveCommunity = async (communityId, userId) => {
    const member = await CommunityMember.findOne({ community: communityId, user: userId })
    if (!member) return { left: false }
    if (member.role === 'owner') {
        const err = new Error('Community owner cannot leave without transferring ownership')
        err.status = 400
        throw err
    }
    await CommunityMember.deleteOne({ _id: member._id })
    if (member.status === 'active') {
        await Community.updateOne({ _id: communityId, memberCount: { $gt: 0 } }, { $inc: { memberCount: -1 } })
    }
    return { left: true }
}

const moderateMember = async ({ communityId, actorId, targetUserId, action }) => {
    const actor = await CommunityMember.findOne({ community: communityId, user: actorId }).lean()
    if (!actor || !['owner', 'moderator'].includes(actor.role)) {
        const err = new Error('Moderator permission required')
        err.status = 403
        throw err
    }

    const target = await CommunityMember.findOne({ community: communityId, user: targetUserId })
    if (!target) return null
    if (target.role === 'owner') {
        const err = new Error('Cannot moderate the community owner')
        err.status = 400
        throw err
    }

    if (action === 'approve' && target.status === 'pending') {
        target.status = 'active'
        await target.save()
        await Community.updateOne({ _id: communityId }, { $inc: { memberCount: 1 } })
    } else if (action === 'mute') {
        target.status = 'muted'
        await target.save()
    } else if (action === 'unmute') {
        target.status = 'active'
        await target.save()
    } else if (action === 'ban') {
        const wasActive = target.status === 'active'
        target.status = 'banned'
        await target.save()
        if (wasActive) {
            await Community.updateOne({ _id: communityId, memberCount: { $gt: 0 } }, { $inc: { memberCount: -1 } })
        }
    } else if (action === 'promote' && actor.role === 'owner') {
        target.role = 'moderator'
        await target.save()
    }

    return target
}

module.exports = {
    listCommunities,
    createCommunity,
    getCommunityDetails,
    joinCommunity,
    leaveCommunity,
    moderateMember
}
