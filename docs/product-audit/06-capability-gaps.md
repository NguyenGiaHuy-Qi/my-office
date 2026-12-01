# NHỮNG GÌ MY OFFICE CHƯA LÀM ĐƯỢC VÀ CÁC GIỚI HẠN
## Document 06: Capability Gaps, Technical Debt & Known Limitations

Báo cáo này liệt kê trung thực và đầy đủ các giới hạn hiện tại của My Office nhằm định hướng phát triển thực tế, không che giấu khuyết điểm.

---

### 1. NHỮNG TÍNH NĂNG NGƯỜI DÙNG KỲ VỌNG NHƯNG CHƯA CÓ HOẶC CÒN THỦ CÔNG

1. **Chưa có Trình soạn thảo DAG trực quan (Visual Drag-and-Drop DAG Editor):**
   - *Hiện trạng:* Người dùng phải nhập danh sách Subtask và mảng `dependencies: ["subtask-1"]` bằng form văn bản hoặc JSON. Chưa có công cụ kéo thả trực quan các node đồ thị để nối dây phụ thuộc.
2. **Chưa có Terminal tương tác 2 chiều (Interactive PTY / xterm.js):**
   - *Hiện trạng:* My Office bắt `stdout`/`stderr` qua pipe của tiến trình con và hiển thị dạng log một chiều. Người dùng không thể gõ phím tương tác trực tiếp (`stdin`) với các lệnh đòi hỏi interactive prompt (ví dụ: `git rebase -i` hoặc prompt hỏi `y/n` trong terminal) mà phải thông qua cơ chế phê duyệt Permission/Hook của My Office.
3. **Chưa hỗ trợ Cloud Multi-Tenant (Đa người dùng qua Internet):**
   - *Hiện trạng:* My Office là giải pháp **Local-First** phục vụ một lập trình viên trên một máy tính cá nhân. Chưa có hệ thống tài khoản người dùng nhiều cấp độ, đăng nhập SSO hoặc quản trị phân quyền cho team lớn qua Cloud.
4. **Phân rã mục tiêu tự động (AI Auto-Decomposition) còn phụ thuộc Template:**
   - *Hiện trạng:* Endpoint `/api/orchestration/plan` sử dụng bộ sinh kế hoạch heuristic / template dựa trên pattern. Chưa tích hợp một LLM planner cấp cao để tự động phân tích repo và tự sinh ra đồ thị DAG tối ưu 100% không cần can thiệp.

---

### 2. GIỚI HẠN TÍCH HỢP VỚI CÁC AGENT BÊN NGOÀI

1. **Giới hạn với Google Antigravity:**
   - Antigravity chạy khép kín trong tiến trình của IDE, không cung cấp API hai chiều trực tiếp cho My Office.
   - My Office chỉ theo dõi Antigravity ở mức quan sát thô (*coarse observation*) qua file log, không thể trực tiếp ra lệnh bắt đầu, tạm dừng hay truyền tham số cho Antigravity như đã làm được với Claude Code và Codex CLI.
2. **Giới hạn với Claude Code CLI:**
   - Phụ thuộc hoàn toàn vào các hook trong `~/.claude/` và trạng thái auth sẵn có của người dùng trên máy. Nếu Claude Code hết token hoặc bị khóa tài khoản Anthropic, My Office chỉ có thể báo lỗi hoặc giữ lệnh chứ không thể tự động đổi API key từ xa nếu không được cấu hình trước.

---

### 3. GIỚI HẠN VỀ KHẢ NĂNG MỞ RỘNG (SCALABILITY & CONCURRENCY)

1. **Giới hạn chạy song song cục bộ (Local Concurrency Bottleneck):**
   - Vì các agent đều là tiến trình CLI chạy trên máy tính cục bộ, việc chạy đồng thời nhiều agent sẽ ngốn CPU, RAM và IO đĩa. My Office hiện phải đặt trần cứng:
     - `maxConcurrentSubtasks = 3`
     - Trần chi phí an toàn mặc định = `$1.00 USD`
   - Chưa hỗ trợ cơ chế offload việc thực thi sang worker từ xa hoặc Docker containers phân tán trên cụm máy chủ.

---

### 4. NHỮNG TÍNH NĂNG MỚI DỪNG Ở MỨC UI HOẶC CONFIG

1. **OmniRoute UI Management:** Đã có cấu hình chuyển hướng model cục bộ nhưng chưa có giao diện trên UI để bật/tắt hoặc điều chỉnh trọng số cân bằng tải model.
2. **Bảng phân quyền chi tiết Tool Permission Registry:** Code backend đã sẵn sàng nhưng giao diện Tools Drawer mới chỉ cho phép xem và bật/tắt công cụ cơ bản, chưa có giao diện cấp quyền chi tiết từng hàm cho từng agent.

