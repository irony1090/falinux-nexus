package execute

type CommandStatus uint

const (
	CommandPending CommandStatus = iota
	CommandProcess
	CommandCompleted
	CommandFailed
	CommandDropped // supervisor 전용: worker 미접속 중 강제 종료로 행만 닫음(worker는 안 보냄) — REF-process-kill.md "내려 둠"
)

func (s CommandStatus) IsCompleted() bool {
	return s == CommandCompleted || s == CommandFailed || s == CommandDropped
}

func (s CommandStatus) String() string {
	switch s {
	case CommandPending:
		return "PENDING"
	case CommandProcess:
		return "PROCESS"
	case CommandCompleted:
		return "COMPLETED"
	case CommandFailed:
		return "FAILED"
	case CommandDropped:
		return "DROPPED"
	default:
		return "UNKNOWN"
	}
}
