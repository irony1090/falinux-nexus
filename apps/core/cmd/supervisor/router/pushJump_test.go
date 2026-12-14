package router

import "testing"

func TestJumpUID(t *testing.T) {
	good := pushJumpLink("0123456789ab", "u-1/x")
	if uid, ok := jumpUID(good); !ok || uid != "u-1/x" {
		t.Fatalf("good %q -> %q %v", good, uid, ok)
	}
	for _, l := range []string{"", "/settings", "/b/0123456789ab", "/b/0123456789ab?proc=", "/b/0123456789ab?proc=a&x=1", "/b/0123456789ab?proc=a#n", "/b/XYZ?proc=a", "/b/0123456789ab/x?proc=a"} {
		if _, ok := jumpUID(l); ok {
			t.Errorf("%q should not be a jump link", l)
		}
	}
}

func TestWithPushLink(t *testing.T) {
	if got := withPushLink([]string{"A=1"}, "", "u"); len(got) != 1 {
		t.Fatalf("no board = unchanged, got %v", got)
	}
	got := withPushLink([]string{"NEXUS_PUSH_LINK=preset"}, "0123456789ab", "u")
	if len(got) != 2 || got[0] != "NEXUS_PUSH_LINK=/b/0123456789ab?proc=u" {
		t.Fatalf("link first, got %v", got)
	}
}
