const { loadAuthorizedWorkspace } = require('../utils/workspaceAccess')
const { sendSuccess, sendError } = require('../utils/apiResponse')
const meetingService = require('../services/meetingService')

const uploadOrCreateMeeting = async (req, res) => {
    try {
        const access = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (access.error) {
            return sendError(res, access.error, access.status, 'WORKSPACE_ACCESS_DENIED')
        }

        const result = await meetingService.processMeeting({
            workspaceId: req.params.workspaceId,
            userId: req.user.id,
            title: req.body?.title,
            file: req.file || null,
            pastedText: req.body?.transcript || req.body?.content || '',
            io: req.app.get('io')
        })

        return sendSuccess(
            res,
            result,
            result.deduplicated ? 'Identical meeting transcript already processed' : 'Meeting processed and ready for review',
            result.deduplicated ? 200 : 201
        )
    } catch (err) {
        console.error('Process meeting error:', err.message)
        return sendError(res, err.message || 'Failed to process meeting', 400, 'MEETING_PROCESS_FAILED')
    }
}

const getMeetings = async (req, res) => {
    try {
        const access = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (access.error) {
            return sendError(res, access.error, access.status, 'WORKSPACE_ACCESS_DENIED')
        }

        const meetings = await meetingService.listMeetings(req.params.workspaceId)
        return sendSuccess(res, meetings, 'Meetings retrieved')
    } catch (err) {
        console.error('List meetings error:', err.message)
        return sendError(res, 'Failed to fetch meetings', 500, 'MEETING_LIST_FAILED')
    }
}

const reviewMeeting = async (req, res) => {
    try {
        const access = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (access.error) {
            return sendError(res, access.error, access.status, 'WORKSPACE_ACCESS_DENIED')
        }

        const result = await meetingService.reviewMeetingItems({
            workspaceId: req.params.workspaceId,
            meetingId: req.params.meetingId,
            userId: req.user.id,
            actionItems: Array.isArray(req.body?.actionItems) ? req.body.actionItems : [],
            decisions: Array.isArray(req.body?.decisions) ? req.body.decisions : [],
            insights: Array.isArray(req.body?.insights) ? req.body.insights : [],
            io: req.app.get('io')
        })

        if (!result) {
            return sendError(res, 'Meeting not found', 404, 'MEETING_NOT_FOUND')
        }

        return sendSuccess(res, result, 'Meeting review saved')
    } catch (err) {
        console.error('Review meeting error:', err.message)
        return sendError(res, 'Failed to review meeting items', 500, 'MEETING_REVIEW_FAILED')
    }
}

module.exports = {
    uploadOrCreateMeeting,
    getMeetings,
    reviewMeeting
}
