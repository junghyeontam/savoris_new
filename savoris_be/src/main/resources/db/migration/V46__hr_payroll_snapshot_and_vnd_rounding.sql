-- V46: Snapshot shift work_units onto attendance records and round VND amounts to whole dong
-- Ensures monthly sums match row displays 100% and OT rate scales properly for shifts where work_units != 1.00.

ALTER TABLE hr_attendance_records
    ADD COLUMN IF NOT EXISTS shift_work_units_snapshot NUMERIC(4, 2) NOT NULL DEFAULT 1.00;

ALTER TABLE hr_attendance_records
    DROP CONSTRAINT IF EXISTS chk_hr_attendance_shift_work_units_snapshot;

ALTER TABLE hr_attendance_records
    ADD CONSTRAINT chk_hr_attendance_shift_work_units_snapshot
    CHECK (shift_work_units_snapshot > 0 AND shift_work_units_snapshot <= 3);

UPDATE hr_attendance_records r
SET shift_work_units_snapshot = s.work_units
FROM hr_work_shifts s
WHERE r.shift_id = s.id;

UPDATE hr_attendance_records
SET regular_pay_amount = ROUND(regular_pay_amount, 0),
    overtime_pay_amount = ROUND(overtime_pay_amount, 0),
    total_pay_amount = ROUND(regular_pay_amount, 0) + ROUND(overtime_pay_amount, 0);
