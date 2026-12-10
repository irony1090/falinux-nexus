package router

import (
	"context"
	"errors"
	"slices"
	"testing"

	supervisordb "nexus/internal/supervisor/db/gen"
)

// 실행 env 합치기(runEnv) 시험 — 기본/고른 프리셋, 위쪽이 이김, 꺼진 변수, 남의 프리셋 거절. REF-user-env.md

type fakeEnvDB struct {
	presets []supervisordb.EnvPreset // 목록 순서(sort)대로
	vars    []supervisordb.EnvVar    // 프리셋 순서 -> 만든 순서
}

func (f fakeEnvDB) ListEnvPresets(context.Context, int64) ([]supervisordb.EnvPreset, error) {
	return f.presets, nil
}
func (f fakeEnvDB) ListEnvVarsOfUser(context.Context, int64) ([]supervisordb.EnvVar, error) {
	return f.vars, nil
}

func envFixture() fakeEnvDB {
	return fakeEnvDB{
		presets: []supervisordb.EnvPreset{
			{ID: 1, Name: "claude", IsDefault: true, Sort: 1},
			{ID: 2, Name: "업무", IsDefault: true, Sort: 2},
			{ID: 3, Name: "실험", IsDefault: false, Sort: 3},
		},
		vars: []supervisordb.EnvVar{
			{ID: 11, PresetID: 1, Name: "ANTHROPIC_MODEL", Value: "opus", Enabled: true},
			{ID: 12, PresetID: 1, Name: "DEBUG", Value: "1", Enabled: false},
			{ID: 21, PresetID: 2, Name: "EDITOR", Value: "vim", Enabled: true},
			{ID: 22, PresetID: 2, Name: "anthropic_model", Value: "sonnet", Enabled: true},
			{ID: 31, PresetID: 3, Name: "RUST_LOG", Value: "debug", Enabled: true},
			{ID: 32, PresetID: 3, Name: "DEBUG", Value: "2", Enabled: true},
		},
	}
}

func TestRunEnv(t *testing.T) {
	ids := func(v ...int64) *[]int64 { return &v }
	cases := []struct {
		name string
		ids  *[]int64
		want []string
	}{
		{"기본 = 기본 프리셋, 위쪽이 이김(대소문자 무시), 꺼진 변수 뺌", nil, []string{"ANTHROPIC_MODEL=opus", "EDITOR=vim"}},
		{"빈 배열 = 없이", ids(), nil},
		{"고른 것만 — 기본 아닌 프리셋", ids(3), []string{"RUST_LOG=debug", "DEBUG=2"}},
		{"보낸 순서와 무관하게 목록 순서로", ids(3, 2), []string{"EDITOR=vim", "anthropic_model=sonnet", "RUST_LOG=debug", "DEBUG=2"}},
		{"꺼진 같은 이름은 아래 것을 막지 않음", ids(1, 3), []string{"ANTHROPIC_MODEL=opus", "RUST_LOG=debug", "DEBUG=2"}},
	}
	for _, tc := range cases {
		got, err := runEnv(context.Background(), envFixture(), 1, tc.ids)
		if err != nil {
			t.Fatalf("%s: %v", tc.name, err)
		}
		if !slices.Equal(got, tc.want) {
			t.Errorf("%s: got %v, want %v", tc.name, got, tc.want)
		}
	}
}

func TestRunEnvRejectsForeignPreset(t *testing.T) {
	ids := []int64{1, 99}
	if _, err := runEnv(context.Background(), envFixture(), 1, &ids); !errors.Is(err, errEnvPreset) {
		t.Fatalf("남의 프리셋 id: err = %v, want errEnvPreset", err)
	}
}
