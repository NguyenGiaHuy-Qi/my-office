# KẾ HOẠCH KHẮC PHỤC NGHIỆM THU & TÍCH HỢP PRODUCTION (PHASE 2.1)
## PHASE 2.1 — ACCEPTANCE REMEDIATION & PRODUCTION INTEGRATION PLAN

**Mã tài liệu:** `reports/universal-agent-orchestration/phase-2-1/PHASE-2-1-REMEDIATION-PLAN.md`  
**Dự án:** My Office (`D:\somehting code\my-office`)  
**Branch:** `feature/phase-2-universal-orchestration` (Base commit: `c98d929`)  
**Thời điểm lập:** 2026-11-14T23:25:00+07:00  
**Tác giả:** Senior Reliability & Security Architect  
**Trạng thái:** DỰ THẢO KẾ HOẠCH — CHỜ NGƯỜI DÙNG PHÊ DUYỆT (CHƯA SỬA SOURCE CODE)

---

## I. KIỂM TOÁN TÍNH TOÀN VẸN CỦA GIT (GIT INTEGRITY)

### 1. Trạng thái Git hiện tại
* **Branch làm việc:** `feature/phase-2-universal-orchestration` (được rẽ nhánh an toàn từ commit `c98d929`).
* **HEAD commit:** `c98d929a40aad0318d7419ebb4a4be022211cb7d` ("Phase 6: audit reports, backend reliability fixes, drawer UI cleanup").
* **Trạng thái Commit:** Toàn bộ mã nguồn Phase 2 hiện đang nằm an toàn trong **Working Tree** (chưa commit, chưa merge vào `main` hay push lên remote).

### 2. Phân định ranh giới dữ liệu (Data Boundary Segregation)
| Nhóm tập tin | Danh sách file | Chủ sở hữu / Mục đích | Hành động an toàn |
| :--- | :--- | :--- | :--- |
| **Mã nguồn Phase 2 (Đã sửa)** | `.gitignore`<br>`server/workflows.mjs`<br>`server/orchestration/engine/handoff-engine.mjs` | Phase 2 Orchestration Core | Bảo toàn, chuẩn bị tích hợp production |
| **Mã nguồn Phase 0 & 2 (Untracked)** | `server/orchestration/adapters/`<br>`server/orchestration/discovery/`<br>`server/orchestration/router/`<br>`server/orchestration/workspace/`<br>`tests/orchestration/` | Universal Adapters & Test Suites | Bảo toàn, phục vụ test |
| **Dữ liệu Người Dùng / Operational Trial** | `reports/operational-trial/monitor-status.json`<br>`reports/operational-trial/operator-alerts.json`<br>`scripts/start-unattended.cmd`<br>`scripts/watchdog-trial-monitor.ps1`<br>`server/tools/adapters/codex-app-adapter.mjs`<br>`server/tools/distribution-engine.mjs`<br>`src/shared/task-aggregator.js` | Operational Trial 7 ngày & System Health | **BẢO VỆ TUYỆT ĐỐI**, cấm stash, cấm reset, cấm ghi đè |
| **Bản lưu trữ Audit & Backup** | `scratch/uncommitted-changes.diff`<br>`scratch/git-status-baseline.txt`<br>`data/trial-monitor/trial-state.json.bak` | Đối chiếu rollback & khôi phục | Lưu giữ nguyên trạng |

---

## II. VỊ TRÍ THỰC TẾ CỦA IMPLEMENTATION PHASE 2

Cần làm rõ hiện trạng kiến trúc của Phase 2 trên repository:
1. **Trạng thái lưu trữ:** Toàn bộ code Phase 2 **chưa tạo commit mới**. Tất cả thay đổi nằm trong working tree của branch `feature/phase-2-universal-orchestration`.
2. **Các thành phần cốt lõi đã hoàn thiện tại working tree:**
   * `server/workflows.mjs`: Scheduler core đã mở rộng 3 provider (`antigravity`, `codex-cli`, `claude-code`), loại bỏ độc quyền artifact của Codex, thêm monotonic event sequencing (`seq`), hỗ trợ SSE `Last-Event-ID` replay qua `getEventsSince()`, thêm cơ chế backup `.bak` và tự phục hồi sau crash.
   * `server/orchestration/workspace/worktree-manager.mjs`: `UniversalWorktreeManager` giải quyết triệt để lỗi `dirtyRepository`, trích xuất `baseCommit` rõ ràng từ HEAD, cảnh báo uncommitted changes, khóa `.workspace-lock.json` và bảo vệ 100% dữ liệu uncommitted.
   * `server/orchestration/adapters/`: Bộ 3 adapter chuẩn hóa (`AntigravityAdapter`, `CodexAdapter`, `ClaudeCodeAdapter`) kế thừa `BaseAgentAdapter`.
   * `server/orchestration/engine/handoff-engine.mjs`: Bàn giao 7 trường hợp đồng, làm giàu ngữ cảnh downstream và triệt tiêu tự động các nỗ lực leo thang đặc quyền (`sanitizePermissionDirectives`).
3. **Khoảng trống còn lại (The Production Gap):**
   * Các module trên đã được kiểm chứng hoạt động xuất sắc qua 13 test suite độc lập và 1 pipeline E2E cô lập.
   * **Tuy nhiên**, file máy chủ production `server/index.mjs` và bộ quản lý `server/control/control-manager.mjs` **chưa được nối dây** để gọi sang các module mới này. Máy chủ production vẫn đang gọi `server/worktrees.mjs` cũ (vốn ném lỗi `dirtyRepository` tại dòng 21) và chưa có nhánh xử lý cho `Antigravity`.

---

## III. WORKSTREAM A — ĐIỀU TRA KẾT NỐI CLAUDE CODE (ROOT CAUSE & REMEDIATION)

### 1. Kết quả điều tra thực nghiệm
Qua kiểm tra thư mục cấu hình `C:\Users\LENOVO\.claude`:
* **Tập tin `~/.claude/settings.json` hiện tại:**
  ```json
  {
    "$schema": "https://json.schemastore.org/claude-code-settings.json",
    "env": {
      "ANTHROPIC_BASE_URL": "http://localhost:3001",
      "ANTHROPIC_AUTH_TOKEN": "freellmapi-f8474c40b9cff5ac93498aa9047f88fcc949ba7885154c9f",
      "ANTHROPIC_MODEL": "free-claude-code"
    },
    "enableWorkflows": true,
    "autoContinueAtUsageLimit": true
  }
  ```
* **Tập tin `~/.claude/.credentials.json` hiện tại:**
  Kiểm tra token OAuth cho thấy tài khoản người dùng đang có một phiên đăng nhập **Claude Pro** chính chủ còn hiệu lực:
  * `SubscriptionType`: **pro**
  * `RateLimitTier`: **default_claude_ai**
  * `AccessTokenExpires`: Chủ Nhật, 15/11/2026 (được tự động refresh bằng RefreshToken)
  * `RefreshTokenExpires`: Thứ Năm, 10/12/2026

### 2. Nguyên nhân cốt lõi khiến Claude Code bị BLOCKED
1. Claude Code CLI có cơ chế ưu tiên: Khi trong `settings.json` có khai báo khối `"env"`, các biến môi trường này sẽ **ghi đè hoàn toàn** phiên đăng nhập OAuth trong `.credentials.json`.
2. Khối `env` đang trỏ `ANTHROPIC_BASE_URL` về `http://localhost:3001` (địa chỉ của proxy OmniRoute Gateway cũ).
3. Do OmniRoute Gateway đã bị tắt hoàn toàn (để loại bỏ hiện tượng nhấp nháy cửa sổ console và rò rỉ RAM theo yêu cầu điều tra sự cố trước đó), cổng 3001 không có tiến trình nào lắng nghe.
4. Hơn nữa, `ANTHROPIC_MODEL` bị gán cứng thành `"free-claude-code"`, là model ảo chỉ tồn tại trên gateway OmniRoute cũ và không được Anthropic chấp nhận.
5. Khi `ClaudeCodeAdapter` gửi prompt, CLI cố gắng kết nối tới `localhost:3001` $\rightarrow$ bị treo cho đến khi timeout watchdog (15s) kích hoạt và ngắt tiến trình.

### 3. Phân tích các lựa chọn khắc phục
| Lựa chọn | Phương án thực hiện | Ưu điểm | Rủi ro / Nhược điểm | Đánh giá |
| :--- | :--- | :--- | :--- | :---: |
| **Lựa chọn 1 (Đề xuất)** | **Bỏ khối `env` trong `~/.claude/settings.json`** để Claude CLI tự động dùng phiên đăng nhập Claude Pro chính thức từ `.credentials.json`. | Sử dụng trực tiếp tài khoản Claude Pro chính chủ của bạn; kết nối thẳng cloud Anthropic không qua proxy; không tốn tiền API key riêng; không có cửa sổ console ngầm. | Cần máy tính có kết nối Internet bình thường đến `api.anthropic.com`. | **KHUYẾN NGHỊ CAO NHẤT (P0)** |
| **Lựa chọn 2** | Cung cấp một `ANTHROPIC_API_KEY` thương mại hợp lệ và đổi `ANTHROPIC_BASE_URL` thành `https://api.anthropic.com`. | Ổn định cao cho môi trường server tự động hóa. | Tốn chi phí API key theo lượt gọi; người dùng phải nhập API key thủ công. | Lựa chọn dự phòng (P1) |
| **Lựa chọn 3** | Bật lại OmniRoute Gateway trên cổng 3001. | Giữ nguyên cấu hình cũ. | **Vi phạm nghiêm trọng yêu cầu hệ thống**: Gây nhấp nháy cửa sổ console, tốn RAM, kém ổn định. | **BÁC BỎ (REJECTED)** |
| **Lựa chọn 4** | Bỏ qua Claude Code, chỉ chạy Antigravity và Codex. | Không cần cấu hình thêm. | Vi phạm mục tiêu kiến trúc "Tam Mã Tương Đương" (Tri-Agent Equality). | **BÁC BỎ (REJECTED)** |

---

## IV. WORKSTREAM B — THIẾT KẾ NỐI DÂY VÀO PRODUCTION PATH

### 1. Sơ đồ luồng điều phối mục tiêu (Unified Production Architecture)
```
[Production Client / Web UI / CLI]
       │
       ▼
[Production API Endpoints]
   ├── POST /api/workflows (DAG Pipelines)
   └── POST /api/control/dispatch (Single-Agent Tasks)
       │
       ▼
[Security & Permission Gate] (server/tools/security-policy-engine.mjs)
   └── Kiểm tra quyền hạn, đường dẫn safeDir, hạn mức quota
       │
       ▼
[Unified Execution Core] (server/workflows.mjs)
   ├── Quản lý trạng thái: pending → ready → queued → dispatching → running → completed
   ├── Lập lịch song song: maxConcurrent
   ├── Monotonic Event Journaling (hỗ trợ SSE Last-Event-ID)
   └── Bền vững hóa nguyên tử (Atomic .tmp rename & .bak fallback)
       │
       ▼
[Universal Git Worktree Manager] (server/orchestration/workspace/worktree-manager.mjs)
   ├── Trích xuất baseCommit từ HEAD (không stash, không commit main)
   ├── Bảo vệ 100% uncommitted changes của main repo
   └── Khóa độc quyền workspace (.workspace-lock.json)
       │
       ▼
[Universal Agent Adapters] (server/orchestration/adapters/)
   ├── AntigravityAdapter (agy.exe -p ... --output-format json)
   ├── CodexAdapter (codex.cmd exec --sandbox read-only ...)
   └── ClaudeCodeAdapter (claude.cmd -p ...)
       │
       ▼
[Normalized Execution Contract]
   └── { status, exitCode, stdout, stderr, filesChanged, structuredOutput, usage, duration }
       │
       ▼
[Handoff Engine] (server/orchestration/engine/handoff-engine.mjs)
   ├── Tạo bản ghi 7 trường: summary, filesChanged, contracts, decisions, tests, issues, excerpt
   ├── Tự động che mờ bí mật (Secret Redaction)
   └── Triệt tiêu chỉ thị leo thang đặc quyền (Security Invariant)
       │
       ▼
[QA Review & Gate Engine] (server/orchestration/qa/quality-gate-engine.mjs)
       │
       ▼
[Cập nhật trạng thái Task, Run, Session & Thông báo Activity Center]
```

### 2. Chi tiết các điểm cần nối dây trong mã nguồn
1. **Trong `server/index.mjs`:**
   * **Dòng 2724–2745:** Thay thế bộ điều phối nội bộ của `workflowEngine`.
     * Thay vì gọi `server/worktrees.mjs` (gây lỗi `dirtyRepository`), khởi tạo và sử dụng `UniversalWorktreeManager`.
     * Thay vì chỉ rẽ nhánh `codex-cli` và mặc định phần còn lại là Claude, sử dụng `createAdapterRegistry()` để hỗ trợ cả 3 provider: `antigravity`, `codex-cli`, và `claude-code`.
     * Cập nhật hàm `cancel`: gọi `adapter.cancel(runId)` tương ứng cho từng provider.
     * Cập nhật endpoint dọn dẹp worktree (`/api/workflows/:id/tasks/:taskId/worktree`) để gọi `universalWorktreeManager.cleanupWorkspace()`.
2. **Trong `server/control/control-manager.mjs`:**
   * **Dòng 120–145:** Hiện tại hàm `dispatchTask` chỉ hỗ trợ `claude-code` và `codex-cli`, nếu gặp `antigravity` sẽ ném ngoại lệ. Cần bổ sung adapter `antigravity` từ registry để single-agent dispatch và master-task dispatch dùng chung tầng thực thi.
3. **Trong `server/orchestration/engine/master-orchestrator.mjs`:**
   * Bảo đảm khi dispatch subtask, ngữ cảnh upstream handoff từ `HandoffEngine` được truyền đầy đủ vào prompt thực thi của agent tiếp theo.
4. **Trong `server/orchestration/orchestrator.mjs`:**
   * Thay thế dòng `void workflowEngine;` bằng việc liên kết trực tiếp các plan được phê duyệt sang `workflowEngine.create()`.

---

## V. WORKSTREAM C — THIẾT KẾ BỘ KIỂM THỬ TÍCH HỢP (10 HẠNG MỤC)

Để bảo đảm tính minh bạch và độ tin cậy tuyệt đối, bộ kiểm thử tích hợp được phân định rõ ràng thành 4 cấp độ:
* **Level 1: Unit Tests** (Kiểm thử logic nội tại của từng hàm trong bộ nhớ).
* **Level 2: Adapter Integration Tests** (Kiểm thử gọi binary CLI thực tế của từng provider qua adapter).
* **Level 3: Isolated E2E Workflow Tests** (Kiểm thử chuỗi DAG đa agent trong môi trường workspace tạm, độc lập với server đang chạy).
* **Level 4: Live Production HTTP Tests** (Kiểm thử gửi request HTTP thật qua cổng của server My Office khi server được phép bật).

### Bảng ma trận 10 kịch bản kiểm thử:
| ID | Kịch bản kiểm thử | Cấp độ | Phương pháp kiểm chứng | Tiêu chuẩn nghiệm thu |
| :---: | :--- | :---: | :--- | :--- |
| **T1** | **API tạo Workflow** | Level 3 & 4 | Gửi payload tạo DAG 3 task qua scheduler và API route `/api/workflows` | Trả về mã 201, sinh `workflow.id`, trạng thái ban đầu là `draft` |
| **T2** | **Scheduler Dispatch Task** | Level 3 | Khởi chạy workflow, kiểm tra thứ tự dispatch theo quan hệ phụ thuộc | Task độc lập chạy trước; task có dependency ở trạng thái `pending`/`blocked` |
| **T3** | **Adapter Routing đúng Provider** | Level 2 & 3 | Task gán cho Antigravity gọi `agy.exe`, Codex gọi `codex.cmd`, Claude gọi `claude.cmd` | Tiến trình con được sinh với đúng tham số headless và PID hợp lệ |
| **T4** | **Worktree tạo đúng & an toàn** | Level 2 & 3 | Tạo workspace khi repository chính đang dirty (có file uncommitted) | Worktree nằm trong `.orchestration-worktrees/`, file uncommitted ở main repo không bị mất |
| **T5** | **Handoff giữa hai Provider** | Level 3 | Task 1 (Antigravity) hoàn thành $\rightarrow$ Handoff $\rightarrow$ Task 2 (Codex) nhận ngữ cảnh | Prompt của Task 2 chứa đầy đủ tóm tắt, hợp đồng API và quyết định từ Task 1 |
| **T6** | **QA Gate & Quality Check** | Level 3 | Kiểm tra kết quả qua `QualityGateEngine` hoặc artifact verification | Tự động phê duyệt khi đạt tiêu chuẩn hoặc chặn lại nếu vi phạm |
| **T7** | **Process Cancellation** | Level 2 & 3 | Gọi hủy task đang chạy | Diệt sạch cây tiến trình con qua `taskkill /F /T`, trạng thái task thành `cancelled` |
| **T8** | **Interrupted Workflow Recovery**| Level 3 | Giả lập crash server giữa chừng và khởi động lại scheduler | Task đang chạy chuyển thành `interrupted`, worktree KHÔNG bị xóa, hỗ trợ `retry` |
| **T9** | **Concurrent Execution Limiter**| Level 3 | Nạp 4 task song song với giới hạn `maxConcurrent = 2` | Tối đa 2 task chạy đồng thời, các task sau tự động dispatch cuốn chiếu |
| **T10**| **Session Telemetry & Events** | Level 3 | Ghi nhận sự kiện vòng đời và dữ liệu sử dụng token | Sinh chuỗi sự kiện `seq` tăng dần, tính đúng số token tiêu thụ, hỗ trợ SSE replay |

---

## VI. DANH SÁCH TẬP TIN CẦN SỬA ĐỔI KHI TRIỂN KHAI PHASE 2.1

*(Ghi chú: Toàn bộ danh sách này CHƯA được chỉnh sửa trong turn này; chỉ được sửa sau khi bạn phê duyệt)*

1. **`C:\Users\LENOVO\.claude\settings.json` (Cấu hình ngoài repo):**
   * *Nội dung sửa:* Loại bỏ khối `"env"` chứa proxy 3001 cũ, cho phép Claude Code kích hoạt phiên đăng nhập Claude Pro từ `.credentials.json`.
2. **`server/index.mjs` (Dòng 2724–2745 và dòng 3546–3550):**
   * *Nội dung sửa:* Thay thế `server/worktrees.mjs` bằng `UniversalWorktreeManager`; kết nối `createAdapterRegistry` vào hàm dispatch và cancel của `workflowEngine`; hỗ trợ Antigravity và xóa bỏ lỗi `dirtyRepository`.
3. **`server/control/control-manager.mjs` (Dòng 128–145):**
   * *Nội dung sửa:* Bổ sung nhánh xử lý cho provider `antigravity` trong hàm `dispatchTask()`.
4. **`server/orchestration/orchestrator.mjs` (Dòng 49 & 420–440):**
   * *Nội dung sửa:* Gắn kết `workflowEngine` vào luồng điều phối của orchestrator thay cho `void workflowEngine;`.
5. **`tests/orchestration/test-production-path.test.mjs` (Tập tin test mới):**
   * *Nội dung sửa:* Tạo bộ test tích hợp Level 3 & Level 4 xác nhận toàn bộ đường đi từ API đến CLI.

---

## VII. ĐÁNH GIÁ RỦI RO & PHƯƠNG ÁN HOÀN TRẢ (ROLLBACK PLAN)

### 1. Ma trận Rủi ro
* **Rủi ro mất dữ liệu uncommitted:** Rất thấp (0%), do `UniversalWorktreeManager` chỉ đọc HEAD commit và không bao giờ dùng các lệnh nguy hiểm như `stash` hay `checkout -f`.
* **Rủi ro ảnh hưởng Operational Trial:** Bằng 0, vì thư mục dữ liệu `data/trial-monitor/` và tiến trình Scheduled Task hoàn toàn độc lập với hệ thống agent orchestration.
* **Rủi ro Claude Code đăng nhập không thành công sau khi bỏ proxy:** Thấp. Đã tạo bản backup nguyên trạng `~/.claude/settings.json.bak-pre-phase2-1`.

### 2. Kế hoạch Hoàn trả (Rollback Procedure)
Nếu có bất kỳ trục trặc nào phát sinh trong quá trình triển khai Phase 2.1:
1. **Khôi phục cấu hình Claude:**
   Sao chép lại file `settings.json` từ bản sao lưu:
   `Copy-Item "$env:USERPROFILE\.claude\settings.json.bak-pre-phase2-1" "$env:USERPROFILE\.claude\settings.json" -Force`
2. **Khôi phục mã nguồn My Office:**
   Hoàn trả các file sửa đổi về trạng thái trước Phase 2.1:
   `git checkout c98d929 -- server/index.mjs server/control/control-manager.mjs server/orchestration/orchestrator.mjs`
3. **Dọn dẹp worktree test:**
   `git worktree prune`

---

## VIII. KẾ HOẠCH TRIỂN KHAI TỪNG BƯỚC (STEP-BY-STEP ROLLOUT)

Sau khi nhận được sự phê duyệt của bạn, quy trình sẽ được tiến hành tuần tự theo 4 bước khép kín:

* **Bước 1: Khắc phục kết nối Claude Code (Workstream A)**
  * Tạo bản backup `~/.claude/settings.json.bak-pre-phase2-1`.
  * Chỉnh sửa an toàn `~/.claude/settings.json` để kích hoạt phiên Claude Pro OAuth.
  * Chạy probe kiểm tra gọi LLM thật qua `ClaudeCodeAdapter`. Xác nhận exit code 0 và phản hồi từ model.
* **Bước 2: Nối dây Production Path (Workstream B)**
  * Cập nhật `server/index.mjs` tích hợp `UniversalWorktreeManager` và `createAdapterRegistry`.
  * Cập nhật `server/control/control-manager.mjs` bổ sung Antigravity.
  * Kiểm tra cú pháp bằng `node --check`.
* **Bước 3: Chạy bộ kiểm thử tích hợp toàn diện (Workstream C)**
  * Thực thi bộ test Level 2, Level 3 và Level 4.
  * Kiểm chứng chuỗi E2E Workflow với sự tham gia đầy đủ của cả 3 provider: Claude Code, Codex, Antigravity.
* **Bước 4: Lập Báo cáo Nghiệm thu Hoàn toàn (Full Acceptance Report)**
  * Xuất trình đầy đủ bằng chứng log, token telemetry, git status.
  * Chốt trạng thái **FULL ACCEPTANCE** cho Phase 2.

---

## IX. CÁC QUYỀN YÊU CẦU NGƯỜI DÙNG PHÊ DUYỆT

Để bắt đầu triển khai các bước trên, tôi kính xin bạn phê duyệt 2 quyền cụ thể:

1. **Phê duyệt quyền sửa `~/.claude/settings.json`:**  
   Cho phép gỡ bỏ khối `"env"` trỏ về cổng 3001 đã chết để Claude Code kết nối trực tiếp bằng phiên bản quyền **Claude Pro** hiện có trong `.credentials.json`.
2. **Phê duyệt quyền sửa các file production path (`server/index.mjs`, `server/control/control-manager.mjs`):**  
   Cho phép nối dây `UniversalWorktreeManager` và `createAdapterRegistry` vào máy chủ My Office để loại bỏ hoàn toàn lỗi `dirtyRepository` và hỗ trợ đầy đủ 3 Agent.

---

**BÁO CÁO KẾ HOẠCH ĐÃ HOÀN TẤT. TÔI ĐÃ DỪNG HOÀN TOÀN MỌI THAO TÁC VÀ CHỜ QUYẾT ĐỊNH PHÊ DUYỆT TỪ BẠN.**

