# SyncSpace AI/ML Evaluation Report

## 1. Unseen Held-Out Evaluation (Phase 4 — Never Used for Tuning)

- **Dataset**: `backend/tests/eval_heldout_v1.json` (23 cases across all 4 domains: 8 tasks, 5 decisions, 4 blockers, 2 conflicts, 4 retrieval queries over 3 docs).
- **Runner**: `node backend/tests/run_heldout_eval.js` → `backend/tests/eval_heldout_report.json`.
- **Live Models Verified**: `gemini-3.5-flash-lite` (generation) + `gemini-embedding-2` (`outputDimensionality: 768`).

| Category | Deterministic Fallback | Live Gemini (`gemini-3.5-flash-lite` + `gemini-embedding-2`) |
| :--- | :--- | :--- |
| **Tasks** (n=8) | P `1.000`, R `0.000`, F1 `0.000` | P `1.000`, R `1.000`, F1 `1.000` (`4/4` TP, `4/4` TN) |
| **Explicit Assignees** | `0.000` | `1.000` |
| **Decisions** (n=5) | P `1.000`, R `0.667`, F1 `0.800` | P `1.000`, R `0.667`, F1 `0.800` |
| **Blockers** (n=4) | P `1.000`, R `0.667`, F1 `0.800` | P `1.000`, R `1.000`, F1 `1.000` |
| **Retrieval** (n=4) | P `1.000`, R `1.000`, F1 `1.000` (lexical) | P `1.000`, R `1.000`, F1 `1.000` (`768`-dim cosine) |
| **Conflicts** (n=2) | P `1.000`, R `1.000`, F1 `1.000` | Tested via live Scenario/E2E suite |

### Key Takeaway
The held-out dataset demonstrates clearly why **live Gemini** is necessary for real-world language variation: regex fallback missed natural task phrasings (`Recall: 0.000` on unseen task wording), while `gemini-3.5-flash-lite` achieved `1.000` F1 on tasks, assignees, blockers, and `gemini-embedding-2` retrieval (and conservatively declined to label `"considering whether to switch"` as a finalized decision).

## 2. Historical Regression Benchmark (Phase 3 — In-Sample Fallback)

- **Dataset**: `backend/tests/eval_dataset_v2.json` (**88 cases**, used during Phase 3 heuristic tuning).
- **Important**: Because fallback heuristics were adjusted after inspecting baseline failures on this set, treat these numbers as **regression checks only**, not unbiased generalization accuracy.
  - Baseline: Tasks F1 `0.963`, Assignees `0.750`, Decisions F1 `1.000`, Blockers F1 `0.941` (`FP: 1`), Conflicts F1 `1.000`, Retrieval F1 `1.000`.
  - Post-fix: `1.000` across all 5 categories on this regression set (`backend/tests/eval_report.json`).

## 3. Limitations
- Small held-out sample size (`n=23` across 5 subtasks) is directional proof of live model viability, not a large-scale statistical benchmark.
- Human-in-the-loop confirmation (`pending_review`) remains mandatory for all AI-extracted tasks, decisions, and conflict alerts.
