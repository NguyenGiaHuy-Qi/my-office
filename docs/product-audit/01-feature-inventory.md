# MY OFFICE — KIỂM KÊ TOÀN BỘ CHỨC NĂNG HỆ THỐNG
## Document 01: Full System Feature Inventory

> **Phân loại trạng thái:**  
> - `[VERIFIED]`: IMPLEMENTED & VERIFIED  
> - `[CODE-ONLY]`: IMPLEMENTED BUT NOT VERIFIED  
> - `[PARTIAL]`: PARTIALLY IMPLEMENTED  
> - `[UI-ONLY]`: UI ONLY  
> - `[PLANNED]`: PLANNED  
> - `[BROKEN]`: BROKEN

---

### PHÂN HỆ 1: DASHBOARD & WORKSPACE

1. **Không gian văn phòng 3D Isometric [VERIFIED]**
   - *Mô tả:* Mô phỏng toàn bộ không gian làm việc với Three.js r182 (bàn làm việc, ghế ngồi, phòng ban, cây cảnh, máy tính, thảm màu theo project).
   - *Hành động người dùng:* Xoay camera, phóng to thu nhỏ, click vào từng nhân vật chibi để mở bảng điều khiển chi tiết của session đó, chuyển đổi giữa góc nhìn tổng thể và góc nhìn người thứ nhất (first-person).
   - *Source:* `src/office/main.js`, `src/office/scene/renderer.js`, `src/office/world/desks.js`.

2. **Chế độ xem 2D Kanban / Board [VERIFIED]**
   - *Mô tả:* Chuyển đổi giao diện sang chế độ 2D tinh gọn hiển thị danh sách các bàn làm việc và các thẻ phiên làm việc.
   - *Hành động người dùng:* Nhấp nút "2D" trên TopBar để quan sát danh sách các agent và tác vụ mà không tốn tài nguyên GPU WebGL.
   - *Source:* `src/components/office/TopBar.tsx`, `src/office/ui/topbar.js`.

3. **Thanh điều hướng đỉnh cao (TopBar) [VERIFIED]**
   - *Mô tả:* Hiển thị logo, đồng hồ hệ thống, chuyển đổi 3D/2D, widget đo tải tài nguyên máy (RAM, CPU), widget đo Plan hạn mức API (Claude/Codex), nút mở Control Center, Orchestration, Autonomous, Reliability, AI Tools, Settings, Dark Mode và Remote Phone.
   - *Hành động người dùng:* Nhấp mở các Workbench Drawer tương ứng, kiểm tra nhanh sức khỏe máy tính.
   - *Source:* `src/components/office/TopBar.tsx`, `src/office/ui/topbar.js`.

4. **Activity Feed & Task KPI HUD [VERIFIED]**
   - *Mô tả:* Thanh hoạt động thời gian thực hiển thị dòng sự kiện từ các agent, kèm 5 thẻ KPI: Tác vụ (tasks), Đọc (read), Sửa (edit), Lệnh (cmd), Chi phí ước tính (cost). Tích hợp cơ chế tự động hết hạn (auto-expire) sau 15 phút.
   - *Hành động người dùng:* Lọc hoạt động theo "Tất cả" hoặc "Cần chú ý", mở xem chi tiết từng lệnh, theo dõi số tác vụ đang chạy.
   - *Source:* `src/components/office/ActivityPanel.tsx`, `src/office/ui/activity.js`, `src/shared/task-aggregator.js`.

5. **Trung tâm thông báo & Phê duyệt nhanh (Mac/Remote Approve) [VERIFIED]**
   - *Mô tả:* Bắt giữ các yêu cầu quyền hạn nguy hiểm từ Agent (PermissionRequest: ghi đè file, chạy lệnh shell, truy cập internet).
   - *Hành động người dùng:* Bấm Cho phép (Allow) hoặc Từ chối (Deny) ngay trên thanh công cụ hoặc qua cookie liên kết điện thoại.
   - *Source:* `src/office/ui/mac-approve.js`, `src/office/ui/permissions.js`, `server/mac-hold.mjs`.

6. **Tùy chỉnh giao diện & Cấu hình người dùng (Settings & Themes) [VERIFIED]**
   - *Mô tả:* Bảng cài đặt đa ngôn ngữ (Tiếng Việt, Tiếng Anh), chế độ sáng/tối (Dark/Night mode), chuyển đổi âm thanh văn phòng (SFX: tiếng gõ bàn phím, tiếng chuông thang máy), cấu hình Remote Control.
   - *Source:* `src/components/office/SettingsPanel.tsx`, `src/office/ui/settings.js`, `server/prefs.mjs`.

7. **Khu vực Replay & Time Travel [VERIFIED]**
   - *Mô tả:* Xem lại lịch sử các phiên làm việc trong quá khứ theo từng ngày hoặc tua nhanh các hành động trong ngày.
   - *Source:* `src/components/office/ReplayBar.tsx`, `src/office/replay/replay.js`, `server/index.mjs` (`/api/replay`).

---

### PHÂN HỆ 2: AGENT CONTROL CENTER

1. **Danh mục đăng ký năng lực Agent (Capability Registry) [VERIFIED]**
   - *Mô tả:* Tự động quét và xác minh binary trên máy tính cho 3 agent chính: `claude-code`, `codex-cli`, `antigravity`. Nhận diện danh sách công cụ được hỗ trợ (bash, edit, read, git, test, mcp...).
   - *Hành động người dùng:* Xem danh sách agent đã được cài đặt, phiên bản, đường dẫn binary và độ tin cậy.
   - *Source:* `server/control/control-capability-registry.mjs`, `server/control/control-manager.mjs`.

2. **Quản lý phiên làm việc & Tiến trình (Session & Process Management) [VERIFIED]**
   - *Mô tả:* Theo dõi PID của từng agent session, thư mục làm việc (working directory), thời gian sống (uptime), RAM tiêu thụ và trạng thái (`idle`, `work`, `wait`, `stuck`).
   - *Hành động người dùng:* Xem danh sách tiến trình con, gửi tín hiệu ngắt (interrupt/cancel) hoặc terminate tiến trình bị treo.
   - *Source:* `server/control/control-manager.mjs`, `server/control/control-api.mjs`.

3. **Điều phối tác vụ Agent đơn lẻ (Task Dispatcher) [VERIFIED]**
   - *Mô tả:* Cho phép người dùng nhập trực tiếp một prompt/mục tiêu, chỉ định Provider (`claude-code` hoặc `codex-cli`), chọn thư mục làm việc và dispatch tác vụ.
   - *Source:* `server/control/control-api.mjs` (`POST /api/control/dispatch`), `src/office/ui/control-view.js`.

4. **Lịch sử thực thi (Execution History Audit) [VERIFIED]**
   - *Mô tả:* Lưu vết toàn bộ các lần dispatch, kết quả thực thi, thời gian bắt đầu, kết thúc, mã lỗi và liên kết với TaskAggregator.
   - *Source:* `server/control/control-manager.mjs`, `src/office/ui/control-view.js`.

---

### PHÂN HỆ 3: MULTI-AGENT ORCHESTRATION (DAG ENGINE)

1. **Định nghĩa Master Objective & Phân rã DAG [VERIFIED]**
   - *Mô tả:* Cho phép lập trình một mục tiêu lớn (Master Task) gồm nhiều Subtask. Mỗi subtask khai báo `dependencies` (danh sách ID các subtask phải hoàn thành trước).
   - *Hành động người dùng:* Soạn thảo cấu trúc DAG trên giao diện New Master Task hoặc gọi API `POST /api/orchestration/submit`.
   - *Source:* `server/orchestration/master-orchestrator.mjs`, `server/orchestration/dependency-graph.mjs`.

2. **Thuật toán sắp xếp Topo & Lập lịch thực thi song song [VERIFIED]**
   - *Mô tả:* `DependencyGraph.resolveReadySubtasks()` tính toán các subtask sẵn sàng chạy độc lập để thực thi song song (tối đa `maxConcurrentSubtasks = 3`), các subtask phụ thuộc sẽ chờ đợi.
   - *Source:* `server/orchestration/dependency-graph.mjs`, `server/orchestration/master-orchestrator.mjs`.

3. **Cơ chế so khớp năng lực Agent (Capability Matcher) [VERIFIED]**
   - *Mô tả:* Phân tích yêu cầu công việc (e.g. `requiresBrowser: true`, `requiresGit: true`, `role: frontend|backend|qa`) để chọn Agent tối ưu trong `CapabilityRegistry`.
   - *Source:* `server/orchestration/capability-matcher.mjs`, `server/orchestration/agent-selector.mjs`.

4. **Engine bàn giao dữ liệu giữa các Subtask (Handoff Engine) [VERIFIED]**
   - *Mô tả:* Lấy đầu ra (`stdout`, file artifacts, tóm tắt) của subtask trước truyền vào prompt và context của subtask kế tiếp theo cấu trúc DAG.
   - *Source:* `server/orchestration/handoff-engine.mjs`.

5. **Xử lý Timeout, Retry và Thu hồi tác vụ [VERIFIED]**
   - *Mô tả:* Tự động retry tối đa 2 lần khi subtask lỗi tạm thời; hỗ trợ timeout cấu hình; hủy toàn bộ đồ thị DAG khi có lệnh cancel hoặc subtask bắt buộc thất bại.
   - *Source:* `server/orchestration/master-orchestrator.mjs`.

6. **Lưu trữ bền vững & Phục hồi sau sự cố (Orchestration Persistence) [VERIFIED]**
   - *Mô tả:* Lưu trạng thái toàn bộ Master Task vào `data/orchestration/master-orchestration.json` bằng cơ chế ghi file nguyên tử (`atomicWriteJson`). Khôi phục nguyên vẹn trạng thái khi server khởi động lại.
   - *Source:* `server/orchestration/master-orchestrator.mjs`.

---

### PHÂN HỆ 4: AI PROVIDER & MODEL MANAGEMENT

1. **Tích hợp Claude Code (Anthropic) [VERIFIED]**
   - *Mô tả:* Tích hợp qua hook và socket IPC (`~/.claude`), theo dõi phiên làm việc, đọc quota/rate limit token và chi phí.
   - *Source:* `server/tasks.mjs`, `server/index.mjs`, `server/otel.mjs`.

2. **Tích hợp Codex CLI / Codex App [VERIFIED]**
   - *Mô tả:* Quản lý các phiên chạy của Codex CLI (`server/codex-runs.mjs`), nhận sự kiện qua endpoint `/codex-app-event`.
   - *Source:* `server/codex-runs.mjs`, `server/index.mjs`.

3. **Quan sát Antigravity (Google) [VERIFIED]**
   - *Mô tả:* Quan sát các phiên làm việc và subagent của Google Antigravity thông qua quét thư mục log và sự kiện (`antigravity_observed`).
   - *Source:* `server/antigravity-runs.mjs`, `src/shared/task-aggregator.js`.

4. **OmniRoute Integration [PARTIAL / LOCAL]**
   - *Mô tả:* Cấu hình chuyển hướng model cục bộ (local model proxy). Hiện tại hoạt động dựa trên file cấu hình proxy cục bộ của người dùng, chưa có UI quản trị model dynamic routing trực tiếp từ My Office.
   - *Source:* `server/index.mjs`.

5. **Theo dõi chi phí & Token (Burn & Token Tracking) [VERIFIED]**
   - *Mô tả:* Thẻ Burn Drawer hiển thị tốc độ tiêu thụ quota của các model, cảnh báo ngưỡng 80% và 95%.
   - *Source:* `src/components/office/BurnDrawer.tsx`, `src/office/ui/burn.js`, `server/otel.mjs`.

---

### PHÂN HỆ 5: EXECUTION & TERMINAL

1. **Bộ thực thi Agent dòng lệnh cục bộ (Native Agent Executor) [VERIFIED]**
   - *Mô tả:* `NativeAgentExecutor` khởi tạo tiến trình con (`node:child_process` spawn) với cross-platform wrapper (Windows `.cmd`/`.bat` resolution), bắt `stdout`, `stderr`, stream log và bắt mã thoát (exit codes).
   - *Source:* `server/orchestration/native-agent-executor.mjs`.

2. **Giám sát tiến trình (Process Supervision & Health) [VERIFIED]**
   - *Mô tả:* `ProcessSupervisor` theo dõi các PID đang chạy, đo CPU, RAM, phát hiện tiến trình mồ côi (orphans) và kiểm tra PID reuse để tránh kill nhầm tiến trình hệ thống.
   - *Source:* `server/reliability/process-supervisor.mjs`.

3. **Cơ chế ngắt và dừng an toàn (Graceful Termination) [VERIFIED]**
   - *Mô tả:* Gửi tín hiệu `SIGTERM` / `SIGINT` trước; nếu không dừng sau timeout (5 giây) mới dùng `taskkill /F` hoặc `SIGKILL`.
   - *Source:* `server/reliability/process-supervisor.mjs`, `server/orchestration/native-agent-executor.mjs`.

---

### PHÂN HỆ 6: QUALITY ASSURANCE & QUALITY GATES

1. **Independent QA Review Engine [VERIFIED]**
   - *Mô tả:* Engine kiểm tra độc lập chạy sau khi một task hoàn thành, thu thập chứng cứ (test output, diff git, file artifacts), đối chiếu với tiêu chí chấp nhận.
   - *Source:* `server/orchestration/qa-review-engine.mjs`.

2. **Master Quality Gate Dashboard [VERIFIED]**
   - *Mô tả:* Giao diện trên tab "QA & Quality Gates" của Orchestration Drawer hiển thị các thẻ KPI: Pending Reviews, Passed, Failed, Open Findings, Critical Blockers.
   - *Source:* `src/components/office/OrchestrationDrawer.tsx`, `src/office/ui/orchestration-view.js`.

3. **Vòng lặp tự động sửa lỗi (Remediation Loop) [VERIFIED]**
   - *Mô tả:* Khi Quality Gate bị FAILED với lỗi nghiêm trọng, hệ thống tự động tạo một subtask "Remediation Task" chứa danh sách findings và giao lại cho Agent để sửa.
   - *Source:* `server/orchestration/qa-review-engine.mjs`.

4. **Quality Gates Policy [VERIFIED]**
   - *Mô tả:* Đảm bảo không cho phép kết thúc một Master Task nếu còn bất kỳ Critical Finding hoặc Test Failure nào chưa được giải quyết.
   - *Source:* `server/orchestration/qa-review-engine.mjs`.

---

### PHÂN HỆ 7: AUTONOMOUS OPERATIONS PLATFORM

1. **4 Cấp độ tự trị (Autonomy Levels) [VERIFIED]**
   - `readonly`: Agent chỉ được đọc file, cấm hoàn toàn mọi thao tác sửa hoặc chạy lệnh.
   - `assisted`: Mọi thao tác sửa file và chạy lệnh đều phải có con người bấm duyệt.
   - `supervised`: Cho phép tự động đọc, sửa file và chạy lệnh an toàn trong phạm vi workspace; chặn các thao tác nhạy cảm ngoài workspace. *(Cấp độ mặc định an toàn).*
   - `autonomous`: Tự động phê duyệt toàn bộ thao tác trong giới hạn ngân sách.
   - *Source:* `server/autonomous/autonomous-policy.mjs`, `server/autonomous/types.mjs`.

2. **Trần ngân sách an toàn (Budget Governor) [VERIFIED]**
   - *Mô tả:* Giới hạn chặt chẽ: `maxCostUsd` (mặc định $1), `maxSubtasks` (mặc định 5), `maxExecutions` (mặc định 50), và `maxConcurrent` (tối đa 3). Khi vượt trần, hệ thống tự động ngắt và yêu cầu người vận hành can thiệp.
   - *Source:* `server/autonomous/budget-governor.mjs`.

3. **Nút dừng khẩn cấp (Emergency Stop - E-Stop) [VERIFIED]**
   - *Mô tả:* Ngay lập tức ngắt toàn bộ tiến trình agent đang chạy, chuyển trạng thái hệ thống sang `halted`, thu hồi toàn bộ quyền thực thi. Cần người vận hành gõ lệnh reset tường minh mới mở lại được.
   - *Source:* `server/autonomous/emergency-stop.mjs`, `server/autonomous/autonomous-api.mjs`.

4. **Security Guard & Safe Path Normalization [VERIFIED]**
   - *Mô tả:* Chặn các nỗ lực vượt rào thư mục (`../../etc/passwd`, `C:\Windows\System32`), bảo vệ các file nhạy cảm (`.env`, `.git/config`, `.ssh`, `.aws`).
   - *Source:* `server/autonomous/security-guard.mjs`.

---

### PHÂN HỆ 8: RELIABILITY & OBSERVABILITY

1. **Bảng điều khiển độ tin cậy (Reliability Dashboard) [VERIFIED]**
   - *Mô tả:* Giao diện Reliability Drawer (icon chiếc khiên 🛡️) với 5 tab: Tổng quan KPI, Tiến trình, WAL Journal, Sao lưu khôi phục (DR Backups), và 7-Day Operational Trial.
   - *Source:* `src/components/office/ReliabilityDrawer.tsx`, `src/office/ui/reliability-view.js`.

2. **Write-Ahead Logging (WAL) [VERIFIED]**
   - *Mô tả:* Mọi thay đổi trạng thái quan trọng được ghi vào file log tuần tự với chế độ `sync-critical` (`fsync`), gắn chuỗi băm bảo mật SHA-256 (`hash-chained records`) để chống can thiệp và kiểm tra toàn vẹn.
   - *Source:* `server/reliability/journal.mjs`.

3. **Idempotency & Concurrency Locks [VERIFIED]**
   - *Mô tả:* Cơ chế khóa độc quyền bằng Key và Token kèm TTL (Time-To-Live). Tự động gia hạn khi tác vụ đang chạy và giải phóng an toàn khi hoàn tất.
   - *Source:* `server/reliability/idempotency-manager.mjs`.

4. **Đối soát & Tự phục hồi trạng thái (Reconciliation Engine) [VERIFIED]**
   - *Mô tả:* Định kỳ quét và đối chiếu giữa các file state trên đĩa và tiến trình thực tế trong RAM. Tự động đánh dấu `failed` cho các tác vụ có tiến trình đã chết bất thường.
   - *Source:* `server/reliability/reconciliation-engine.mjs`.

5. **Disaster Recovery Multi-Store Backup [VERIFIED]**
   - *Mô tả:* Tạo bản sao lưu nhất quán (Consistent Snapshot) của toàn bộ các kho dữ liệu (`data/control`, `data/orchestration`, `data/autonomous`, `data/reliability`) vào thư mục `backups/`. Hỗ trợ xác minh toàn vẹn SHA-256 và khôi phục (restore).
   - *Source:* `server/reliability/backup-manager.mjs`, `server/reliability/disaster-recovery.mjs`.

---

### PHÂN HỆ 9: 7-DAY OPERATIONAL TRIAL & TRIAL MONITOR

1. **Khung quan sát thử nghiệm tự trị 7 ngày (7-Day Trial Monitor) [VERIFIED]**
   - *Mô tả:* Chạy ngầm liên tục 7 ngày kể từ mốc `trialStartAt = 1794508204209` (01:30 ngày 13/11/2026), bảo đảm tính bất biến, không reset, không ngắt quãng.
   - *Source:* `server/trial-monitor/trial-monitor.mjs`, `server/trial-monitor/telemetry-collector.mjs`.

2. **Telemetry Collector & Anomaly Detector [VERIFIED]**
   - *Mô tả:* Mỗi 60 giây thu thập 1 mẫu telemetry toàn diện (CPU, RAM, Disk, Node process, Agent status, DAG state, WAL sequence, Safety metrics). Phát hiện dị thường phân cấp theo 4 mức (SEV-1 đến SEV-4).
   - *Source:* `server/trial-monitor/anomaly-detector.mjs`, `server/trial-monitor/operational-scheduler.mjs`.

3. **Báo cáo định kỳ & Báo cáo chung cuộc [VERIFIED]**
   - *Mô tả:* Tự động sinh báo cáo mỗi 24 giờ (`reports/operational-trial/day-01.md` đến `day-07.md`) và báo cáo tổng kết 7 ngày (`trial-final-assessment.md`).
   - *Source:* `server/trial-monitor/trial-report-generator.mjs`.

4. **Watchdog & Windows Task Scheduler [VERIFIED]**
   - *Mô tả:* Kịch bản PowerShell `scripts/watchdog-trial-monitor.ps1` kiểm tra liveness cổng 4310 và PID 30696, ghi log và tự phục hồi nếu tiến trình gặp sự cố bất ngờ.
   - *Source:* `scripts/watchdog-trial-monitor.ps1`, `scripts/verify-trial-liveness.mjs`.

---

### PHÂN HỆ 10: UI/UX & SAAS DESIGN SYSTEM

1. **Giao diện hiện đại SaaS Dark Theme [VERIFIED]**
   - *Mô tả:* Thiết kế hiện đại chuẩn SaaS enterprise với bảng màu dark token (`--bg: #0B0F17`, `--card: #111827`, `--accent: #6366F1`), đường viền sắc nét, typography `Be Vietnam Pro` và `JetBrains Mono`.
   - *Source:* `src/styles/base.css`, `src/styles/responsive.css`.

2. **Responsive Workbench Layout [VERIFIED]**
   - *Mô tả:* Hỗ trợ co giãn linh hoạt; tự động thu gọn TopBar icons và sidebar trên màn hình nhỏ hoặc máy tính bảng (< 1200px).
   - *Source:* `src/styles/responsive.css`, `src/styles/drawers.css`.

3. **Drawer Workbench Pattern [VERIFIED]**
   - *Mô tả:* Các ngăn kéo công việc (Drawers) dạng Workbench mở từ cạnh phải màn hình với tab chuyên biệt, không che khuất hoàn toàn không gian làm việc chính.
   - *Source:* `src/components/office/ControlDrawer.tsx`, `src/components/office/OrchestrationDrawer.tsx`, `src/components/office/AutonomousDrawer.tsx`, `src/components/office/ReliabilityDrawer.tsx`.

---

### PHÂN HỆ 11: DATA PERSISTENCE & STORES

1. **Cấu trúc lưu trữ tệp tin bền vững (File-based Persistence) [VERIFIED]**
   - *Danh mục kho:*
     - `data/control/control-state.json` (Agent, Sessions, Executions)
     - `data/orchestration/master-orchestration.json` (Master Tasks, DAGs)
     - `data/autonomous/autonomous-state.json` (Autonomy mode, budget, E-Stop)
     - `data/reliability/journal.wal` (Nhật ký WAL tuần tự)
     - `data/trial-monitor/trial-state.json` (Trạng thái và lịch sử Trial)
     - `data/prefs.json` (Tùy chọn người dùng)
   - *Cơ chế:* 100% sử dụng cơ chế ghi đệm tạm thời rồi đổi tên nguyên tử (`atomic write via temp-file + rename`) để chống hỏng file khi mất điện.
   - *Source:* `server/production/fs-utils.mjs`, `server/tools/fs-utils.mjs`.

---

### PHÂN HỆ 12: TOOLS PLATFORM & MCP INTEGRATION

1. **Đăng ký công cụ & Khám phá MCP (Tool Registry & Discovery) [VERIFIED]**
   - *Mô tả:* Quản lý các công cụ mở rộng, adapter cho MCP (Model Context Protocol), Claude plugins, Codex skills.
   - *Source:* `server/tools/registry.mjs`, `server/tools/discovery-api.mjs`.

2. **Vòng đời & Phân phối công cụ (Lifecycle & Distribution) [VERIFIED]**
   - *Mô tả:* Hỗ trợ cài đặt (`install`), gỡ bỏ (`uninstall`), bật/tắt công cụ cho từng agent.
   - *Source:* `server/tools/lifecycle-manager.mjs`, `server/tools/distribution-engine.mjs`.

3. **Chính sách bảo mật công cụ (Tool Security & Policy Engine) [VERIFIED]**
   - *Mô tả:* Quét mã độc, kiểm tra quyền hạn trước khi cho phép một tool được thực thi bởi Agent.
   - *Source:* `server/tools/security-policy-engine.mjs`, `server/tools/security-scanner.mjs`.

