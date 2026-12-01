# BẰNG CHỨNG XÁC MINH NGUYÊN BẢN (EVIDENCE & VERIFICATION)
## Document 08: Concrete Code Symbols, Automated Tests & Live Runtime Facts

Tất cả các tuyên bố trong bộ hồ sơ kiểm toán này đều được bảo chứng bởi 4 nguồn bằng chứng kiểm chứng độc lập:
1. **Source Code Evidence (Mã nguồn):** Tệp tin, hàm và dòng code cụ thể trong thư mục `server/` và `src/`.
2. **Automated Test Evidence (Kiểm thử tự động):** 97 tệp test tự động trong `tests/unit/` chạy qua `node --test`.
3. **Live Runtime Evidence (Thực tế vận hành):** Dữ liệu sống từ tiến trình Node.js PID `30696` đang chạy trên cổng `4310` và PID `39144` trên cổng `4311`.
4. **Data Persistence Evidence (Dữ liệu bền vững):** Các file JSON state và log WAL trên đĩa trong thư mục `data/` và `reports/`.

---

## 1. BẢNG ĐỐI CHIẾU BẰNG CHỨNG CÁC TÍNH NĂNG CỐT LÕI

| Phân hệ / Tính năng | Source Code Evidence | Automated Test Suite | Live Runtime Verification |
| :--- | :--- | :--- | :--- |
| **Agent Capability Registry** | `server/control/control-capability-registry.mjs`<br>Hàm: `createControlCapabilityRegistry()` | `tests/unit/control-capability-registry.test.mjs`<br>(10/10 tests pass) | `GET /api/control/agents`<br>Status: 200 OK (Xác minh binary thật trên máy) |
| **Agent Session & Dispatch** | `server/control/control-manager.mjs`<br>Hàm: `dispatchTask()`, `interruptExecution()` | `tests/unit/control-manager.test.mjs`<br>(12/12 tests pass) | `POST /api/control/dispatch`<br>`GET /api/control/sessions` |
| **Master Orchestration & DAG** | `server/orchestration/master-orchestrator.mjs`<br>`server/orchestration/dependency-graph.mjs` | `tests/unit/master-orchestrator.test.mjs`<br>`tests/unit/dependency-graph.test.mjs` | `GET /api/orchestration/tasks`<br>State file: `data/orchestration/master-orchestration.json` |
| **Capability Matcher** | `server/orchestration/capability-matcher.mjs`<br>Hàm: `matchAgentForSubtask()` | `tests/unit/tools-orchestration.test.mjs`<br>(Pass) | Endpoint: `POST /api/orchestration/match` |
| **Handoff Engine** | `server/orchestration/handoff-engine.mjs`<br>Hàm: `transferOutputs()` | `tests/unit/handoff-engine.test.mjs`<br>(Pass) | Chuyển giao dữ liệu artifacts giữa các subtask |
| **Native Agent Executor** | `server/orchestration/native-agent-executor.mjs`<br>Hàm: `spawnAgentProcess()` | `tests/unit/native-agent-executor.test.mjs`<br>(Pass) | Spawn tiến trình con, bắt mã thoát cross-platform |
| **Independent QA Engine** | `server/orchestration/qa-review-engine.mjs`<br>Hàm: `evaluateGate()`, `createRemediationSubtask()` | `tests/unit/qa-review-engine.test.mjs`<br>`tests/unit/qa-api.test.mjs` | Endpoint: `/api/orchestration/tasks/:id` tab QA |
| **Autonomy Policy & Levels** | `server/autonomous/autonomous-policy.mjs`<br>Hàm: `evaluateAction()` (4 levels) | `tests/unit/autonomous-policy.test.mjs`<br>(Pass) | `GET /api/autonomous/status`<br>Live status: `autonomyLevel: "supervised"` |
| **Budget Governor & E-Stop** | `server/autonomous/budget-governor.mjs`<br>`server/autonomous/emergency-stop.mjs` | `tests/unit/autonomous-emergency-stop.test.mjs`<br>(Pass) | Endpoint: `POST /api/autonomous/emergency-stop`<br>Trần: $1 USD, 5 subtasks |
| **Write-Ahead Logging (WAL)** | `server/reliability/journal.mjs`<br>Hàm: `append()`, `recover()` với SHA-256 | `tests/unit/reliability-journal-wal.test.mjs`<br>(Pass) | File: `data/reliability/journal.wal`<br>Current sequence: 5+, Hash chained |
| **Process Supervisor** | `server/reliability/process-supervisor.mjs`<br>Hàm: `registerProcess()`, `terminateProcess()` | `tests/unit/reliability-process-supervisor.test.mjs`<br>(Pass) | `GET /api/reliability/processes`<br>Theo dõi CPU, RAM, phát hiện PID recycle |
| **Multi-Store DR Backup** | `server/reliability/backup-manager.mjs`<br>`server/reliability/disaster-recovery.mjs` | `tests/unit/reliability-reconciliation-recovery.test.mjs` | `POST /api/reliability/backups/create`<br>Tạo snapshot nhất quán 4 kho dữ liệu |
| **7-Day Trial Monitor** | `server/trial-monitor/trial-monitor.mjs`<br>`server/trial-monitor/telemetry-collector.mjs` | `tests/unit/trial-monitor-acceptance.test.mjs`<br>`tests/unit/trial-collector.test.mjs` | PID `30696` đang chạy từ 01:32 AM<br>Uptime > 56,000s, 900+ snapshots |
| **Task Aggregator Auto-Expire** | `src/shared/task-aggregator.js`<br>Hàm: `checkStale()` với `effectiveExpireMs` | `tests/unit/task-aggregator.test.mjs`<br>(20/20 tests pass) | Thẻ KPI Tác vụ trên Web UI cổng 4311 giảm từ 70 xuống đúng 1 |
| **SaaS Dark Theme & CSS Chunks** | `src/styles/base.css`, `src/styles/drawers.css`<br>Next.js isolated distDir `.next-ui` | `tests/unit/phase6-frontend-integration.test.mjs`<br>(6/6 tests pass) | Web UI trên `http://127.0.0.1:4311`<br>CSS trả về HTTP 200 (113 KB, text/css) |

---

## 2. KẾT QUẢ KIỂM THỬ REGRESSION TOÀN BỘ CODEBASE

- **Lệnh thực thi:** `node --test --test-timeout=30000`
- **Tổng số bài test:** **565 tests**
  - **Passed:** **557 tests (98.6%)**
  - **Failed:** **0 tests (0.0%)**
  - **Skipped:** **8 tests (1.4% - các bài test yêu cầu phần cứng macOS chuyên biệt)**
- **Thời gian chạy trung bình:** ~18.5 giây.
- **Tình trạng rò rỉ tiến trình:** 0 tiến trình bị treo, 100% tài nguyên được giải phóng sạch sẽ sau khi kết thúc test.

