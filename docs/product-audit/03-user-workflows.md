# PHÂN TÍCH CÁC LUỒNG SỬ DỤNG THỰC TẾ (USER WORKFLOWS)
## Document 03: Verified Operational Workflows & Sequence Diagrams

Mọi sơ đồ dưới đây đều được xây dựng dựa trên mã nguồn đã triển khai thực tế và kiểm thử trong hệ thống.

---

### LUỒNG 1: USER TẠO MASTER TASK $\rightarrow$ ORCHESTRATION $\rightarrow$ DAG $\rightarrow$ QA $\rightarrow$ KẾT QUẢ

```mermaid
sequenceDiagram
    autonumber
    actor User as Người dùng (Operator)
    participant UI as Orchestration UI / API
    participant Master as Master Orchestrator
    participant DAG as Dependency Graph
    participant Matcher as Capability Matcher
    participant Exec as Native Agent Executor
    participant Agent as CLI Agent (Claude/Codex)
    participant QA as QA Review Engine

    User->>UI: Submit Master Task (Mục tiêu & danh sách Subtasks)
    UI->>Master: POST /api/orchestration/submit
    Master->>DAG: Build DAG & Validate Cycles
    DAG-->>Master: DAG Valid (Topo Order sẵn sàng)
    Master->>Master: Lưu trạng thái (atomic write master-orchestration.json)
    
    loop Khi còn Subtask sẵn sàng
        Master->>DAG: resolveReadySubtasks()
        DAG-->>Master: [Subtask A, Subtask B] (Độc lập)
        Master->>Matcher: matchAgentForSubtask(requirements)
        Matcher-->>Master: Gán Agent tối ưu (e.g. claude-code)
        Master->>Exec: executeSubtask(Subtask A)
        Exec->>Agent: Spawn process CLI với Prompt & Context
        Agent-->>Exec: Stream stdout/stderr & Artifacts
        Agent-->>Exec: Process Exit 0 (Hoàn thành)
        Exec-->>Master: Subtask A Succeeded (Kèm outputs)
        Master->>DAG: markSubtaskCompleted(Subtask A)
        Master->>Master: handoffEngine.transferOutputs(Subtask A -> Subtask C)
    end

    Master->>QA: triggerQualityGateReview(MasterTask)
    QA->>QA: Kiểm tra tiêu chí nghiệm thu & Test artifacts
    alt Tất cả tiêu chí đạt (Pass)
        QA-->>Master: Gate Passed (0 Critical Findings)
        Master->>Master: Set Master Task status = 'succeeded'
        Master-->>UI: Thông báo hoàn tất thành công
        UI-->>User: Hiển thị kết quả & Toast xanh
    else Có lỗi (Fail)
        QA-->>Master: Gate Failed (Có lỗi cần sửa)
        Master->>Master: Tự tạo Remediation Subtask (Chuyển sang Luồng 3)
    end
```

---

### LUỒNG 2: THỰC THI TRỰC TIẾP TỪ AGENT CONTROL CENTER

```mermaid
sequenceDiagram
    autonumber
    actor User as Người dùng
    participant UI as Control Drawer UI
    participant Ctrl as Control Manager
    participant Reg as Capability Registry
    participant Sup as Process Supervisor
    participant Exec as Native Agent Executor
    participant Agent as CLI Process
    participant SSE as Stream SSE (/stream)

    User->>UI: Chọn Agent (Codex CLI), Thư mục, gõ Prompt
    UI->>Ctrl: POST /api/control/dispatch
    Ctrl->>Reg: Verify Agent Binary & Execution Rights
    Reg-->>Ctrl: Binary verified (e.g. codex.cmd)
    Ctrl->>Exec: Start Execution (Prompt, CWD)
    Exec->>Agent: spawn() tiến trình mới
    Exec->>Sup: registerProcess(PID, ExecID)
    Ctrl->>SSE: Broadcast event 'ev' (bắt đầu thực thi)
    SSE-->>UI: Hiển thị Session active trên bàn làm việc 3D
    
    loop Quá trình chạy
        Agent->>Exec: stdout/stderr chunks
        Exec->>Ctrl: Append execution logs
        Ctrl->>SSE: Broadcast progress
        SSE-->>UI: Cập nhật dòng lệnh trên Terminal / Activity Panel
    end

    Agent-->>Exec: Exit Code 0
    Exec->>Sup: unregisterProcess(PID)
    Exec-->>Ctrl: Execution finished successfully
    Ctrl->>Ctrl: Update execution record status = 'completed'
    Ctrl->>SSE: Broadcast event 'sess' (idle)
    SSE-->>UI: Nhân vật 3D đứng dậy, thẻ KPI cập nhật
```

---

### LUỒNG 3: XỬ LÝ LỖI & VÒNG LẶP TỰ ĐỘNG SỬA LỖI (REMEDIATION LOOP)

```mermaid
sequenceDiagram
    autonumber
    participant Master as Master Orchestrator
    participant Exec as Native Agent Executor
    participant QA as QA Review Engine
    participant Matcher as Capability Matcher
    actor User as Operator (Khi vượt quá giới hạn)

    Exec-->>Master: Subtask X Thất bại (Exit non-zero hoặc QA Reject)
    Master->>Master: Kiểm tra số lần retry của Subtask X
    alt Còn lượt retry (< 2 lần)
        Master->>Master: Tăng retryCount, áp dụng exponential backoff
        Master->>Exec: Chạy lại Subtask X
    else Hết lượt retry
        Master->>QA: Đánh giá mức độ nghiêm trọng
        QA-->>Master: Critical Finding: Code test failed
        Master->>Master: Tạo tự động subtask: [Remediation] Sửa lỗi Subtask X
        Master->>Matcher: Gán Agent khắc phục
        Master->>Exec: Thực thi Remediation Subtask
        Exec-->>Master: Remediation hoàn thành
        Master->>QA: Re-review Quality Gate
        alt Re-review Passed
            QA-->>Master: Đạt tiêu chuẩn nghiệm thu
            Master->>Master: Tiếp tục đồ thị DAG
        else Vẫn thất bại
            Master->>Master: Kích hoạt Policy Fallback
            Master-->>User: Gửi cảnh báo Operator Intervention Needed
        end
    end
```

---

### LUỒNG 4: HOẠT ĐỘNG TỰ TRỊ & KIỂM TRA CHÍNH SÁCH BẢO VỆ (POLICY CHECK & APPROVAL)

```mermaid
sequenceDiagram
    autonumber
    participant Agent as Agent Action
    participant Policy as Autonomous Policy Engine
    participant Budget as Budget Governor
    participant Guard as Security Guard
    participant EStop as Emergency Stop
    participant Hold as Mac Hold / Remote Approve
    actor User as Con người (Operator)

    Agent->>Policy: Yêu cầu hành động (Sửa file / Chạy lệnh)
    Policy->>EStop: Kiểm tra Emergency Stop
    alt E-Stop đang bật (Halted)
        EStop-->>Policy: BỊ CHẶN (Hệ thống đang dừng khẩn cấp)
        Policy-->>Agent: Action Rejected: E-STOP ACTIVE
    else Bình thường
        Policy->>Budget: Kiểm tra ngân sách (Cost, Steps, Executions)
        alt Vượt trần ngân sách
            Budget-->>Policy: BỊ CHẶN (Vượt quá $1 USD hoặc 50 executions)
            Policy-->>Agent: Action Rejected: BUDGET EXCEEDED
        else Trong ngân sách
            Policy->>Guard: Kiểm tra đường dẫn & lệnh an toàn
            alt Chứa path traversal hoặc file cấm (.env, /etc)
                Guard-->>Policy: BỊ CHẶN (Vi phạm an toàn hệ thống)
                Policy-->>Agent: Action Forbidden: SECURITY VIOLATION
            else Hợp lệ
                Policy->>Policy: Kiểm tra Autonomy Level
                alt Level = 'supervised' & Hành động an toàn trong Workspace
                    Policy-->>Agent: TỰ ĐỘNG CHO PHÉP (Auto-Approved)
                else Cần phê duyệt của con người
                    Policy->>Hold: Hold Action & Phát thông báo phê duyệt
                    Hold-->>User: Hiển thị Pop-up phê duyệt trên UI / Phone
                    User->>Hold: Bấm "Cho phép" (Allow)
                    Hold-->>Policy: Operator Confirmed
                    Policy-->>Agent: Thực thi hành động
                end
            end
        end
    end
```

---

### LUỒNG 5: KHỞI ĐỘNG HỆ THỐNG & THEO DÕI THỬ NGHIỆM VẬN HÀNH (7-DAY TRIAL LOOP)

```mermaid
sequenceDiagram
    autonumber
    participant Boot as Server Startup (server/index.mjs)
    participant Trial as Trial Monitor
    participant Sched as Operational Scheduler
    participant Collect as Telemetry Collector
    participant Anomaly as Anomaly Detector
    participant Disk as File Storage (Reports & States)
    participant Watchdog as PowerShell Watchdog

    Boot->>Trial: Khởi tạo createTrialMonitor()
    Trial->>Trial: Đọc trial-state.json (Giữ nguyên trialStartAt = 1794508204209)
    Trial->>Sched: Bắt đầu vòng lặp thu thập 60s
    
    loop Mỗi 60 giây
        Sched->>Collect: collectSnapshot()
        Collect->>Collect: Đọc CPU, RAM, Disk, Uptime, WAL hash, Active Agents
        Collect-->>Trial: Snapshot hoàn chỉnh
        Trial->>Anomaly: evaluateAnomalies(Snapshot)
        alt Phát hiện dị thường
            Anomaly-->>Trial: Alert SEV-1 / SEV-2
            Trial->>Disk: Ghi nhận operator-alerts.json
        else Bình thường
            Trial->>Disk: Lưu snapshot vào reports/operational-trial/
        end
    end

    loop Mỗi 24 giờ
        Sched->>Disk: Sinh báo cáo tổng kết ngày (day-01.md ... day-07.md)
    end

    loop Định kỳ từ Windows Task Scheduler
        Watchdog->>Boot: Probe HTTP GET http://127.0.0.1:4310/health
        alt Phản hồi HTTP 200 OK
            Watchdog->>Watchdog: Log OK (PID sống)
        else Không phản hồi / Crash
            Watchdog->>Watchdog: Ghi log sự cố, kích hoạt script tự phục hồi
        end
    end
```

