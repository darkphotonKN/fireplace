package authgw

import (
	"testing"
	"time"
)

// FS-Y3QMN R21: at most max successful creations per IP in any rolling hour;
// a creation that didn't happen is given back and doesn't count.
func TestGuestLimiter_RollingHourPerIP(t *testing.T) {
	now := time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)
	l := NewGuestLimiter(func() time.Time { return now })

	for i := 0; i < 3; i++ {
		if _, ok := l.take("1.1.1.1", 3); !ok {
			t.Fatalf("take %d refused, want allowed", i+1)
		}
	}
	if _, ok := l.take("1.1.1.1", 3); ok {
		t.Fatal("fourth take within the hour allowed, want refused")
	}
	if _, ok := l.take("2.2.2.2", 3); !ok {
		t.Fatal("another IP refused, want allowed")
	}

	// A refused attempt took nothing: one hour after the first three, the IP
	// has its whole bound back.
	now = now.Add(time.Hour + time.Second)
	at, ok := l.take("1.1.1.1", 3)
	if !ok {
		t.Fatal("take after the hour refused, want allowed")
	}

	// A creation that failed gives its slot back.
	l.giveBack("1.1.1.1", at)
	for i := 0; i < 3; i++ {
		if _, ok := l.take("1.1.1.1", 3); !ok {
			t.Fatalf("take %d after a give-back refused, want allowed", i+1)
		}
	}
	if _, ok := l.take("1.1.1.1", 3); ok {
		t.Fatal("take over the bound allowed, want refused")
	}
}
