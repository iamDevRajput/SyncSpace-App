const DOMAIN_PROFILES = {
    software_dev: {
        id: 'software_dev',
        label: 'Software Development',
        shortLabel: 'Software Dev',
        description: 'Engineering discussions, architecture decisions, bugs, API changes, blockers & releases.',
        terminology: ['architecture decision', 'API contract', 'bug', 'blocker', 'dependency', 'PR', 'deployment', 'migration'],
        taskLabel: 'Dev Tasks',
        decisionLabel: 'Architecture Decisions',
        insightLabel: 'Blockers & Conflicts',
        knowledgeLabel: 'Technical Knowledge',
        focusAreas: [
            'Technical architecture decisions and rejected alternatives',
            'Bug reports, regressions, and technical debt',
            'API changes, schema migrations, and deployment dependencies',
            'Engineering tasks and sprint blockers'
        ]
    },
    college_project: {
        id: 'college_project',
        label: 'College Project Team',
        shortLabel: 'College Project',
        description: 'Student responsibilities, assignment deadlines, milestones, deliverables & presentations.',
        terminology: ['milestone', 'deliverable', 'submission', 'viva', 'presentation', 'report', 'assignment', 'deadline'],
        taskLabel: 'Member Tasks',
        decisionLabel: 'Project Decisions',
        insightLabel: 'Missing Work & Risks',
        knowledgeLabel: 'Project Notes',
        focusAreas: [
            'Each student member responsibilities and deliverables',
            'Submission deadlines, milestones, and presentation prep',
            'Missing deliverables or unconfirmed task ownership',
            'Scope and implementation choices'
        ]
    },
    small_business: {
        id: 'small_business',
        label: 'Small Business Team',
        shortLabel: 'Small Business',
        description: 'Operations, staff responsibilities, customer follow-ups, commitments & risks.',
        terminology: ['customer', 'follow-up', 'delivery', 'vendor', 'invoice', 'operations', 'SLA', 'commitment'],
        taskLabel: 'Follow-ups & Tasks',
        decisionLabel: 'Operational Decisions',
        insightLabel: 'Risks & Escalations',
        knowledgeLabel: 'Business Knowledge',
        focusAreas: [
            'Customer issues, delays, and required follow-ups',
            'Staff commitments and operational ownership',
            'Vendor/delivery risks and escalations',
            'Pricing, policy, or process decisions'
        ]
    },
    research: {
        id: 'research',
        label: 'Research Team',
        shortLabel: 'Research',
        description: 'Research questions, hypotheses, experiments, methodology choices, citations & limitations.',
        terminology: ['hypothesis', 'methodology', 'experiment', 'dataset', 'finding', 'limitation', 'citation', 'ablation'],
        taskLabel: 'Experiments & Tasks',
        decisionLabel: 'Methodology Decisions',
        insightLabel: 'Limitations & Conflicts',
        knowledgeLabel: 'Research Archive',
        focusAreas: [
            'Research questions, hypotheses, and methodology selections',
            'Experimental findings and supporting evidence',
            'Rejected approaches, study limitations, and conflicting observations',
            'Future experiments and paper references'
        ]
    }
}

const getDomainProfile = (domainId) =>
    DOMAIN_PROFILES[domainId] || DOMAIN_PROFILES.software_dev

const getAllDomainProfiles = () => Object.values(DOMAIN_PROFILES)

module.exports = {
    DOMAIN_PROFILES,
    getDomainProfile,
    getAllDomainProfiles
}
