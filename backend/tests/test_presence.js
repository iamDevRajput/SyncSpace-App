const assert = require('assert')
const { createPresenceTracker } = require('../socket/presenceTracker')

console.log('Running unit tests for unique userId Socket.io presence tracker...')

const tracker = createPresenceTracker()

// 1. Same user, 1 -> 2 -> 3 tabs = 1 online
assert.strictEqual(tracker.addPresence('ROOM1', 'userA', 'sock1').count, 1)
assert.strictEqual(tracker.addPresence('ROOM1', 'userA', 'sock2').count, 1)
assert.strictEqual(tracker.addPresence('ROOM1', 'userA', 'sock3').count, 1)

// 2. Two users, one with 3 tabs = 2 online
assert.strictEqual(tracker.addPresence('ROOM1', 'userB', 'sock4').count, 2)

// 3. Closing one of userA's tabs keeps count at 2
assert.strictEqual(tracker.removePresence('ROOM1', 'userA', 'sock1').count, 2)
assert.strictEqual(tracker.removePresence('ROOM1', 'userA', 'sock2').count, 2)

// 4. Closing userA's last tab drops count to 1 (userB remains)
assert.strictEqual(tracker.removePresence('ROOM1', 'userA', 'sock3').count, 1)

// 5. Room switching & disconnect cleanup across multiple rooms
tracker.addPresence('ROOM2', 'userB', 'sock4')
const affected = tracker.removeSocketFromAllRooms('userB', 'sock4')
assert.strictEqual(affected.length, 2)
assert.strictEqual(tracker.getRoomUserCount('ROOM1'), 0)
assert.strictEqual(tracker.getRoomUserCount('ROOM2'), 0)

console.log('✓ All presence tracker unit tests passed!')
