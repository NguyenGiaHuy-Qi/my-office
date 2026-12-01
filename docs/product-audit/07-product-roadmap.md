# LỘ TRÌNH PHÁT TRIỂN SẢN PHẨM (PRODUCT ROADMAP)
## Document 07: Development Priorities & Evolution Plan

---

### MỨC P0: CRITICAL GAPS (BẮT BUỘC HOÀN THIỆN SAU OPERATIONAL TRIAL)

1. **Merge Phase 6 & 6.1 vào nhánh chính `main`:**
   - Triển khai merge an toàn nhánh `phase-6-audit-cleanup-ui` vào `main` sau khi kết thúc chu kỳ 7 ngày của Operational Trial.
   - Thống nhất toàn bộ tài nguyên tĩnh và build của Next.js về một cổng chuẩn duy nhất.
2. **Khắc phục Interactive stdin / PTY Shell:**
   - Bổ sung thư viện `node-pty` hoặc tích hợp web terminal `xterm.js` để người dùng có thể gõ phím tương tác trực tiếp với các lệnh CLI cần nhập liệu thủ công trong terminal drawer.
3. **Hoàn thiện cơ chế Dynamic Port Allocation & Graceful Fallback:**
   - Ngăn chặn triệt để tình trạng lệch cache giữa in-memory Next.js server và build trên đĩa khi triển khai cập nhật nóng.

---

### MỨC P1: CẦN HOÀN THIỆN SỚM (ENHANCEMENT & STABILITY)

1. **Trình biên tập đồ thị DAG trực quan (Visual Flow/DAG Composer):**
   - Tích hợp thư viện dạng React Flow / React Flow Renderer vào tab "New Master Task" để người dùng có thể kéo thả các subtask và nối dây phụ thuộc trực quan thay vì gõ text.
2. **Engine phân rã mục tiêu thông minh bằng LLM (LLM-Assisted Task Planner):**
   - Kết nối trực tiếp với Gemini API / Claude API để khi người dùng nhập một mục tiêu tự nhiên, AI sẽ tự động đọc cây thư mục dự án và đề xuất một đồ thị Subtask tối ưu.
3. **Hoàn thiện UI bảng phân quyền chi tiết Tool Permission Matrix:**
   - Cho phép người dùng tick chọn cụ thể Agent nào được phép gọi Tool nào trên giao diện AI Tools Drawer.

---

### MỨC P2: CẢI THIỆN TRẢI NGHIỆM & HIỆU SUẤT (UX & PERFORMANCE)

1. **Hỗ trợ chạy Agent trong Docker Sandbox / Dev Containers:**
   - Đóng gói môi trường thực thi của Agent vào Docker container cục bộ để cách ly hoàn toàn với hệ điều hành máy chủ, cho phép nới lỏng giới hạn cấp độ tự trị (`autonomous`) mà không lo ngại nguy cơ hỏng máy.
2. **Tối ưu hóa hiệu năng 3D Three.js:**
   - Tự động hạ frame rate (giảm fps xuống 15-30) khi người dùng chuyển sang tab khác hoặc khi không có tương tác chuột để tiết kiệm pin máy tính xách tay và GPU.
3. **Mở rộng giao diện di động (Mobile PWA & Push Notifications):**
   - Cung cấp ứng dụng PWA hoàn chỉnh với Web Push Notifications để lập trình viên có thể nhận thông báo phê duyệt lệnh ngay cả khi đang rời xa bàn làm việc.

---

### MỨC P3: TÍNH NĂNG NÂNG CAO TƯƠNG LAI (FUTURE EXPANSION)

1. **Cloud Multi-Tenant & Team Collaboration:**
   - Mở rộng hỗ trợ nhiều thành viên trong một team cùng truy cập vào một không gian văn phòng 3D chung, chia sẻ chung các agent và cùng giám sát tiến độ dự án.
2. **Chợ công cụ & Agent Marketplace (Registry Plugins):**
   - Cho phép cộng đồng đóng góp và chia sẻ các Agent profiles, công cụ MCP servers và kịch bản phân rã task DAG thông qua giao diện một cú nhấp chuột (1-click install).

