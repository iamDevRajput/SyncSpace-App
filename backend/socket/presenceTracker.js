/**
 * Tracks unique authenticated users per collaborative room:
 * Map<roomId, Map<userId, Set<socketId>>>
 */
const createPresenceTracker = () => {
    const rooms = new Map()

    const addPresence = (roomId, userId, socketId) => {
        if (!roomId || !userId || !socketId) return { count: 0 }
        const rKey = String(roomId)
        const uKey = String(userId)
        const sKey = String(socketId)

        let userMap = rooms.get(rKey)
        if (!userMap) {
            userMap = new Map()
            rooms.set(rKey, userMap)
        }

        let socketSet = userMap.get(uKey)
        if (!socketSet) {
            socketSet = new Set()
            userMap.set(uKey, socketSet)
        }

        socketSet.add(sKey)
        return { count: userMap.size }
    }

    const removePresence = (roomId, userId, socketId) => {
        if (!roomId || !userId || !socketId) return { count: 0, changed: false }
        const rKey = String(roomId)
        const uKey = String(userId)
        const sKey = String(socketId)

        const userMap = rooms.get(rKey)
        if (!userMap) return { count: 0, changed: false }

        const socketSet = userMap.get(uKey)
        if (!socketSet || !socketSet.has(sKey)) {
            return { count: userMap.size, changed: false }
        }

        socketSet.delete(sKey)
        if (socketSet.size === 0) {
            userMap.delete(uKey)
        }
        if (userMap.size === 0) {
            rooms.delete(rKey)
        }

        return { count: userMap.size, changed: true }
    }

    const removeSocketFromAllRooms = (userId, socketId) => {
        const affected = []
        for (const roomId of Array.from(rooms.keys())) {
            const res = removePresence(roomId, userId, socketId)
            if (res.changed) {
                affected.push({ roomId, count: res.count })
            }
        }
        return affected
    }

    const getRoomUserCount = (roomId) => {
        const userMap = rooms.get(String(roomId))
        return userMap ? userMap.size : 0
    }

    const getRoomUserIds = (roomId) => {
        const userMap = rooms.get(String(roomId))
        return userMap ? Array.from(userMap.keys()) : []
    }

    const clear = () => rooms.clear()

    return {
        addPresence,
        removePresence,
        removeSocketFromAllRooms,
        getRoomUserCount,
        getRoomUserIds,
        clear
    }
}

module.exports = { createPresenceTracker }
