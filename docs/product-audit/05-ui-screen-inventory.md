# KIỂM KÊ TOÀN BỘ GIAO DIỆN VÀ MÀN HÌNH NGƯỜI DÙNG
## Document 05: UI Screens, Drawers & Component Inventory

---

## 1. DANH SÁCH MÀN HÌNH VÀ VÙNG HIỂN THỊ CHÍNH (PAGES & CORE PANELS)

| Màn hình / Vùng | Đường dẫn / Component | Vai trò & Khả năng của Người dùng |
| :--- | :--- | :--- |
| **Main 3D / 2D Office** | `/` (`app/page.tsx`, `src/office/main.js`) | Không gian trực quan mô phỏng văn phòng công nghệ. Người dùng có thể quan sát hoạt động của các agent, click vào nhân vật để xem chi tiết, đổi góc nhìn 3D sang 2D Kanban. |
| **Mini Panel** | `/panel` (`app/panel/page.tsx`, `src/panel/main.js`) | Bản giao diện thu gọn cho màn hình phụ hoặc thanh công cụ thanh menu, hiển thị các nút phê duyệt nhanh và danh sách agent hoạt động. |
| **Activity Center** | `src/components/office/ActivityPanel.tsx` | Thanh công cụ bên dưới màn hình hiển thị Activity Feed thời gian thực, 5 thẻ KPI (Tác vụ, Đọc, Sửa, Lệnh, Chi phí) với cơ chế auto-expire sau 15 phút. |
| **TopBar & Header** | `src/components/office/TopBar.tsx` | Thanh điều hướng đỉnh cao chứa đồng hồ, widget đo RAM/CPU máy tính, widget đo hạn mức Plan, các nút mở 5 ngăn kéo Workbench và menu Cài đặt. |

---

## 2. DANH SÁCH CÁC NGĂN KÉO CÔNG VIỆC (WORKBENCH DRAWERS)

Mở từ các nút trên TopBar, trượt ra từ mép phải màn hình dạng rộng (`drawer--workbench`):

### 1. Control Drawer (`#dr-control`)
- **Nút mở:** TopBar nút `Control`
- **Mục đích:** Trung tâm quản lý và thực thi Agent
- **Gồm 4 tab:**
  - `Agents Overview`: Danh sách agent đã xác minh, binary, trạng thái kết nối.
  - `Sessions`: Các phiên làm việc đang chạy, thư mục CWD, tài nguyên RAM.
  - `Task Dispatch`: Form nhập mục tiêu, chọn Provider và dispatch trực tiếp tác vụ.
  - `Executions History`: Bảng lịch sử các lần chạy kèm mã thoát và logs.

### 2. Orchestration Drawer (`#dr-orchestration`)
- **Nút mở:** TopBar nút `Orchestration`
- **Mục đích:** Engine điều phối mục tiêu phức tạp đa tác nhân theo đồ thị DAG
- **Gồm 5 tab:**
  - `Master Tasks`: Danh sách các mục tiêu lớn đang chạy hoặc đã hoàn thành.
  - `New Master Task (DAG)`: Form lập trình mục tiêu, phân rã subtask và khai báo dependencies.
  - `Execution Board`: Bảng Kanban trực quan tiến độ từng subtask theo trạng thái.
  - `Task Detail & Graph`: Xem chi tiết đồ thị phụ thuộc và dữ liệu bàn giao (handoff).
  - `QA & Quality Gates`: Dashboard kiểm định chất lượng, Findings và Remediation.

### 3. Autonomous Operations Drawer (`#dr-autonomous`)
- **Nút mở:** TopBar nút `Autonomous`
- **Mục đích:** Quản lý an toàn, cấp độ tự trị và ngân sách
- **Gồm 4 tab:**
  - `Operations Overview`: Cấp độ tự trị hiện tại (`supervised`), công tắc đổi chế độ.
  - `Approval Queue`: Danh sách các yêu cầu sửa file hoặc chạy lệnh đang chờ con người duyệt.
  - `Budget & Guardrails`: Thiết lập trần ngân sách USD, số subtask tối đa, số execution tối đa.
  - `Audit Trail`: Nhật ký chi tiết mọi hành vi tự trị và quyết định phê duyệt.

### 4. Reliability Drawer (`#dr-reliability`)
- **Nút mở:** TopBar nút `Reliability` (Icon chiếc khiên 🛡️)
- **Mục đích:** Giám sát độ tin cậy, nhật ký WAL và tiến độ 7-Day Trial
- **Gồm 5 tab:**
  - `Live KPI Gauges`: Đo Uptime, Latency p50/p95, số tiến trình con, RAM Heap.
  - `Process Supervisor`: Quản lý danh sách tiến trình nền, kill process an toàn.
  - `Journal WAL`: Xem chuỗi bản ghi tuần tự có chữ ký hash SHA-256.
  - `Disaster Recovery`: Tạo và xác minh các bản snapshot sao lưu toàn bộ dữ liệu.
  - `7-Day Trial Monitor`: Xem chi tiết tiến độ thử nghiệm, số mẫu telemetry, cảnh báo dị thường và tải báo cáo ngày (`day-01.md`).

### 5. AI Tools Drawer (`#dr-tools`)
- **Nút mở:** TopBar nút `AI Tools`
- **Mục đích:** Quản lý kho công cụ, MCP server và phân phối công cụ cho Agent.
- **Nội dung:** Danh mục công cụ, nút cài đặt/gỡ bỏ, kiểm tra phân quyền bảo mật.

---

## 3. DANH SÁCH MODAL VÀ DIALOG BỔ TRỢ

1. **Settings Panel (`#pop-look`):** Tùy chỉnh ngôn ngữ (Tiếng Việt/Tiếng Anh), Theme (Sáng/Tối/Hệ thống), Âm thanh (SFX).
2. **Phone Modal (`#modal-phone`):** Mã QR và liên kết token để kết nối điện thoại thông minh vào mạng LAN hoặc qua Cloudflare Tunnel để duyệt quyền từ xa.
3. **Wrapped Modal (`#modal-wrapped`):** Tóm tắt thống kê hiệu suất làm việc 7 ngày qua của các Agent để chia sẻ.
4. **Toast Notifications (`#toast`):** Các thông báo pop-up tự tắt hiển thị kết quả thao tác (Thành công, Thất bại, Cảnh báo).

