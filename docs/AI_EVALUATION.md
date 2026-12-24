# SyncSpace AI/ML Evaluation Report

## Methodology

- **Dataset**: `backend/tests/eval_dataset_v2.json` (**88 manually labelled cases** across `software_dev`, `college_project`, `small_business`, and `research`).
- **Runner**: `node backend/tests/run_eval.js` (writes structured JSON output to `backend/tests/eval_report.json`).
- **Mode Verified Locally**: `deterministic-fallback` (`GEMINI_API_KEY` is **not** configured in local `backend/.env`; live Gemini LLM extraction accuracy has **not** been benchmarked here).

## Categories Covered (88 Cases)

| Category | Cases | Coverage |
| :--- | ---: | :--- |
| Task Extraction | 24 | Explicit tasks, missing owners, explicit/relative deadlines, completed tasks, uncertain ideas, non-tasks |
| Decision Extraction | 20 | Confirmed decisions, proposals, rejected alternatives, discussions without decisions, non-decisions |
| Blocker & Risk Detection | 16 | Technical blockers, academic risks, operational blockers, research limitations, dependencies, info-only mentions |
| Conflict Detection | 12 | Direct contradictions, possible contradictions, similar/unrelated non-conflicting decisions |
| Knowledge Retrieval | 16 | 12 positive multi-domain queries + 4 out-of-scope negative queries across 6 workspace docs |

## Baseline vs. Post-Fix Results (Deterministic Fallback)

### Baseline (before failure-driven regex refinements)
- **Tasks**: Precision `1.000`, Recall `0.929`, F1 `0.963` (`FN: 1` — missed `"Owner: Neha will send revised quotation before Monday."`)
- **Explicit Assignee Accuracy**: `0.750` (3/4)
- **Decisions**: Precision `1.000`, Recall `1.000`, F1 `1.000`
- **Blockers**: Precision `0.889`, Recall `1.000`, F1 `0.941`, FPR `0.125` (`FP: 1` — `"Follow up with Acme customer about the delayed shipment."` matched bare `delayed`)
- **Conflicts**: Precision `1.000`, Recall `1.000`, F1 `1.000`
- **Retrieval**: Precision `1.000`, Recall `1.000`, F1 `1.000`, Top-1 Citation Accuracy `1.000`

### After Fallback Heuristic Improvements (`backend/ai/services/extractionService.js`)
- **Tasks**: Precision `1.000`, Recall `1.000`, F1 `1.000` (`tp: 14, fp: 0, fn: 0, tn: 10`)
- **Explicit Assignee Accuracy**: `1.000` (4/4)
- **Decisions**: Precision `1.000`, Recall `1.000`, F1 `1.000` (`tp: 12, fp: 0, fn: 0, tn: 8`)
- **Blockers**: Precision `1.000`, Recall `1.000`, F1 `1.000` (`tp: 8, fp: 0, fn: 0, tn: 8`)
- **Conflicts**: Precision `1.000`, Recall `1.000`, F1 `1.000` (`tp: 7, fp: 0, fn: 0, tn: 5`)
- **Retrieval**: Precision `1.000`, Recall `1.000`, F1 `1.000`, Top-1 Citation Accuracy `1.000` (`tp: 12, fp: 0, fn: 0, tn: 4`)

## Honest Caveats & Limitations

1. **In-Sample Benchmark Bias**: The 2 heuristic fixes (`owner:`/`will send` in `TASK_RE`, `is delayed`/`are delayed` replacing bare `delayed` in `BLOCKER_RE`) were made after inspecting failures on the same 88-case set. Real-world unseen notes will exhibit lower precision/recall than `1.000`.
2. **Not a Live Gemini Benchmark**: Because `GEMINI_API_KEY` is absent locally, these metrics reflect the deterministic fallback only. Never assume 100% accuracy in production — all AI-extracted tasks, decisions, and conflicts require human review (`pending_review`).
3. **Human-in-the-Loop Requirement**: SyncSpace intentionally does not auto-assign users or auto-confirm ambiguous decisions without explicit evidence and reviewer confirmation.
