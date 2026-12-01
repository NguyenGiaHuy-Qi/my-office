# KẾ HOẠCH TỐI ƯU HÓA HỆ THỐNG PHÂN CẤP (OPTIMIZATION PLAN)
## Prioritized Remediation & Performance Engineering Roadmap

Kế hoạch được phân loại nghiêm ngặt theo 3 cấp độ ưu tiên (**P0 — Safety, P1 — Stability, P2 — Performance**).  
Mỗi đề xuất đều đi kèm phân tích rủi ro, phương án rollback và cam kết bảo vệ dữ liệu Operational Trial:

---

### P0 — SAFETY (AN TOÀN PHẦN CỨNG & DỮ LIỆU LAPTOP)

#### 1. Đề xuất P0-1: Giải phóng không gian ổ C dưới ngưỡng an toàn 10 GB
* **Vấn đề:** Ổ `C:\` chỉ còn trống **8.9 GB (5.1%)**.
* **Bằng chứng:** WMI LogicalDisk: `Size = 174.7 GB, Free = 8.9 GB`.
* **Tác động:** Giảm tuổi thọ chip nhớ SSD do thiếu không gian Wear Leveling / Trim; nguy cơ treo máy khi Windows nén RAM (Memory Compression) và ghi Pagefile.
* **Rủi ro:** Cực thấp nếu chỉ dọn dẹp các tệp tạm (Windows Update cleanup, Crash dumps, Temp).
* **Cách thực hiện:** Chạy công cụ Disk Cleanup của Windows (`cleanmgr.exe`) hoặc xóa an toàn tệp log cũ.
* **Rollback:** Không cần rollback đối với tệp rác.
* **Kiểm chứng:** Lệnh `Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"` đạt dung lượng trống `> 15 GB`.

#### 2. Đề xuất P0-2: Giảm áp lực bộ nhớ RAM đang ở mức nguy cấp (94.7%)
* **Vấn đề:** RAM khả dụng của máy chỉ còn **1.05 GB**.
* **Bằng chứng:** Tiến trình `LeagueClient.exe` (1.1 GB), `vgc.exe` (781 MB), `RiotClientServices.exe` (456 MB) đang chiếm gần **2.7 GB RAM**.
* **Tác động:** Khiến máy tính thường xuyên phải dùng bộ nhớ ảo (Pagefile) trên ổ SSD đang bị đầy.
* **Rủi ro:** Không có rủi ro đối với My Office.
* **Cách thực hiện:** Tắt ứng dụng client game khi không chơi để nhường RAM cho các công cụ AI và lập trình.
* **Rollback:** Mở lại game khi có nhu cầu.
* **Kiểm chứng:** RAM khả dụng đạt mức an toàn `> 3.5 GB`.

---

### P1 — STABILITY (ĐỘ ỔN ĐỊNH & LIÊN TỤC CỦA OPERATIONAL TRIAL)

#### 1. Đề xuất P1-1: Duy trì Launcher ẩn VBScript cho Watchdog & Monitor (Đã thực hiện)
* **Vấn đề:** Task Scheduler gọi trực tiếp `powershell.exe -WindowStyle Hidden` làm nhấp nháy cửa sổ console mỗi 3 phút.
* **Bằng chứng:** Bắt được tiến trình `conhost.exe` / `OpenConsole.exe` tại `LIVE-CONSOLE-CAPTURE.log`.
* **Tác động:** Gây khó chịu cho người dùng, làm gián đoạn tập trung trên màn hình desktop.
* **Rủi ro:** Zero rủi ro đối với dữ liệu thử nghiệm.
* **Cách khắc phục:** Đã bọc launcher `wscript.exe` với Window Style `0` (`SW_HIDE`).
* **Rollback:** Có sẵn tệp sao lưu XML `MyOfficeTrialWatchdog.backup.xml` và `MyOfficeTrialMonitor.backup.xml`.
* **Kiểm chứng:** Cả 2 task đều chạy ngầm hoàn toàn và ghi nhận `LastTaskResult: 0`.

---

### P2 — PERFORMANCE (TỐI ƯU HIỆU NĂNG & TIẾT KIỆM NĂNG LƯỢNG)

#### 1. Đề xuất P2-1: Giãn chu kỳ quét tiến trình WMI trong `server/platform/win32.mjs`
* **Vấn đề:** Hàm `read()` gọi `powershell.exe` mỗi **15 giây** để lấy danh sách tiến trình máy tính.
* **Bằng chứng:** `server/system.mjs` dòng 571: `setInterval(tick, 15000)`.
* **Tác động:** Tạo ra xung CPU nhỏ 4 lần mỗi phút, ngăn CPU chuyển về trạng thái ngủ sâu (C-State) khi dùng pin.
* **Rủi ro:** Cần đảm bảo thanh trạng thái "Machine Panel" vẫn cập nhật mượt mà khi người dùng mở xem.
* **Cách khắc phục:** Giãn chu kỳ quét nền khi nhàn rỗi lên **30 giây**, và chỉ tăng tốc 5 giây khi người dùng đang mở tab Machine.
* **Rollback:** Khôi phục tham số 15000ms.
* **Kiểm chứng:** Đo đếm tần suất khởi tạo tiến trình con của Node.js giảm 50%.

#### 2. Đề xuất P2-2: Thu dọn thư mục build kép sau khi kết thúc 7-Day Trial
* **Vấn đề:** Hiện tại tồn tại song song cả `.next` (306 MB) và `.next-ui` (605 MB).
* **Bằng chứng:** Chiếm tổng cộng gần 1 GB trên ổ D.
* **Tác động:** Tốn dung lượng ổ đĩa.
* **Kế hoạch:** Sau khi hoàn thành 7 ngày thử nghiệm vận hành, merge nhánh `phase-6-audit-cleanup-ui` vào nhánh chính và chỉ giữ một thư mục build chuẩn `.next`.
