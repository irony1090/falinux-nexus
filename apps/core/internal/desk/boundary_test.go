package desk

import (
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// desk는 옛 supervisor 코드를 import하지 않는다(필요하면 복사) — 옛 쪽을 지울 때 desk가 같이 깨지지 않게
func TestNoSupervisorDeps(t *testing.T) {
	root, err := filepath.Abs("../..") // apps/core(모듈 루트)
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command("go", "list", "-deps", "nexus/cmd/desk")
	cmd.Dir = root
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("go list 실패: %v\n%s", err, out)
	}
	for _, pkg := range strings.Fields(string(out)) {
		if strings.HasPrefix(pkg, "nexus/cmd/supervisor") || strings.HasPrefix(pkg, "nexus/internal/supervisor") {
			t.Errorf("desk가 옛 supervisor 패키지에 기대고 있음: %s", pkg)
		}
	}
}
