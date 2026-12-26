const AIJob = require('../models/AIJob')

/**
 * Executes an async workspace intelligence job tracked in AIJob with bounded retries.
 */
const runTrackedJob = async ({
    workspaceId,
    userId = null,
    noteId = null,
    jobType,
    inputHash = '',
    maxAttempts = 2,
    handler
}) => {
    const job = await AIJob.create({
        workspace: workspaceId,
        sourceNote: noteId,
        jobType: jobType === 'full_extraction' ? 'extract_all' : jobType,
        status: 'running',
        contentHash: inputHash,
        startedAt: new Date()
    })

    let lastError = null
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
            const result = await handler(job)
            job.status = 'completed'
            job.resultSummary = {
                ok: true,
                attempt,
                completedAt: new Date().toISOString()
            }
            job.completedAt = new Date()
            await job.save()
            return { job, result }
        } catch (err) {
            lastError = err
            if (attempt < maxAttempts) {
                await new Promise((resolve) => setTimeout(resolve, 250 * attempt))
            }
        }
    }

    job.status = 'failed'
    job.errorMessage = lastError?.message || 'Job execution failed'
    job.completedAt = new Date()
    await job.save()
    throw lastError
}

module.exports = {
    runTrackedJob
}
