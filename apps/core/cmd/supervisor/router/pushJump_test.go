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
