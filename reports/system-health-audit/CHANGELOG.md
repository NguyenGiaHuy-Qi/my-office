# NHẬT KÝ THAY ĐỔI & KIỂM TRA HỆ THỐNG (CHANGELOG)
## System Health Audit & Configuration Activity Log

---

### [2026-11-14 17:15:00+07:00] — GIAI ĐOẠN 1: CUỘC KIỂM TRA CHỈ ĐỌC (READ-ONLY AUDIT)
* **Phạm vi:** Toàn bộ phần cứng laptop Lenovo LOQ 83GS và phần mềm My Office.
* **Các hoạt động đã thực hiện:**
  1. Kiểm tra tải CPU, RAM, GPU qua WMI và `nvidia-smi` (Không chạy benchmark, không stress test).
  2. Đo đạc dung lượng các phân vùng ổ đĩa `C:\` và `D:\`.
  3. Phân tích 367 tiến trình đang chạy, lập bảng đối chiếu tiêu thụ tài nguyên.
  4. Đọc cảm biến nhiệt độ GPU (60°C) và ACPI Thermal Zone (27.8°C).
  5. Đánh giá tính toàn vẹn của Operational Trial (giữ nguyên vẹn 100% dữ liệu trial, snapshots, collectionCount).
  6. Xuất bản 10 tài liệu phân tích kỹ thuật tại `D:\somehting code\my-office\reports\system-health-audit\`.
* **Thay đổi mã nguồn:** **0 (Không thay đổi mã nguồn trong đợt kiểm tra chỉ đọc này).**

---

### [2026-11-14 02:25:00+07:00] — GIAI ĐOẠN TRƯỚC: XỬ LÝ NHẤP NHÁY CỬA SỔ CONSOLE
* **Nội dung:**
  1. Tạo launcher ẩn `scripts/watchdog-hidden.vbs` và `scripts/start-unattended-hidden.vbs`.
  2. Bọc Action của Scheduled Task `MyOfficeTrialMonitor` và `MyOfficeTrialWatchdog` qua `wscript.exe` với Window Style = 0 (`SW_HIDE`).
  3. Loại bỏ `Write-Host` có màu và lệnh `Beep` trong `watchdog-trial-monitor.ps1`.
  4. Kiểm tra cú pháp PowerShell: 0 lỗi cú pháp. Cả 2 tác vụ chạy ngầm hoàn toàn và trả về `LastTaskResult: 0`.
