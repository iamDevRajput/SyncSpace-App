# SyncSpace Low-Level Design (LLD)

## 1. Standardized API Envelope (New Phase 2–6 Endpoints)

All new endpoints under `/api/graph`, `/api/briefings`, `/api/simulations`, `/api/meetings`, and `/api/project-health` return:
- Success: `{ "success": true, "data": { ... }, "message": "..." }`
- Error: `{ "success": false, "message": "...", "code": "ERROR_CODE" }`

## 2. New Mongoose Models & Indexes

### `KnowledgeNode`
- `workspace` (ObjectId, ref `Workspace`, indexed)
- `entityType`: `'workspace' | 'note' | 'decision' | 'task' | 'member' | 'blocker' | 'risk' | 'project' | 'meeting' | 'chunk'`
- `entityId` (String, required) — MongoDB `_id` or room/member key
- `label` (String, required)
- `status` (String, default `''`)
- `sourceNote` (ObjectId ref `Note`, nullable), `sourceRoomId` (String)
- `metadata` (Mixed: domain, priority, dueDate, confidence, assigneeName, email)
- `verificationStatus`: `'verified' | 'ai_inferred' | 'pending_review'`
- **Indexes**: `{ workspace: 1, entityType: 1, entityId: 1 }` (unique), `{ workspace: 1, label: 'text' }`

### `KnowledgeEdge`
- `workspace` (ObjectId, ref `Workspace`, indexed)
- `sourceNode` (ObjectId ref `KnowledgeNode`, required), `targetNode` (ObjectId ref `KnowledgeNode`, required)
- `relationshipType`: `'DECIDED_IN' | 'ASSIGNED_TO' | 'CREATED_FROM' | 'DEPENDS_ON' | 'BLOCKED_BY' | 'SUPERSEDES' | 'CONTRADICTS' | 'DISCUSSED_IN' | 'RELATED_TO' | 'APPROVED_BY'`
- `sourceNote` (ObjectId ref `Note`, nullable), `sourceEntity` (String)
- `evidence` (String), `confidence` (Number 0..1)
- `verificationStatus`: `'verified' | 'ai_inferred' | 'pending_review'`
- **Indexes**: `{ workspace: 1, sourceNode: 1, targetNode: 1, relationshipType: 1 }` (unique), `{ workspace: 1, relationshipType: 1 }`

### `WorkspaceActivity` & `UserWorkspaceActivity`
- `WorkspaceActivity`: `workspace`, `actor` (ref `User`), `activityType` (`'note_created' | 'note_updated' | 'decision_created' | 'decision_updated' | 'decision_superseded' | 'task_created' | 'task_assigned' | 'task_completed' | 'blocker_detected' | 'blocker_resolved' | 'meeting_processed' | 'simulation_saved'`), `entityType`, `entityId`, `sourceRoomId`, `title`, `summary`, `targetUsers` (`[ObjectId]`), `dedupeKey` (indexed), `timestamps`
  - **Indexes**: `{ workspace: 1, createdAt: -1 }`, `{ workspace: 1, dedupeKey: 1, createdAt: -1 }`
- `UserWorkspaceActivity`: `workspace`, `user`, `lastVisitedAt` (Date), `lastBriefingAt` (Date), `readActivityIds` (`[ObjectId]`), `dismissedBefore` (Date)
  - **Indexes**: `{ workspace: 1, user: 1 }` (unique)

### `DecisionSimulation`
- `workspace`, `createdBy`, `scenarioPrompt`, `targetDecision` (ref `Decision`, nullable)
- `analysis`: `{ currentBaseline, proposedChange, impactedDecisions[], impactedTasks[], impactedModules[], dependencies[], migrationRisks[], performanceImplications[], implementationChanges[], complexityEstimate: { level, rationale, uncertainty }, recommendedNextSteps[], alternativeScenarios[], verifiedFacts[], aiInferences[], assumptions[], unknowns[] }`
- `citations`: `[{ type, id, roomId, title, snippet }]`
- `mode`: `'gemini' | 'fallback'`, `status`: `'draft' | 'saved' | 'converted'`, `convertedRecords`: `{ decisionId, taskIds[] }`
- **Indexes**: `{ workspace: 1, createdAt: -1 }`

### `Meeting`
- `workspace`, `createdBy`, `title`, `sourceType` (`'paste' | 'txt' | 'md' | 'pdf' | 'audio'`), `originalFileName`, `rawTranscript`, `processingStatus` (`'pending' | 'processing' | 'completed' | 'failed'`)
- `extraction`: `{ summary, participants[], topics[], unresolvedQuestions[], decisions[], tasks[], insights[] }`
- `linkedNote` (ref `Note`, nullable), `linkedRoomId`, `jobId` (ref `AIJob`), `error`
- **Indexes**: `{ workspace: 1, createdAt: -1 }`, `{ workspace: 1, processingStatus: 1 }`

### `ProjectHealthSnapshot`
- `workspace`, `createdBy`, `score` (0..100), `grade` (`'healthy' | 'at_risk' | 'critical'`)
- `metrics`: `{ totalTasks, completedTasks, pendingTasks, overdueTasks, unassignedTasks, activeBlockers, unresolvedRisks, pendingDecisions, decisionConflicts, upcomingDeadlines, recentActivityCount }`
- `breakdown`: `[{ factor, weight, penalty, detail }]` (transparent deterministic calculation!)
- `workloadByMember`: `[{ name, taskCount, overdueCount }]`
- `aiRecommendations`: `[{ title, rationale, priority }]`, `aiAssessment`, `mode`
- **Indexes**: `{ workspace: 1, createdAt: -1 }`

## 3. Sequence Diagram (Meeting-to-Execution Pipeline)

```mermaid
sequenceDiagram
    participant U as User
    participant C as MeetingController
    participant J as JobRunner
    participant E as MeetingService
    participant G as Gemini / Fallback
    participant DB as MongoDB

    U->>C: POST /api/meetings/:workspaceId (text or file)
    C->>DB: Create Meeting (status: pending) + AIJob
    C-->>U: 202 Accepted (meetingId)
    J->>E: Process asynchronously
    E->>G: Extract summary, participants, decisions, tasks, blockers
    G-->>E: Structured JSON (validated)
    E->>DB: Save extraction + check historical conflicts + emit Socket meeting:completed
    U->>C: POST /api/meetings/:workspaceId/:meetingId/approve
    C->>DB: Create approved ActionItems, Decisions, Memory Graph nodes/edges + Activity
    C-->>U: 200 OK (created records)
```
