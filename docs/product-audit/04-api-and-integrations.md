# DANH MỤC TOÀN BỘ API VÀ CÁC TÍCH HỢP HỆ THỐNG
## Document 04: API Endpoints & External Integrations Inventory

Codebase My Office hiện chứa hơn **146 API endpoints** được chia theo từng module chức năng:

---

### 1. PHÂN HỆ AGENT CONTROL CENTER (`/api/control/*`)

| Method | Endpoint | Chức năng | Body / Params | Phân quyền |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/control/agents` | Danh sách agent, phiên bản, binary, trạng thái kết nối | Query `filter` (`verified`, `available`) | Loopback / Auth |
| `GET` | `/api/control/sessions` | Danh sách các session active và idle | Không có | Loopback / Auth |
| `POST` | `/api/control/dispatch` | Điều phối một tác vụ agent đơn lẻ | `{ agentId, prompt, workingDirectory }` | Loopback / Auth |
| `GET` | `/api/control/executions` | Lịch sử thực thi các tác vụ agent | Query `limit`, `offset` | Loopback / Auth |

---

### 2. PHÂN HỆ MULTI-AGENT ORCHESTRATION (`/api/orchestration/*`)

| Method | Endpoint | Chức năng | Body / Params | Phân quyền |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/orchestration/submit` | Tạo mới một Master Task với cấu trúc DAG | `{ title, description, subtasks: [...] }` | Loopback / Auth |
| `GET` | `/api/orchestration/tasks` | Danh sách Master Tasks và trạng thái chi tiết | Query `status`, `limit` | Loopback / Auth |
| `GET` | `/api/orchestration/tasks/:id` | Xem chi tiết 1 Master Task, đồ thị subtask và artifacts | URL parameter `id` | Loopback / Auth |
| `POST` | `/api/orchestration/tasks/:id/cancel` | Hủy bỏ một Master Task đang chạy | URL parameter `id` | Loopback / Auth |
| `POST` | `/api/orchestration/plan` | Tự động phân tích và sinh kế hoạch DAG từ prompt | `{ prompt, context }` | Loopback / Auth |
| `GET` | `/api/orchestration/capabilities` | Danh sách năng lực hệ thống so khớp | Không có | Loopback / Auth |
| `POST` | `/api/orchestration/match` | So khớp Agent tối ưu cho một subtask cụ thể | `{ requirements: [...] }` | Loopback / Auth |

---

### 3. PHÂN HỆ AUTONOMOUS OPERATIONS (`/api/autonomous/*`)

| Method | Endpoint | Chức năng | Body / Params | Phân quyền |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/autonomous/status` | Xem trạng thái tự trị, cấp độ hiện tại, trần ngân sách | Không có | Loopback / Auth |
| `POST` | `/api/autonomous/set-level` | Đổi cấp độ tự trị (`readonly`, `assisted`, `supervised`, `autonomous`) | `{ level: string }` | Loopback / Same-Origin |
| `GET` | `/api/autonomous/budget` | Xem chi tiết sử dụng ngân sách USD, số subtask | Không có | Loopback / Auth |
| `POST` | `/api/autonomous/budget/update` | Cập nhật trần ngân sách cho phép | `{ maxCostUsd, maxSubtasks, maxExecutions }` | Loopback / Same-Origin |
| `POST` | `/api/autonomous/emergency-stop` | Kích hoạt dừng khẩn cấp (Halt all) | `{ reason: string }` | Loopback / Same-Origin |
| `POST` | `/api/autonomous/emergency-stop/reset` | Khôi phục hoạt động sau dừng khẩn cấp | `{ resetToken: string }` | Loopback / Same-Origin |
| `GET` | `/api/autonomous/approvals` | Danh sách các hành động đang chờ con người duyệt | Không có | Loopback / Auth |
| `POST` | `/api/autonomous/approvals/:id/decide` | Quyết định duyệt hoặc từ chối hành động | `{ decision: 'approve' \| 'deny' }` | Loopback / Same-Origin |
| `GET` | `/api/autonomous/audit` | Xem nhật ký kiểm toán hành vi tự trị | Query `limit`, `since` | Loopback / Auth |

---

### 4. PHÂN HỆ RELIABILITY & DISASTER RECOVERY (`/api/reliability/*`)

| Method | Endpoint | Chức năng | Body / Params | Phân quyền |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/reliability/health` | Kiểm tra sức khỏe toàn diện các subsystem | Không có | Public / Loopback |
| `GET` | `/api/reliability/metrics` | Đo lường hiệu năng, latency, uptime, process count | Không có | Loopback / Auth |
| `GET` | `/api/reliability/journal` | Đọc thông số và bản ghi WAL journal mới nhất | Query `limit` | Loopback / Auth |
| `GET` | `/api/reliability/processes` | Danh sách tiến trình đang được Process Supervisor quản lý | Không có | Loopback / Auth |
| `POST` | `/api/reliability/processes/:id/terminate` | Ép dừng an toàn một tiến trình theo ID | URL parameter `id` | Loopback / Same-Origin |
| `POST` | `/api/reliability/reconcile` | Kích hoạt chu kỳ đối soát trạng thái tức thì | Không có | Loopback / Same-Origin |
| `GET` | `/api/reliability/reconcile/report` | Báo cáo kết quả đợt đối soát gần nhất | Không có | Loopback / Auth |
| `GET` | `/api/reliability/backups` | Danh sách các bản snapshot sao lưu thảm họa | Không có | Loopback / Auth |
| `POST` | `/api/reliability/backups/create` | Tạo một bản sao lưu đa kho dữ liệu mới | `{ label: string }` | Loopback / Same-Origin |
| `POST` | `/api/reliability/backups/:id/verify` | Kiểm tra tính toàn vẹn chữ ký hash của bản backup | URL parameter `id` | Loopback / Auth |

---

### 5. PHÂN HỆ OPERATIONAL TRIAL (`/api/trial-monitor/*`)

*Tất cả endpoint dưới đây tuân thủ nghiêm ngặt chuẩn Read-Only (chặn mọi hành vi thay đổi từ xa):*

| Method | Endpoint | Chức năng | Body / Params | Phân quyền |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/trial-monitor/status` | Tình trạng Trial 7 ngày, uptime, epoch, số snapshot | Không có | Loopback / Auth |
| `GET` | `/api/trial-monitor/snapshots` | Danh sách các mẫu telemetry thu thập mỗi phút | Query `limit` | Loopback / Auth |
| `GET` | `/api/trial-monitor/alerts` | Danh sách cảnh báo dị thường (SEV 1-4) | Không có | Loopback / Auth |
| `GET` | `/api/trial-monitor/gaps` | Lịch sử các khoảng trống mất tín hiệu telemetry (nếu có) | Không có | Loopback / Auth |
| `GET` | `/api/trial-monitor/reports/daily` | Danh sách báo cáo vận hành ngày | Không có | Loopback / Auth |
| `GET` | `/api/trial-monitor/reports/:name` | Đọc nội dung chi tiết 1 báo cáo ngày (`day-XX.md`) | URL parameter `name` | Loopback / Auth |
| `GET` | `/api/trial-monitor/reports/final` | Đọc bản đánh giá tổng kết thử nghiệm 7 ngày | Không có | Loopback / Auth |

---

### 6. CÁC TÍCH HỢP BÊN NGOÀI (EXTERNAL INTEGRATIONS)

1. **Claude Code CLI:** Tích hợp trực tiếp qua các hook trong `~/.claude/` và giao thức command-line.
2. **Codex CLI / Codex App:** Tích hợp qua REST `/codex-app-event` và runner process `server/codex-runs.mjs`.
3. **Google Antigravity:** Tích hợp quan sát thụ động qua việc quét session files và task aggregator.
4. **Cloudflare Quick Tunnel:** Tích hợp tùy chọn `cloudflared` tạo tunnel HTTPS cho phép quản lý từ điện thoại.
5. **Windows Task Scheduler:** Tích hợp watchdog kiểm tra liveness định kỳ phục vụ vận hành không người giám sát.

