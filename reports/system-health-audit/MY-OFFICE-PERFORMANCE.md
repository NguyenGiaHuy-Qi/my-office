# PHÂN TÍCH TOÀN DIỆN HIỆU NĂNG & ĐỘ TIN CẬY CỦA MY OFFICE
## In-Depth My Office Architecture & Performance Audit

---

### 1. KIỂM ĐỊNH 10 TIÊU CHÍ HIỆU NĂNG BẮT BUỘC

| STT | Câu hỏi kiểm tra | Đánh giá thực tế | Bằng chứng mã nguồn / Runtime |
| :---: | :--- | :---: | :--- |
| **1** | **Có process nào bị chạy trùng không?** | 🟢 **KHÔNG** | `start-unattended.cmd` sử dụng `netstat -ano \| findstr :4310` để ngắt ngay lập tức nếu cổng 4310 đã có tiến trình chiếm giữ. |
| **2** | **Có timer hoặc interval nào không được cleanup?** | 🟢 **ĐẠT CHUẨN** | Các timer chạy nền trong `server/index.mjs`, `server/system.mjs`, `server/otel.mjs` đều có cờ `.unref()` (không giữ process Node.js mở cưỡng bức) và có biến tham chiếu để clear khi tắt. |
| **3** | **Có event listener bị đăng ký nhiều lần không?** | 🟢 **ĐẠT CHUẨN** | Luồng SSE `/stream` lắng nghe sự kiện `req.on('close')` để xóa client khỏi `Set(clients)` ngay khi đóng tab. |
| **4** | **Có memory leak không?** | 🟢 **ỔN ĐỊNH** | Heap Node.js duy trì trong biên độ 85 MB – 98 MB. Bộ phận `task-aggregator.js` đã được tích hợp cơ chế tự động hết hạn (`auto-expire`), loại bỏ nguy cơ rò rỉ mảng nhiệm vụ. |
| **5** | **Có API polling quá thường xuyên không?** | 🟡 **CẦN TỐI ƯU HÓA** | Trong `server/platform/win32.mjs`, hàm `read()` gọi `powershell.exe` định kỳ mỗi **15 giây** để lấy danh sách tiến trình qua WMI. Trên Windows, khởi động PowerShell engine tốn CPU hơn lệnh C++/Rust. |
| **6** | **Có tác vụ ghi file quá nhiều không?** | 🟢 **ĐẠT CHUẨN** | Ghi tệp trạng thái 60s/lần theo cơ chế Atomic Write (`.tmp` $\rightarrow$ `renameSync`), không ghi liên tục theo mili-giây. |
| **7** | **Có log bị tăng dung lượng không giới hạn?** | 🟢 **ĐẠT CHUẨN** | Tệp log sự cố `watchdog-incidents.log` (133 KB) và telemetry được chia theo ngày (`data/replay/YYYY-MM-DD.jsonl`, ~1.8 MB/ngày), không bị phình to dồn cục. |
| **8** | **Có request hoặc worker bị treo không?** | 🟢 **KHÔNG** | Mọi lệnh gọi ngoại vi đều có `timeout` rõ ràng (HTTP timeout 3s trong watchdog, exec timeout 15s-30s trong platform helper). |
| **9** | **Có cơ chế retry gây vòng lặp vô hạn không?** | 🟢 **ĐẠT CHUẨN** | Cơ chế điều phối `orchestration` sử dụng giới hạn số lần retry tối đa (`maxRetries: 3`), sau đó chuyển trạng thái `FAILED`. |
| **10**| **Có tài nguyên không được giải phóng khi dừng?** | 🟢 **ĐẠT CHUẨN** | Cổng mạng và bộ nhớ giải phóng sạch khi tiến trình kết thúc. |

---

### 2. PHÂN TÍCH ĐIỂM NGHẼN KỸ THUẬT (IDENTIFIED BOTTLENECK)

* **Điểm nghẽn duy nhất:** Chu kỳ 15 giây gọi `powershell.exe` trong [server/platform/win32.mjs](file:///d:/somehting%20code/my-office/server/platform/win32.mjs#L48).
  - **Mô tả:** Để hiển thị danh sách tiến trình của máy tính trên thanh trạng thái "Machine/Mac Panel", My Office kích hoạt một tiến trình PowerShell con chạy ngầm mỗi 15 giây.
  - **Tác động:** Dù đã có cờ `windowsHide: true` (không hiện cửa sổ), việc khởi động lại PowerShell runtime 4 lần mỗi phút gây ra các xung nhịp CPU nhỏ lặp đi lặp lại.
  - **Khuyến nghị tối ưu:** Giãn chu kỳ kiểm tra từ 15s lên **30s hoặc 60s** trong chế độ nhàn rỗi (idle), hoặc chỉ quét khi người dùng mở tab "Máy tính/System Panel".
