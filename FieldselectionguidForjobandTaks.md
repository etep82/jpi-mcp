# JPI Jobs At Risk - Field Selection Guide

## English Version

### Job Fields

| Field | Description | Example | Include? |
|-------|-------------|---------|----------|
| **Core Identity** |
| `Guid` | Unique job identifier | `6cd94c5e-bbfc-44ad-8583-223fae31a1f9` | |
| `Name` | Job name | `JHQ2511063` | |
| `JobNo` | Job number/external ID | `JHQ2511063` | |
| **Schedule** |
| `DueDate` | When job must be completed | `2025-12-26T17:00:00` | |
| `ReleaseDate` | When job can start | `2025-12-19T00:00:00` | |
| `PlannedStart` | Scheduled start time | `2025-12-19T08:10:00` | |
| `PlannedEnd` | Scheduled end time | `2025-12-25T15:55:36` | |
| `ProcessingStart` | Actual processing start | `2025-12-08T18:15:00` | |
| **Status** |
| `OrderStatus` | Order status | `Released`, `Quoted`, `Ordered`, `Standby` | |
| `ExecuteStatus` | Execution status | `Started`, `Planned`, `Finished` | |
| `IsDueDateExceeded` | Is due date exceeded? | `true` / `false` | |
| **Buffer/Risk** |
| `BufferLevel` | Buffer level indicator | `0.48`, `-11.79` | |
| `Buffer` | Buffer time in milliseconds | `90264000` | |
| `MaxRemainingCycleTime` | Max remaining cycle time | `189600000` | |
| **Progress** |
| `JobProgress` | Overall job progress % | `0`, `50`, `100` | |
| `Quantity` | Job quantity | `1` | |
| **Strategy** |
| `Strategy` | Scheduling strategy | `Asap`, `Jit`, `ASAP_PLUS`, `JIT_PLUS` | |
| `AppliedStrategy` | Applied strategy | `Asap` | |
| `Automatic` | Auto scheduling | `true` / `false` | |
| `SequenceNumber` | Sequence order | `37` | |
| **Customer** |
| `Customer` | Customer name | `""` | |
| `Sales` | Sales value | `0` | |
| **Metadata** |
| `CreationDate` | When job was created | `2025-12-08T11:40:04` | |
| `CreatedFromTemplate` | Template used | `""` | |
| `JobNote` | Job notes | `""` | |
| `DueDateBuffer` | Due date buffer | `0` | |
| **Custom Fields** |
| `CustomFieldValue1-10` | Custom field values | `N`, `Y`, `POEC006` | |
| **Baseline** |
| `BaselineSeqNo` | Baseline sequence | `0` | |
| `BaselineWaitTime` | Baseline wait time | `00:00:00` | |
| `BaselineProcessTime` | Baseline process time | `00:00:00` | |
| `BaselineCycleTime` | Baseline cycle time | `00:00:00` | |
| `BaselineThroughputTime` | Baseline throughput | `00:00:00` | |
| `BaselineBufferLevel` | Baseline buffer level | `0` | |
| `BaselineBuffer` | Baseline buffer | `00:00:00` | |
| **Residual** |
| `BufferLevelResidual` | Buffer level residual | `0` | |
| `BufferResidual` | Buffer residual | `0` | |
| `MaxRemainingCycleTimeResidual` | Remaining cycle residual | `0` | |
| **Links** |
| `HyperLinks` | Array of hyperlinks | `[{Name, Content}]` | |
| `Predecessors` | Job predecessors | `[]` | |
| `Successors` | Job successors | `[]` | |
| `ComponentReferences` | Component references | `[]` | |

---

### Task Fields

| Field | Description | Example | Include? |
|-------|-------------|---------|----------|
| **Core Identity** |
| `Guid` | Unique task identifier | `e1f3e7aa-db0e-4230-bc15-40223077451b` | |
| `TaskNo` | Task number | `T040` | |
| `Name` | Task name | `(Paint In-Fill) - ลงสีด้วยมือ` | |
| **Status** |
| `TaskStatus` | Task status | `Planned`, `Started`, `Finished` | |
| `Progress` | Task progress % | `0`, `50`, `100` | |
| `MarkedAsStatus` | Marked status | `None`, `Finished` | |
| `TaskOnHold` | Task on hold reason | `""` | |
| `OverloadIndicator` | Is overloaded? | `true` / `false` | |
| **Schedule - Planned** |
| `PlannedStart` | Planned start time | `2025-12-13T15:10:00` | |
| `PlannedEnd` | Planned end time | `2025-12-13T16:24:30` | |
| `Start` | Actual/scheduled start | `2025-12-13T15:10:00` | |
| `End` | Actual/scheduled end | `2025-12-13T16:24:30` | |
| **Time Breakdown** |
| `ProductionTimePerUnit` | Production time per unit (sec) | `210` | |
| `ProductionTimeStart` | Production start time | `2025-12-13T15:25:00` | |
| `ProductionTimeEnd` | Production end time | `2025-12-13T16:24:30` | |
| `SetupTime` | Setup time (seconds) | `900` | |
| `SetupTimeStart` | Setup start time | `2025-12-13T15:10:00` | |
| `SetupTimeEnd` | Setup end time | `2025-12-13T15:25:00` | |
| `TeardownTime` | Teardown time (seconds) | `0` | |
| `TeardownTimeStart` | Teardown start time | `2025-12-13T16:24:30` | |
| `TeardownTimeEnd` | Teardown end time | `2025-12-13T16:24:30` | |
| `TransferTime` | Transfer time (seconds) | `6000` | |
| `ProcessTime` | Total process time (seconds) | `3570` | |
| `RemainingProcessTime` | Remaining process time | `0` | |
| `ProcessingRemainingTime` | Processing remaining time | `3570` | |
| `WaitingTime` | Waiting time (seconds) | `20400` | |
| `FromNow` | Time from now | `0` | |
| **Quantity** |
| `Quantity` | Task quantity | `17` | |
| `TotalDoneQuantity` | Total completed quantity | `0` | |
| `ShopfloorTotalDoneQuantity` | Shopfloor done quantity | `0` | |
| `SendAheadQuantity` | Send ahead quantity | `17` | |
| `Heads` | Number of heads | `0` | |
| **Resources** |
| `AssignedResources` | Assigned resources | `[{Name, Guid}]` | |
| `ResourceGroupConstraints` | Resource constraints | `[{ResourceGroup, ResourceUsage}]` | |
| **Dependencies** |
| `Predecessors` | Predecessor tasks | `[{Name, Guid}]` | |
| `TaskConnections` | Task connections | `[]` | |
| `ComponentPredecessors` | Component predecessors | `[]` | |
| **Notes** |
| `TaskNote` | Task notes | `Focus Level 0 :` | |
| `OperatorNote` | Operator notes | `""` | |
| `OperatorFeedback` | Has operator feedback? | `true` / `false` | |
| **Display** |
| `DisplayedTextJobView` | Text in job view | `A01-SERM (เสริม)` | |
| `DisplayedTextResView` | Text in resource view | `JHQ2512025 Lot2` | |
| `DisplayedTextFieldJobView` | Field for job view | `GlobalSetting` | |
| `DisplayedTextFieldResView` | Field for resource view | `GlobalSetting` | |
| `ColorAs` | Color setting | `""` | |
| **Operator Processing** |
| `OperatorProcessingResources` | Operator resources | `[]` | |
| `OperatorProcessingResourceGroups` | Operator resource groups | `[]` | |
| `OperatorProcessingStart` | Operator start time | `2025-12-13T13:00:00` | |
| `OperatorProcessingEnd` | Operator end time | `2025-12-13T13:29:00` | |
| **Tracking** |
| `LastUpdatedBy` | Last updated by user | `chumpat.gvt@gmail.com` | |
| `ShopfloorReferenceDate` | Shopfloor reference | `2025-12-13T17:24:00` | |
| `CreatedFromComponentTemplate` | Created from template | `""` | |
| **Custom Fields** |
| `CustomFieldValue1-10` | Custom field values | `0`, `N`, `Y : AOF` | |
| **Baseline** |
| `BaselineQuantity` | Baseline quantity | `0` | |
| `BaselineProductionTimePerUnit` | Baseline prod time | `0` | |
| `BaselineSetupTime` | Baseline setup time | `0` | |
| `BaselineTeardownTime` | Baseline teardown time | `0` | |
| `BaselineTransferTime` | Baseline transfer time | `0` | |
| `BaselineTotalTime` | Baseline total time | `0` | |
| `BaselineProcessTime` | Baseline process time | `0` | |
| `BaselineCycleTime` | Baseline cycle time | `0` | |
| `BaselineThroughputTime` | Baseline throughput | `0` | |
| `BaselineAssignedResources` | Baseline resources | `[]` | |
| `BaselineResourceGroupConstraints` | Baseline constraints | `[]` | |

---

## Thai Version / เวอร์ชันภาษาไทย

### ฟิลด์ของ Job (งาน)

| ฟิลด์ | คำอธิบาย | ตัวอย่าง | ต้องการ? |
|-------|----------|---------|----------|
| **ข้อมูลหลัก** |
| `Guid` | รหัสงานที่ไม่ซ้ำกัน | `6cd94c5e-bbfc-44ad-8583-223fae31a1f9` | |
| `Name` | ชื่องาน | `JHQ2511063` | |
| `JobNo` | หมายเลขงาน | `JHQ2511063` | |
| **กำหนดการ** |
| `DueDate` | วันครบกำหนดส่ง | `2025-12-26T17:00:00` | |
| `ReleaseDate` | วันที่ปล่อยงาน | `2025-12-19T00:00:00` | |
| `PlannedStart` | เวลาเริ่มต้นที่วางแผน | `2025-12-19T08:10:00` | |
| `PlannedEnd` | เวลาสิ้นสุดที่วางแผน | `2025-12-25T15:55:36` | |
| `ProcessingStart` | เวลาเริ่มการผลิตจริง | `2025-12-08T18:15:00` | |
| **สถานะ** |
| `OrderStatus` | สถานะคำสั่งซื้อ | `Released`, `Quoted`, `Ordered`, `Standby` | |
| `ExecuteStatus` | สถานะการดำเนินงาน | `Started`, `Planned`, `Finished` | |
| `IsDueDateExceeded` | เกินกำหนดส่งหรือไม่? | `true` / `false` | |
| **Buffer/ความเสี่ยง** |
| `BufferLevel` | ระดับ Buffer | `0.48`, `-11.79` | |
| `Buffer` | เวลา Buffer (มิลลิวินาที) | `90264000` | |
| `MaxRemainingCycleTime` | เวลารอบที่เหลือสูงสุด | `189600000` | |
| **ความคืบหน้า** |
| `JobProgress` | ความคืบหน้างาน % | `0`, `50`, `100` | |
| `Quantity` | จำนวนงาน | `1` | |
| **กลยุทธ์** |
| `Strategy` | กลยุทธ์การจัดตาราง | `Asap`, `Jit`, `ASAP_PLUS`, `JIT_PLUS` | |
| `AppliedStrategy` | กลยุทธ์ที่ใช้ | `Asap` | |
| `Automatic` | จัดตารางอัตโนมัติ | `true` / `false` | |
| `SequenceNumber` | ลำดับที่ | `37` | |
| **ลูกค้า** |
| `Customer` | ชื่อลูกค้า | `""` | |
| `Sales` | ยอดขาย | `0` | |
| **ข้อมูลเพิ่มเติม** |
| `CreationDate` | วันที่สร้างงาน | `2025-12-08T11:40:04` | |
| `CreatedFromTemplate` | สร้างจากเทมเพลต | `""` | |
| `JobNote` | หมายเหตุงาน | `""` | |
| `DueDateBuffer` | Buffer วันครบกำหนด | `0` | |
| **Custom Fields** |
| `CustomFieldValue1-10` | ฟิลด์กำหนดเอง | `N`, `Y`, `POEC006` | |
| **Baseline** |
| `BaselineSeqNo` | ลำดับ Baseline | `0` | |
| `BaselineWaitTime` | เวลารอ Baseline | `00:00:00` | |
| `BaselineProcessTime` | เวลาผลิต Baseline | `00:00:00` | |
| `BaselineCycleTime` | เวลารอบ Baseline | `00:00:00` | |
| `BaselineThroughputTime` | Throughput Baseline | `00:00:00` | |
| **ลิงก์** |
| `HyperLinks` | ลิงก์ต่างๆ | `[{Name, Content}]` | |
| `Predecessors` | งานก่อนหน้า | `[]` | |
| `Successors` | งานถัดไป | `[]` | |
| `ComponentReferences` | อ้างอิง Component | `[]` | |

---

### ฟิลด์ของ Task (งานย่อย)

| ฟิลด์ | คำอธิบาย | ตัวอย่าง | ต้องการ? |
|-------|----------|---------|----------|
| **ข้อมูลหลัก** |
| `Guid` | รหัส Task ที่ไม่ซ้ำกัน | `e1f3e7aa-db0e-4230-bc15-40223077451b` | |
| `TaskNo` | หมายเลข Task | `T040` | |
| `Name` | ชื่อ Task | `(Paint In-Fill) - ลงสีด้วยมือ` | |
| **สถานะ** |
| `TaskStatus` | สถานะ Task | `Planned`, `Started`, `Finished` | |
| `Progress` | ความคืบหน้า % | `0`, `50`, `100` | |
| `MarkedAsStatus` | สถานะที่ทำเครื่องหมาย | `None`, `Finished` | |
| `TaskOnHold` | เหตุผลที่พักงาน | `""` | |
| `OverloadIndicator` | เกินกำลังผลิต? | `true` / `false` | |
| **กำหนดการ** |
| `PlannedStart` | เวลาเริ่มที่วางแผน | `2025-12-13T15:10:00` | |
| `PlannedEnd` | เวลาสิ้นสุดที่วางแผน | `2025-12-13T16:24:30` | |
| `Start` | เวลาเริ่มจริง | `2025-12-13T15:10:00` | |
| `End` | เวลาสิ้นสุดจริง | `2025-12-13T16:24:30` | |
| **รายละเอียดเวลา** |
| `ProductionTimePerUnit` | เวลาผลิตต่อหน่วย (วินาที) | `210` | |
| `ProductionTimeStart` | เวลาเริ่มผลิต | `2025-12-13T15:25:00` | |
| `ProductionTimeEnd` | เวลาสิ้นสุดผลิต | `2025-12-13T16:24:30` | |
| `SetupTime` | เวลา Setup (วินาที) | `900` | |
| `SetupTimeStart` | เวลาเริ่ม Setup | `2025-12-13T15:10:00` | |
| `SetupTimeEnd` | เวลาสิ้นสุด Setup | `2025-12-13T15:25:00` | |
| `TeardownTime` | เวลา Teardown (วินาที) | `0` | |
| `TransferTime` | เวลาขนย้าย (วินาที) | `6000` | |
| `ProcessTime` | เวลาผลิตรวม (วินาที) | `3570` | |
| `RemainingProcessTime` | เวลาผลิตที่เหลือ | `0` | |
| `ProcessingRemainingTime` | เวลาดำเนินการที่เหลือ | `3570` | |
| `WaitingTime` | เวลารอ (วินาที) | `20400` | |
| **จำนวน** |
| `Quantity` | จำนวน Task | `17` | |
| `TotalDoneQuantity` | จำนวนที่เสร็จแล้ว | `0` | |
| `ShopfloorTotalDoneQuantity` | จำนวนที่เสร็จ (Shopfloor) | `0` | |
| `SendAheadQuantity` | จำนวนส่งล่วงหน้า | `17` | |
| **ทรัพยากร** |
| `AssignedResources` | ทรัพยากรที่มอบหมาย | `[{Name, Guid}]` | |
| `ResourceGroupConstraints` | ข้อจำกัดกลุ่มทรัพยากร | `[{ResourceGroup, ResourceUsage}]` | |
| **การเชื่อมโยง** |
| `Predecessors` | Task ก่อนหน้า | `[{Name, Guid}]` | |
| `TaskConnections` | การเชื่อมต่อ Task | `[]` | |
| `ComponentPredecessors` | Component ก่อนหน้า | `[]` | |
| **หมายเหตุ** |
| `TaskNote` | หมายเหตุ Task | `Focus Level 0 :` | |
| `OperatorNote` | หมายเหตุผู้ปฏิบัติงาน | `""` | |
| `OperatorFeedback` | มี Feedback หรือไม่? | `true` / `false` | |
| **การแสดงผล** |
| `DisplayedTextJobView` | ข้อความในมุมมองงาน | `A01-SERM (เสริม)` | |
| `DisplayedTextResView` | ข้อความในมุมมองทรัพยากร | `JHQ2512025 Lot2` | |
| `ColorAs` | การตั้งค่าสี | `""` | |
| **การติดตาม** |
| `LastUpdatedBy` | อัปเดตล่าสุดโดย | `chumpat.gvt@gmail.com` | |
| `ShopfloorReferenceDate` | วันที่อ้างอิง Shopfloor | `2025-12-13T17:24:00` | |
| **Custom Fields** |
| `CustomFieldValue1-10` | ฟิลด์กำหนดเอง | `0`, `N`, `Y : AOF` | |
| **Baseline** |
| `BaselineQuantity` | จำนวน Baseline | `0` | |
| `BaselineProductionTimePerUnit` | เวลาผลิต Baseline | `0` | |
| `BaselineSetupTime` | เวลา Setup Baseline | `0` | |
| `BaselineTeardownTime` | เวลา Teardown Baseline | `0` | |
| `BaselineTransferTime` | เวลาขนย้าย Baseline | `0` | |
| `BaselineProcessTime` | เวลาผลิต Baseline | `0` | |
| `BaselineCycleTime` | เวลารอบ Baseline | `0` | |
| `BaselineThroughputTime` | Throughput Baseline | `0` | |

---

## Recommended Minimal Fields / ฟิลด์แนะนำขั้นต่ำ

### Job (Minimal)
```
Guid, Name, DueDate, PlannedStart, PlannedEnd,
ExecuteStatus, IsDueDateExceeded, BufferLevel, JobProgress
```

### Task (Minimal)
```
Guid, TaskNo, Name, TaskStatus, Progress,
PlannedStart, PlannedEnd, AssignedResources (names only),
RemainingProcessTime, Quantity, TotalDoneQuantity
```

---

Please mark which fields you need in the "Include?" / "ต้องการ?" column.
