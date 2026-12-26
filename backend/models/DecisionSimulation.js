const mongoose = require('mongoose')

const citationSchema = new mongoose.Schema({
    noteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Note', default: null },
    roomId: { type: String, default: '' },
    title: { type: String, default: '' },
    excerpt: { type: String, default: '' }
}, { _id: false })

const decisionSimulationSchema = new mongoose.Schema({
    workspace: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        required: true
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    baselineDecision: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Decision',
        default: null
    },
    scenarioPrompt: {
        type: String,
        required: true,
        trim: true,
        maxlength: 1000
    },
    overallRiskLevel: {
        type: String,
        enum: ['low', 'medium', 'high', 'critical', 'uncertain'],
        default: 'medium'
    },
    estimatedComplexity: {
        level: { type: String, default: 'medium' },
        uncertaintyNote: { type: String, default: 'Complexity estimate depends on unverified codebase details.' }
    },
    analysisMode: {
        type: String,
        enum: ['gemini', 'fallback'],
        default: 'fallback'
    },
    summary: { type: String, default: '' },
    verifiedFacts: { type: [String], default: [] },
    inferences: { type: [String], default: [] },
    assumptions: { type: [String], default: [] },
    unknowns: { type: [String], default: [] },
    affectedDecisions: { type: [mongoose.Schema.Types.Mixed], default: [] },
    dependentTasks: { type: [mongoose.Schema.Types.Mixed], default: [] },
    migrationRisks: { type: [mongoose.Schema.Types.Mixed], default: [] },
    performanceImplications: { type: [String], default: [] },
    requiredChanges: { type: [String], default: [] },
    alternativeScenarios: { type: [mongoose.Schema.Types.Mixed], default: [] },
    recommendedNextSteps: { type: [String], default: [] },
    citations: { type: [citationSchema], default: [] },
    isSaved: { type: Boolean, default: true },
    convertedToProposal: {
        convertedAt: { type: Date, default: null },
        convertedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        createdDecisionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Decision', default: null },
        createdTaskIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ActionItem' }]
    }
}, { timestamps: true })

decisionSimulationSchema.index({ workspace: 1, createdAt: -1 })

module.exports = mongoose.model('DecisionSimulation', decisionSimulationSchema)
