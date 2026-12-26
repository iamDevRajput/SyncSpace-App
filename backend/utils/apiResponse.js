class AppError extends Error {
    constructor(message, status = 500, code = 'INTERNAL_ERROR', details = null) {
        super(message)
        this.name = 'AppError'
        this.status = status
        this.code = code
        this.details = details
    }
}

const sendSuccess = (res, data = null, message = 'OK', status = 200) => {
    return res.status(status).json({
        success: true,
        data,
        message
    })
}

const sendError = (res, message = 'Internal server error', status = 500, code = 'INTERNAL_ERROR', details = null) => {
    const payload = {
        success: false,
        message,
        code
    }
    if (details !== null && details !== undefined) {
        payload.details = details
    }
    return res.status(status).json(payload)
}

module.exports = {
    AppError,
    sendSuccess,
    sendError
}
