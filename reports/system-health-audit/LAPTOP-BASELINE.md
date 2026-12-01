# BÁO CÁO CẤU HÌNH VÀ CHỈ SỐ NỀN PHẦN CỨNG LAPTOP
## Hardware Baseline & Operating System Environment Audit

**Thời điểm kiểm tra:** 14/11/2026 — 17:15:00+07:00  
**Hệ điều hành:** Microsoft Windows 11 Home Single Language (Build 26200, 64-bit)  
**Thiết bị:** Lenovo Laptop Model 83GS (Lenovo LOQ Series)  
**Phương pháp thu thập:** Windows CIM/WMI Native APIs, `nvidia-smi`, `Win32_Processor`, `Win32_OperatingSystem`.

---

### 1. THÔNG SỐ PHẦN CỨNG TỔNG QUAN

| Thành phần | Thông số kỹ thuật chi tiết | Nhận định kỹ thuật |
| :--- | :--- | :--- |
| **CPU** | 12th Gen Intel Core i5-12450HX | 8 Cores (4 Performance + 4 Efficient), 12 Threads, Base 2.40 GHz, Max Turbo 4.40 GHz. |
| **RAM vật lý** | 19.71 GB (~20 GB DDR5/DDR4) | Cấu hình RAM mở rộng (e.g. 16GB + 4GB hoặc 16GB + 8GB chia sẻ VRAM). |
| **RAM khả dụng** | **1.05 GB** (Tự do: ~5.3%) | ⚠️ **CỰC KỲ THẤP**: Mức sử dụng hiện tại lên tới **94.7% (18.66 GB đã dùng)**. |
| **iGPU** | Intel UHD Graphics Family | Driver 32.0.101.7026, VRAM chia sẻ 2.00 GB. |
| **dGPU** | NVIDIA GeForce RTX 3050 6GB Laptop GPU | Driver 32.0.16.1062, VRAM chuyên dụng: 6144 MiB (6 GB GDDR6). |
| **Ổ đĩa C (SSD)**| Windows-SSD (NTFS) | Tổng: 174.7 GB — Còn trống: **8.9 GB (5.1%)** ⚠️ **NGUY HIỂM**. |
| **Ổ đĩa D (DATA)**| DATA (NTFS) | Tổng: 300.0 GB — Còn trống: **22.3 GB (7.4%)** ⚠️ **CẦN CHÚ Ý**. |

---

### 2. CHỈ SỐ MÔI TRƯỜNG VÀ NĂNG LƯỢNG

* **Nhiệt độ dGPU (NVIDIA RTX 3050):** **60°C** (P8 Idle / Desktop multi-window state).
* **Công suất dGPU:** **7W / 80W** (Rất an toàn, mức tiêu thụ điện nhàn rỗi chuẩn).
* **Nhiệt độ vỏ/cảm biến ACPI (`TZ00`):** **27.8°C** (Cảm biến nhiệt độ bề mặt vỏ máy mát mẻ).
* **Mức độ tiêu thụ VRAM:** **2190 MiB / 6144 MiB (35.6%)** — do các ứng dụng đồ họa/Electron (Edge, Discord, ChatGPT, Claude, League Client, Lively Wallpaper) chia sẻ bộ nhớ đồ họa.

---

### 3. ĐÁNH GIÁ ÁP LỰC HỆ THỐNG NỀN (BASELINE STRESS FACTORS)

Trước khi đánh giá riêng phần mềm My Office, cần lưu ý laptop đang chịu **áp lực nền rất lớn độc lập với My Office**:
1. **Bộ nhớ RAM đã chạm ngưỡng cạn kiệt (94.7%):**
   * Các ứng dụng chiếm RAM lớn nhất ngoài My Office:
     - Nhóm Riot Games (`LeagueClient`, `RiotClientServices`, `LeagueClientUxRender`, `vgc` Vanguard): chiếm **~2.7 GB RAM**.
     - Trình duyệt Microsoft Edge (nhiều tab): chiếm **~2.5 GB RAM**.
     - Máy chủ Microsoft SQL Server (`sqlservr.exe`): chiếm **~131 MB RAM** và tích lũy CPU cao.
     - Trình giả lập/ứng dụng video (`douyin.exe` 2 tiến trình): chiếm **~270 MB RAM**.
2. **Dung lượng ổ đĩa C còn dưới 10 GB (8.9 GB / 5.1%):**
   * Khi dung lượng ổ C xuống dưới 10 GB, cơ chế ảo hóa bộ nhớ Windows (Pagefile `pagefile.sys`, Swapfile `swapfile.sys`) bị bóp nghẹt, dễ gây hiện tượng *Thrashing* (hệ thống liên tục swap RAM ra ổ cứng gây đơ máy).
