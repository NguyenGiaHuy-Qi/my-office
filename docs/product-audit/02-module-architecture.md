# KIẾN TRÚC HỆ THỐNG VÀ QUAN HỆ GIỮA CÁC MODULE
## Document 02: Module Architecture & Internal Boundaries

---

## 1. KIẾN TRÚC TỔNG THỂ (HIGH-LEVEL ARCHITECTURE)

My Office được thiết kế theo mô hình **Modular Layered Architecture** (Kiến trúc phân tầng module hóa), tách biệt rõ ràng giữa tầng hiển thị (Presentation Layer), tầng giao tiếp thời gian thực (Gateway & Live Stream), tầng nghiệp vụ AI (Agent & Orchestration Layer) và tầng hạ tầng tin cậy (Reliability & Persistence Layer).

```mermaid
graph TD
    subgraph UI_Layer ["Tầng Giao diện (Next.js 16 + Three.js)"]
        UI_3D["3D Office Scene (Three.js r182)"]
        UI_Feed["Activity Center & HUD"]
        UI_Workbenches["Workbenches (Control / Orch / Auto / Rel / Tools)"]
    end

    subgraph Gateway ["Tầng Gateway & Web Server (Node.js)"]
        HTTP_Srv["HTTP REST Server (node:http)"]
        SSE_Stream["SSE Live Stream (/stream)"]
        Next_Bridge["Next.js SSR & Static Handler"]
    end

    subgraph Orchestration_Layer ["Tầng Điều phối & Nghiệp vụ Agent"]
        CtrlMgr["Agent Control Manager"]
        MasterOrch["Master Orchestrator (DAG Engine)"]
        CapReg["Capability Registry & Matcher"]
        QAReview["Independent QA Review Engine"]
        AutoPolicy["Autonomous Operations Platform"]
    end

    subgraph Safety_Reliability ["Tầng An toàn & Độ tin cậy"]
        BudgetGov["Budget Governor & E-Stop"]
        ProcSup["Process Supervisor"]
        WAL["Write-Ahead Logger (fsync)"]
        Reconciler["Reconciliation Engine"]
        DRBackup["Disaster Recovery Manager"]
    end

    subgraph Observation_Trial ["Tầng Thử nghiệm Vận hành (7-Day Trial)"]
        TrialMon["7-Day Operational Trial Monitor"]
        Telemetry["Telemetry Collector (60s loop)"]
        Anomaly["Anomaly Detector (SEV 1-4)"]
        Watchdog["Watchdog (PowerShell / Win Task)"]
    end

    subgraph Native_Agents ["Tiến trình Agent Cục bộ"]
        CC["Claude Code CLI"]
        Codex["Codex CLI"]
        Agy["Google Antigravity"]
    end

    UI_Layer -->|SSE / REST| Gateway
    Gateway --> Orchestration_Layer
    Orchestration_Layer --> Safety_Reliability
    Safety_Reliability --> Native_Agents
    Observation_Trial -.->|Passive Observation Only| Orchestration_Layer
    Observation_Trial -.->|Passive Observation Only| Safety_Reliability
    Watchdog -.->|Liveness Health Probes| Gateway
```

---

## 2. PHÂN TÍCH CHI TIẾT TỪNG MODULE CỐT LÕI

### 1. `server/control/` (Agent Control Center)
- **Nhiệm vụ:** Quản lý danh mục agent, xác minh binary, quản lý vòng đời phiên làm việc và lịch sử dispatch.
- **Thành phần chính:**
  - `control-capability-registry.mjs`: Tự động tìm kiếm binary của `claude`, `codex`, `antigravity` trên `$PATH`, kiểm tra phiên bản và quyền thực thi.
  - `control-manager.mjs`: Quản lý các phiên (`sessions`), điều phối tác vụ (`dispatch`), ngắt tác vụ (`interrupt`), đồng bộ với `TaskAggregator`.
  - `control-api.mjs`: Cung cấp các endpoint REST: `/api/control/agents`, `/api/control/sessions`, `/api/control/dispatch`, `/api/control/executions`.
- **Ranh giới:** Không can thiệp vào logic phân rã DAG của Master Orchestrator, chỉ nhận yêu cầu thực thi agent đơn lẻ.

### 2. `server/orchestration/` (Multi-Agent Orchestration & QA)
- **Nhiệm vụ:** Lập lịch và điều phối các mục tiêu phức tạp gồm nhiều subtask phụ thuộc lẫn nhau.
- **Thành phần chính:**
  - `dependency-graph.mjs`: Xây dựng đồ thị DAG, phát hiện vòng lặp vô tận (cycle detection), phân giải subtask sẵn sàng chạy.
  - `master-orchestrator.mjs`: Lập lịch thực thi song song, quản lý trạng thái (`pending`, `running`, `succeeded`, `failed`, `cancelled`), retry logic, timeout.
  - `capability-matcher.mjs`: So khớp yêu cầu của subtask với agent phù hợp nhất.
  - `handoff-engine.mjs`: Chuyển giao dữ liệu đầu ra giữa các bước.
  - `native-agent-executor.mjs`: Khởi tạo tiến trình thực thi agent trên môi trường cross-platform (Windows CMD/BAT, Linux, macOS).
  - `qa-review-engine.mjs`: Độc lập đối soát kết quả với tiêu chí chấp nhận, sinh finding và tự động tạo Remediation Task khi lỗi.

### 3. `server/autonomous/` (Autonomous Operations & Safety Guard)
- **Nhiệm vụ:** Kiểm soát giới hạn quyền hạn và trần ngân sách cho các hoạt động tự trị.
- **Thành phần chính:**
  - `autonomous-policy.mjs`: Định nghĩa và thực thi quy tắc cho 4 cấp độ: `readonly`, `assisted`, `supervised`, `autonomous`.
  - `budget-governor.mjs`: Kiểm soát trần chi phí USD, số lượng subtask, số lần thực thi, số tiến trình song song.
  - `emergency-stop.mjs`: Nút dừng khẩn cấp lập tức hạ cờ cho phép, ngắt mọi agent.
  - `security-guard.mjs`: Chuẩn hóa đường dẫn file, cấm vượt thư mục (`path traversal`), bảo vệ các file hệ thống nhạy cảm.

### 4. `server/reliability/` (Reliability, WAL & Disaster Recovery)
- **Nhiệm vụ:** Đảm bảo hệ thống không bị mất dữ liệu hoặc rơi vào trạng thái bất định khi có sự cố.
- **Thành phần chính:**
  - `journal.mjs`: Nhật ký Write-Ahead Logging với định dạng dòng kèm chữ ký hash SHA-256 (`hash-chained records`), hỗ trợ `fsync` tuần tự.
  - `idempotency-manager.mjs`: Quản lý Mutex Lock và Idempotency Tokens để tránh thực thi lặp lại một lệnh.
  - `process-supervisor.mjs`: Theo dõi tiến trình con, chống zombie process và nhận diện tái sử dụng PID trên Windows.
  - `reconciliation-engine.mjs`: Tự động đối soát định kỳ giữa disk state và tiến trình thực tế.
  - `backup-manager.mjs` & `disaster-recovery.mjs`: Sao lưu đa kho lưu trữ thành các bundle snapshot nhất quán.

### 5. `server/trial-monitor/` (7-Day Operational Trial)
- **Nhiệm vụ:** Chạy ngầm trong 7 ngày để thu thập bằng chứng vận hành thực tế mà không người giám sát.
- **Nguyên tắc cốt lõi:** **STRICT READ-ONLY PASSIVE OBSERVATION**. Hoàn toàn không sửa đổi dữ liệu tác vụ, không can thiệp vào quyết định của Master Orchestrator, chỉ đo lường và phát hiện dị thường.

---

## 3. CƠ CHẾ BẢO ĐẢM TOÀN VẸN VÀ KHÔNG XUNG ĐỘT DỮ LIỆU

1. **Atomic File Writes:**
   Tất cả các module lưu trữ đều áp dụng nguyên tắc:
   ```javascript
   const tempPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
   await fs.promises.writeFile(tempPath, jsonContent, 'utf8');
   await fs.promises.rename(tempPath, targetPath);
   ```
   Điều này đảm bảo không bao giờ xảy ra lỗi ghi dở dang nếu mất điện hoặc tiến trình bị ngắt đột ngột.

2. **In-Memory Mutex & Concurrency Gate:**
   Mọi thao tác sửa đổi đồ thị Master Task đều đi qua hàng đợi đồng bộ nội bộ để tránh race conditions giữa các subtask hoàn thành cùng một lúc.

