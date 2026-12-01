# ĐÁNH GIÁ BẢO MẬT & RANH GIỚI HỆ THỐNG (SECURITY REVIEW)
## Security Posture, Sandboxing & Project Isolation Audit

---

### 1. KIỂM ĐỊNH RANH GIỚI BẢO MẬT MẠNG & API

1. **Ràng buộc Loopback (127.0.0.1 Binding):**
   * Mặc định, cả máy chủ chính (port 4310) và máy chủ Web UI (port 4311) đều chỉ lắng nghe trên địa chỉ loopback cục bộ: `127.0.0.1`.
   * Cổng mạng không mở ra mạng ngoài (LAN / Internet) trừ khi người dùng chủ động truyền cờ `--lan`.
2. **Cơ chế kiểm soát truy cập (Access Control & Origin Guard):**
   * Các endpoint điều khiển và quản trị (`/api/control/*`, `/api/tasks/*`, `/api/trial-monitor/*`) đều bắt buộc xác thực:
     - `isLoopback(req)`: Từ chối mọi request không xuất phát từ chính máy tính.
     - `sameOriginOf(req)`: Ngăn chặn tấn công Cross-Site Request Forgery (CSRF) từ trình duyệt.
3. **Bảo vệ tính toàn vẹn của Operational Trial:**
   * Trên cổng Web UI (port 4311), các phương thức HTTP gây biến đổi (POST, PUT, DELETE) gửi tới `/api/trial-monitor` bị **chặn đứng ở tầng gateway (HTTP 403)**, đảm bảo người dùng hoặc script ngoài không thể can thiệp làm sai lệch dữ liệu thử nghiệm 7 ngày.

---

### 2. RANH GIỚI CÔ LẬP GIỮA CÁC DỰ ÁN (PROJECT ISOLATION)

* **Ba dự án độc lập:**
  1. `My Office`: `D:\somehting code\my-office`
  2. `XUONGPHIM`: `D:\somehting code\xuongphim`
  3. `AI Video Tool`: `D:\videoaitool`
* **Xác minh mã nguồn:**
  - My Office không nhập (import) trực tiếp mã nguồn nội bộ của XUONGPHIM hay AI Video Tool.
  - Tích hợp giữa các dự án chỉ diễn ra thông qua giao thức tiêu chuẩn (giao tiếp dòng lệnh CLI hoặc API độc lập), tuân thủ tuyệt đối quy tắc phân chia quyền hạn.
  - Không có tiến trình nào của My Office chiếm quyền vòng đời (kill hoặc ép khởi động) của hai dự án còn lại.
