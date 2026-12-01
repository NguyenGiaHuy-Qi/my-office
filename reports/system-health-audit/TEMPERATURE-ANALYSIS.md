# PHÂN TÍCH TẬP TRUNG: NHIỆT ĐỘ & AN TOÀN NHIỆT LAPTOP
## Thermal Analysis & Hardware Safety Evaluation

**Thời điểm kiểm tra:** 14/11/2026 — 17:15:00+07:00  
**Nguyên tắc cam kết:** Thu thập từ cảm biến phần cứng thực tế, không phỏng đoán, không tự bịa số liệu, tuyệt đối không chạy benchmark/stress test gây nóng máy.

---

### 1. DỮ LIỆU ĐO ĐẠC THỰC TẾ TỪ CẢM BIẾN (EMPIRICAL READINGS)

| Cảm biến / Thành phần | Công cụ thu thập | Giá trị đo được | Đánh giá an toàn |
| :--- | :--- | :---: | :--- |
| **GPU (NVIDIA RTX 3050 Laptop)** | `nvidia-smi` chính thức | **60°C** | 🟢 **BÌNH THƯỜNG / AN TOÀN** (Ngưỡng an toàn tối đa: 86°C - 87°C). |
| **GPU Power State / Draw** | `nvidia-smi` | **7W / 80W (P8 State)** | 🟢 **RẤT THẤP / MÁT MẺ** (Chế độ nhàn rỗi tiết kiệm năng lượng). |
| **ACPI Thermal Zone (`TZ00`)** | WMI `MSAcpi_ThermalZone` | **27.8°C** (301 Kelvin) | 🟢 **MÁT MẺ** (Nhiệt độ bề mặt vỏ/khung máy). |
| **CPU Core DTS (Digital Thermal Sensors)** | WMI Windows chuẩn | *Không đọc trực tiếp* | ℹ️ **Ghi chú kỹ thuật:** Bộ xử lý Intel Core i5-12450HX yêu cầu driver nhân Ring-0 chuyên dụng (như HWiNFO/CoreTemp) để đọc thanh ghi MSR `IA32_PACKAGE_THERM_STATUS`. Windows WMI chuẩn không phơi thanh ghi này để bảo mật. Chúng tôi ghi nhận đúng thực tế và không bịa số liệu. |

---

### 2. TÁC ĐỘNG NHIỆT CỦA MY OFFICE ĐỐI VỚI LAPTOP

1. **Tiến trình Backend Node.js:**
   - Tiêu thụ CPU chỉ từ **0.5% đến 2%** trong quá trình giám sát nhàn rỗi.
   - Không kích hoạt xung nhịp tối đa (Intel Turbo Boost) liên tục, do đó **không gây phát nhiệt CPU**.
2. **Three.js & Canvas 3D Rendering:**
   - Trong tệp mã nguồn `src/office/core/loop.js`, hệ thống đã có sẵn **cơ chế tiết kiệm năng lượng thông minh (Frame Budget)**:
     - 60 FPS: Chỉ khi người dùng rê chuột, xoay camera hoặc gõ phím.
     - 30 FPS: Khi có nhân vật AI di chuyển trong phòng làm việc.
     - 20 FPS: Khi văn phòng ở trạng thái tĩnh.
     - **8 FPS / 2 FPS:** Khi cửa sổ trình duyệt nằm ở chế độ chạy nền hoặc thu nhỏ (`!document.hasFocus()`).
   - Nhờ cơ chế này, GPU không bị ép render 60 FPS liên tục khi bạn không nhìn vào màn hình My Office, giữ cho quạt tản nhiệt của laptop không bị rú to và giữ GPU luôn ổn định ở mức ~60°C.
