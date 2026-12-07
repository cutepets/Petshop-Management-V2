-- Drop HR module tables (Attendance, Payroll, Leave, Shift Schedule, Face Embeddings)
-- Order respects internal FK dependencies:
--   payroll_line_items -> payroll_slips -> payroll_periods
--   attendance_records -> staff_schedules, leave_requests

DROP TABLE IF EXISTS "payroll_line_items";
DROP TABLE IF EXISTS "payroll_slips";
DROP TABLE IF EXISTS "payroll_periods";
DROP TABLE IF EXISTS "attendance_records";
DROP TABLE IF EXISTS "leave_requests";
DROP TABLE IF EXISTS "staff_schedules";
DROP TABLE IF EXISTS "face_embeddings";

-- Drop HR module enums
DROP TYPE IF EXISTS "SlipStatus";
DROP TYPE IF EXISTS "PayrollStatus";
DROP TYPE IF EXISTS "LeaveStatus";
DROP TYPE IF EXISTS "LeaveType";
DROP TYPE IF EXISTS "AttendanceStatus";
DROP TYPE IF EXISTS "ClockMethod";
DROP TYPE IF EXISTS "ShiftType";

-- Clean up removed HR module toggle rows in module_configs
DELETE FROM "module_configs" WHERE "key" IN ('attendance', 'payroll', 'rewards');
