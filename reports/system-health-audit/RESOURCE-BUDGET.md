# ĐỊNH MỨC TÀI NGUYÊN THỰC TẾ CHO MY OFFICE (RESOURCE BUDGET)
## Laptop Tailored Resource Allocation & Threshold Limits

Bảng định mức này được xây dựng dựa trên thông số phần cứng thực tế của laptop Lenovo LOQ (Core i5-12450HX, ~20 GB RAM, 6GB RTX 3050, Ổ C 174.7 GB):

---

### 1. BẢNG PHÂN CẤP ĐỊNH MỨC TÀI NGUYÊN (TIERED BUDGET)

| Chỉ số theo dõi (Metric) | Normal (Bình thường) | Elevated (Tải vừa) | Warning (Cảnh báo) | Critical (Nguy cấp) |
| :--- | :---: | :---: | :---: | :---: |
| **CPU My Office (Node.js)** | `< 2.5%` | `2.5% – 7%` | `7% – 15%` | `> 15%` (trong > 60s) |
| **RAM My Office (Working Set)** | `< 120 MB` | `120 – 180 MB` | `180 – 250 MB` | `> 250 MB` |
| **Node.js Heap Used** | `< 65 MB` | `65 – 100 MB` | `100 – 150 MB` | `> 150 MB` |
| **Tổng CPU cả laptop** | `< 25%` | `25% – 55%` | `55% – 80%` | `> 85%` |
| **Tổng RAM còn trống trên laptop**| `> 3.5 GB` | `2.0 – 3.5 GB` | `1.2 – 2.0 GB` | **`< 1.2 GB`** *(Hiện trạng: 1.05 GB)* |
| **Dung lượng trống ổ C (SSD)** | `> 25 GB` | `15 – 25 GB` | `10 – 15 GB` | **`< 10 GB`** *(Hiện trạng: 8.9 GB)* |
| **Tốc độ ghi đĩa của My Office**| `< 2 MB / phút` | `2 – 5 MB / phút` | `5 – 10 MB / phút` | `> 15 MB / phút` |
| **Số tiến trình con đồng thời**| `1 – 2` | `3 – 4` | `5 – 6` | `> 6` |

---

### 2. KỊCH BẢN ỨNG PHÓ KHI VƯỢT NGƯỠNG (THRESHOLD ACTIONS)

1. **Khi RAM hệ thống chạm mức Critical (`< 1.2 GB`):**
   * *Hiện tượng:* Trình duyệt Edge hoặc ứng dụng nền bị đơ nhẹ, Windows tự động nén bộ nhớ (`Memory Compression`).
   * *Biện pháp khuyến nghị:* Đóng các tiến trình trò chơi/client không sử dụng (`LeagueClient`, `vgc`) để hoàn lại ngay **~2.7 GB RAM** cho hệ thống phát triển.
2. **Khi Ổ đĩa C chạm mức Critical (`< 10 GB`):**
   * *Hiện tượng:* Windows không thể ghi crash dump, không thể cập nhật phần mềm, giảm tốc độ SSD.
   * *Biện pháp khuyến nghị:* Dọn dẹp thư mục tạm `C:\Windows\Temp` và `AppData\Local\Temp`, xóa các bản build thử nghiệm hoặc di chuyển dữ liệu lớn sang ổ D.
3. **Khi tiến trình My Office vượt mức Warning (`RAM > 180 MB`):**
   * Kích hoạt hàm dọn rác bộ nhớ tạm (`task-aggregator` snapshot cleanup), ghi đè WAL log sạch.
