# PHÂN TÍCH TẬP TRUNG: Ổ ĐĨA & KHÔNG GIAN LƯU TRỮ
## Disk Space, I/O Intensity & Storage Health Analysis

**Thời điểm kiểm tra:** 14/11/2026 — 17:15:00+07:00

---

### 1. BẢNG HIỆN TRẠNG PHÂN VÙNG Ổ ĐĨA

| Ổ đĩa | Loại ổ | Định dạng | Tổng dung lượng | Còn trống (Free) | Tỷ lệ trống (%) | Mức độ cảnh báo |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **C:** | Windows-SSD | NTFS | 174.7 GB | **8.9 GB** | **5.1%** | 🔴 **CRITICAL** (Nguy cơ nghẽn SSD) |
| **D:** | DATA | NTFS | 300.0 GB | **22.3 GB** | **7.4%** | 🟡 **WARNING** (Cần giải phóng dung lượng) |

> ⚠️ **CẢNH BÁO AN TOÀN LAPTOP (SSD WEAR & STABILITY):**
> * Ổ **C:** chỉ còn **8.9 GB**. Khi ổ hệ thống dưới 10% (đặc biệt dưới 10 GB), Windows không đủ không gian mở rộng tệp hoán đổi ảo (`pagefile.sys`) khi RAM cạn kiệt, đồng thời cơ chế Garbage Collection / Trim của ổ SSD bị suy giảm nghiêm trọng, dẫn đến nguy cơ ghi khuếch đại (Write Amplification) làm giảm tuổi thọ chip nhớ NAND Flash của SSD.

---

### 2. PHÂN TÍCH CHI PHÍ DUNG LƯỢNG CỦA MY OFFICE (`D:\somehting code\my-office`)

Tổng dung lượng thư mục My Office: **~1.51 GB** (Chiếm ~0.5% ổ D).

| Thư mục / Thành phần | Dung lượng (MB) | Mục đích sử dụng | Đánh giá rủi ro |
| :--- | :---: | :--- | :--- |
| **`.next-ui`** | 605.33 MB | Thư mục build độc lập phục vụ Web UI Phase 6 (Port 4311) | An toàn, không phình to |
| **`node_modules`** | 451.77 MB | Dependencies mã nguồn | Tĩnh, không tăng thêm |
| **`.next`** | 306.08 MB | Bản build Next.js gốc của phiên bản trước | Tĩnh |
| **`.next-e2e`** | 91.87 MB | Artifact kiểm thử tự động Playwright | Tĩnh |
| **`data/`** | 43.52 MB | Dữ liệu trạng thái, WAL và Operational Trial | Tăng chậm theo chu kỳ |
| **`.git/`** | 43.44 MB | Lịch sử commit Git | Tăng theo commit |
| **Khác (docs, src, tests...)** | ~30.00 MB | Mã nguồn và tài liệu | Tĩnh |

---

### 3. ĐÁNH GIÁ CƯỜNG ĐỘ GHI Ổ ĐĨA (WRITE INTENSITY & SSD LIFESPAN)

* **Tần suất ghi tệp trạng thái Trial:**
  - `data/trial-monitor/trial-state.json` (~6.19 MB): Được ghi định kỳ 60 giây/lần theo cơ chế **Atomic Write** (ghi vào tệp tạm `.tmp` rồi gọi `fs.renameSync`). Cơ chế này đảm bảo dữ liệu không bị hỏng nếu laptop mất điện đột ngột.
  - Tổng lượng dữ liệu ghi mỗi giờ: ~370 MB/giờ. Đây là mức ghi hoàn toàn bình thường, không gây hại cho ổ cứng SSD hiện đại (có chỉ số TBW hàng trăm Terabytes).
* **Nhật ký sự cố & WAL:**
  - `data/replay/2026-11-XX.jsonl`: Tăng trung bình **~1.8 MB / ngày**.
  - `data/trial-monitor/server-startup.log`: **49.38 KB** (Tăng vài dòng mỗi chu kỳ khởi động).
  - `data/trial-monitor/watchdog-incidents.log`: **133.17 KB**.
* **Kết luận I/O:** My Office **KHÔNG ghi đĩa không kiểm soát**, không tạo vòng lặp ghi log vô tận.
