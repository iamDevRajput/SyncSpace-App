# SyncSpace Database Design

SyncSpace uses MongoDB + Mongoose with workspace-scoped isolation across all collections.

## Core Collections (Existing)
- **`users`**: `{ name, email, passwordHash, googleId }`
- **`workspaces`**: `{ name, description, primaryMode, additionalModes, inviteCode, owner, members[], enabledModules }`
- **`notes`**: `{ title, content, roomId, owner, workspace, collaborators[] }`
- **`actionitems`**: `{ workspace, sourceNote, sourceRoomId, title, description, supportingText, assignedTo, assignedNameMentioned, dueDate, dueDateText, priority, status, approvalStatus, history[] }`
- **`decisions`**: `{ workspace, sourceNote, sourceRoomId, title, description, reasoning, alternativesConsidered[], rejectedAlternatives[], supportingEvidence, status, approvalStatus, approvedBy, supersededBy }`
- **`workspaceinsights`**: `{ workspace, sourceNote, sourceRoomId, type, severity, title, description, supportingEvidence, relatedDecision, status }`
- **`knowledgechunks`**: `{ workspace, note, noteTitle, roomId, chunkIndex, text, contentHash, embedding[768], embeddingModel, embeddingDimensions }`
- **`aiusages`** & **`aijobs`** & **`aiconversations`**: Token/latency tracking, async job tracking, workspace assistant chat history.

## Organizational Intelligence Collections (Added)
- **`knowledgenodes`**: `{ workspace, nodeKey, entityType, entityId, label, summary, status, sourceNote, sourceRoomId, ownerMember, confidence, verificationStatus, isOrphan, isOutdated }`
  - Indexes: `{ workspace: 1, nodeKey: 1 }` (unique), `{ workspace: 1, entityType: 1, status: 1 }`
- **`knowledgeedges`**: `{ workspace, edgeKey, sourceNodeKey, targetNodeKey, relationshipType, sourceNote, sourceEntityType, sourceEntityId, confidence, verificationStatus, evidence }`
  - Indexes: `{ workspace: 1, edgeKey: 1 }` (unique), `{ workspace: 1, sourceNodeKey: 1 }`, `{ workspace: 1, targetNodeKey: 1 }`
- **`workspaceactivities`**: `{ workspace, actor, actorName, eventType, category, entityType, entityId, sourceNote, sourceRoomId, title, summary, targetUsers[], priorityScore, dedupeKey }`
  - Indexes: `{ workspace: 1, createdAt: -1 }`, `{ workspace: 1, category: 1, createdAt: -1 }`, `{ workspace: 1, dedupeKey: 1, createdAt: -1 }`
- **`userworkspaceactivities`**: `{ user, workspace, lastVisitedAt, lastBriefingViewedAt, readActivityIds[] }`
  - Index: `{ user: 1, workspace: 1 }` (unique)
- **`decisionsimulations`**: `{ workspace, createdBy, baselineDecision, scenarioPrompt, overallRiskLevel, estimatedComplexity, analysisMode, summary, verifiedFacts[], inferences[], assumptions[], unknowns[], affectedDecisions[], dependentTasks[], migrationRisks[], alternativeScenarios[], citations[], convertedToProposal }`
  - Index: `{ workspace: 1, createdAt: -1 }`
- **`meetings`**: `{ workspace, createdBy, sourceNote, sourceRoomId, title, sourceType, originalFileName, transcriptText, transcriptHash, status, extractionMode, participants[], summary, discussionTopics[], unresolvedQuestions[], extractedActionItems[], extractedDecisions[], extractedInsights[] }`
  - Indexes: `{ workspace: 1, createdAt: -1 }`, `{ workspace: 1, transcriptHash: 1 }`
- **`projecthealthsnapshots`**: `{ workspace, score, statusLabel, breakdown, metrics, recommendations[], aiAssessment, assessmentMode }`
  - Index: `{ workspace: 1, createdAt: -1 }`
