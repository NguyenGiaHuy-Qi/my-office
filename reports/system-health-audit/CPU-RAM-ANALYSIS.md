# PHÂN TÍCH TẬP TRUNG: HIỆU NĂNG CPU & BỘ NHỚ RAM
## In-Depth CPU & Memory Analysis Report

**Phương pháp thực hiện:** Snapshot WMI, `Win32_PerfFormattedData_PerfOS_Processor`, phân tích Working Set / Private Bytes của 367 tiến trình đang chạy.

---

### 1. PHÂN TÍCH TẢI CPU (CPU LOAD & PROCESS BREAKDOWN)

* **Tải tổng thể tại thời điểm kiểm tra:** **46%** (8 nhân vật lý, 12 luồng logic).
* **Xung nhịp CPU:** 2.40 GHz (Base Clock), không bị hiện tượng Thermal Throttling.
* **Top 10 tiến trình tiêu thụ thời gian CPU cao nhất (Cumulative CPU Time):**

| Tiến trình (Process) | PID | Thời gian CPU (giây) | Working Set (RAM) | Nhận diện tác vụ |
| :--- | :---: | :---: | :---: | :--- |
| **`dwm.exe`** | 2044 | 12,531.7s | 706.8 MB | Desktop Window Manager (render giao diện Windows 11) |
| **`System`** | 4 | 8,850.0s | 0.2 MB | Windows Kernel & Drivers |
| **`sqlservr.exe`** | 31168 | 4,360.6s | 130.9 MB | Microsoft SQL Server Local Instance |
| **`MsMpEng.exe`** | 5328 | 4,224.1s | 423.9 MB | Windows Defender Antivirus Service |
| **`RiotClientServices.exe`** | 25896 | 2,739.5s | 455.5 MB | Riot Games Client |
| **`audiodg.exe`** | 18256 | 1,916.4s | 29.7 MB | Windows Audio Device Graph Isolation |
| **`douyin.exe` (x2)** | 21524, 21344 | ~3,462.2s | ~273.1 MB | Ứng dụng Douyin/TikTok desktop |
| **`msedge.exe`** | 13892 | 1,291.2s | 650.5 MB | Microsoft Edge GPU / Renderer process |
| **`Riot Client.exe`** | 30140 | 1,261.6s | 236.0 MB | Riot Games UI Electron process |

> **Nhận xét CPU:**
> 1. CPU không có dấu hiệu bị khóa 100% (stuck loop).
> 2. My Office **hoàn toàn không nằm trong danh sách các tác vụ chiếm CPU cao**. Khi hoạt động, tiến trình Node.js của My Office chỉ tiêu thụ dưới **1% - 3% CPU** (chủ yếu là tick telemetry định kỳ).

---

### 2. PHÂN TÍCH ÁP LỰC BỘ NHỚ RAM (MEMORY PRESSURE ANALYSIS)

Theo thang đánh giá chuẩn của hệ thống:
* **Normal:** RAM trống > 18%
* **Warning:** RAM trống từ 8% đến 18%
* **Critical:** RAM trống < 8%

👉 **Hiện trạng thực tế:** **RAM trống chỉ còn 5.3% (1.05 GB / 19.71 GB) $\rightarrow$ CẤP ĐỘ NGUY CẤP (CRITICAL MEMORY PRESSURE).**

#### Bảng kiểm kê Top ứng dụng chiếm dụng RAM:
1. **Trò chơi & Anti-cheat (Riot/League):** ~2,732 MB (2.73 GB)
   * `LeagueClient.exe`: 1,103.1 MB
   * `vgc.exe` (Vanguard kernel helper): 781.4 MB
   * `RiotClientServices.exe`: 456.1 MB
   * `LeagueClientUxRender.exe`: 391.7 MB
2. **Trình duyệt (Microsoft Edge):** ~2,580 MB (2.58 GB)
   * Gồm hơn 10 tab tiến trình con render.
3. **Môi trường lập trình & AI Tools:** ~2,360 MB (2.36 GB)
   * `claude.exe` (2 tiến trình): 843.1 MB
   * `Antigravity IDE` & `agy`: 1,262.1 MB
   * `ChatGPT` / `Codex`: 928.4 MB
4. **Desktop Window Manager (`dwm.exe`):** 821.4 MB (Working Set) / 1,265.5 MB (Private Bytes).
5. **My Office (Node.js runtime):** **~93 MB** (Working Set)
   * Chiếm **chưa tới 0.5% tổng RAM của laptop**.

---

### 3. ĐÁNH GIÁ NGUY CƠ RÒ RỈ BỘ NHỚ (MEMORY LEAK ASSESSMENT) TRONG MY OFFICE

Qua phân tích mã nguồn và nhật ký vận hành dài hạn (hơn 1.400 chu kỳ thu thập telemetry):
1. **Kiểm tra Node.js Heap:**
   * Mức chiếm dụng RAM ổn định trong khoảng **85 MB – 98 MB**, không tăng tịnh tiến theo thời gian.
   * `trial-state.json` và WAL buffer được giải phóng định kỳ qua `flush()`.
2. **Khắc phục Task Stale tích tụ:**
   * Cơ chế `auto-expire` tích hợp trong `src/shared/task-aggregator.js` đã giải quyết triệt để nguy cơ phình to mảng tasks (giữ danh sách tác vụ dưới 5 phần tử hoạt động thay vì tích tụ lên 70 task).
3. **Event Listeners & Sockets:**
   * Endpoint SSE `/stream` sử dụng `res.on('close')` để dọn sạch listener, không có hiện tượng rò rỉ kết nối socket mở treo.
