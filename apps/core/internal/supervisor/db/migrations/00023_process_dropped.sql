-- supervisor(PostgreSQL) — process 상태 DROPPED(내려 둠): worker 미접속 중 강제 종료가 정해져 행만 닫음 → REF-process-kill.md "내려 둠"

-- +goose Up
ALTER TABLE processes DROP CONSTRAINT processes_status_check;
ALTER TABLE processes ADD CONSTRAINT processes_status_check
    CHECK (status IN ('PENDING','PROCESS','COMPLETED','FAILED','DROPPED'));

-- +goose Down
UPDATE processes SET status = 'FAILED' WHERE status = 'DROPPED';
ALTER TABLE processes DROP CONSTRAINT processes_status_check;
ALTER TABLE processes ADD CONSTRAINT processes_status_check
    CHECK (status IN ('PENDING','PROCESS','COMPLETED','FAILED'));
