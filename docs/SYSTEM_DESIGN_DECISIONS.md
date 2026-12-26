# SyncSpace System Design Decisions (ADRs)

## ADR-001: Modular Monolith with Shared Service Layer
- **Decision**: Extend the existing Express + Mongoose backend with modular `services/`, `controllers/`, and `routes/` rather than splitting into microservices.
- **Rationale**: All 5 new capabilities share `loadAuthorizedWorkspace`, `aiService.callGemini`, `retrievalService`, `ActionItem`, `Decision`, and `Socket.io` rooms. Keeping them in one deployable Render service avoids cross-service latency and keeps operations simple.

## ADR-002: MongoDB Graph Collections Over External Graph DB
- **Decision**: Store `KnowledgeNode` and `KnowledgeEdge` in MongoDB with unique compound keys (`{ workspace, nodeKey }`, `{ workspace, edgeKey }`) instead of introducing Neo4j.
- **Rationale**: Workspace-scale entity graphs (hundreds to low thousands of nodes) query cleanly in MongoDB with strict workspace isolation, zero extra infrastructure cost, and atomic sync with source collections.

## ADR-003: Human-in-the-Loop Guardrails on AI Outputs
- **Decision**: Meeting extractions (`ready_for_review`) and Decision Impact Simulations (`convertToProposal`) never auto-confirm decisions or auto-assign tasks. Every AI-inferred edge/fact carries `verificationStatus` and explicit separation of `verifiedFacts`, `inferences`, `assumptions`, and `unknowns`.
- **Rationale**: Prevents hallucinated commitments or silent overwriting of team decisions.

## ADR-004: Deterministic Weighted Health Scoring
- **Decision**: Compute Project Health Radar scores using a transparent 100-point formula (Task Execution 35, Blocker Control 30, Decision Clarity 20, Ownership Coverage 15) and use Gemini only for optional narrative synthesis.
- **Rationale**: Ensures reproducible, auditable metrics even in offline/fallback mode.

## ADR-005: Lazy-Loaded Frontend Views
- **Decision**: Code-split `@xyflow/react` Memory Graph and the other 4 new views via `React.lazy` + `Suspense` inside `IntelligenceHub.jsx`.
- **Rationale**: Keeps the initial bundle fast while delivering rich interactive visualizations on demand.
