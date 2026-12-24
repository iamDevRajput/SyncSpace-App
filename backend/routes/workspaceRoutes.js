const express = require('express')
const { requireAuth } = require('../middleware/authMiddleware')
const {
    getDomains,
    createWorkspace,
    listWorkspaces,
    getWorkspace,
    updateWorkspace,
    joinWorkspace,
    getWorkspaceDashboard,
    getWorkspaceNotes
} = require('../controllers/workspaceController')

const router = express.Router()

router.use(requireAuth)

router.get('/domains', getDomains)
router.get('/', listWorkspaces)
router.post('/', createWorkspace)
router.post('/join', joinWorkspace)
router.get('/:workspaceId', getWorkspace)
router.put('/:workspaceId', updateWorkspace)
router.get('/:workspaceId/dashboard', getWorkspaceDashboard)
router.get('/:workspaceId/notes', getWorkspaceNotes)

module.exports = router
