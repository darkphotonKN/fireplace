package authgw

import (
	"sync"
	"time"
)

// GuestLimiter is the per-IP bound on guest creation (FS-Y3QMN R21): at most
// a policy-given number of creations per client IP in any rolling hour. It is
// in memory, so it is per gateway process and starts empty on restart; the
// global per-day bound, counted from users, is the one that survives.
//
// A slot is taken before the creation and given back when the creation
// doesn't happen, so a refused or failed attempt never counts, and two racing
// creations from one IP can't both slip under the bound.
type GuestLimiter struct {
	mu   sync.Mutex
	now  func() time.Time
	byIP map[string][]time.Time
}

// NewGuestLimiter keeps its window by now (nil: time.Now).
func NewGuestLimiter(now func() time.Time) *GuestLimiter {
	if now == nil {
		now = time.Now
	}
	return &GuestLimiter{now: now, byIP: map[string][]time.Time{}}
}

const guestWindow = time.Hour

// take counts one creation for ip at now while fewer than max were counted
// in the past hour. It answers when the slot was taken, for giveBack.
func (l *GuestLimiter) take(ip string, max int) (time.Time, bool) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	l.expire(now)
	if len(l.byIP[ip]) >= max {
		return time.Time{}, false
	}
	l.byIP[ip] = append(l.byIP[ip], now)
	return now, true
}

// expire drops every slot older than the window, and every IP left with
// none, so the map holds only IPs with a creation in the past hour (a few
// hundred at most, under the global per-day bound).
func (l *GuestLimiter) expire(now time.Time) {
	for ip, slots := range l.byIP {
		recent := slots[:0]
		for _, at := range slots {
			if now.Sub(at) < guestWindow {
				recent = append(recent, at)
			}
		}
		l.set(ip, recent)
	}
}

// giveBack returns the slot taken at at, for a creation that didn't happen.
func (l *GuestLimiter) giveBack(ip string, at time.Time) {
	l.mu.Lock()
	defer l.mu.Unlock()
	slots := l.byIP[ip]
	for i, t := range slots {
		if t.Equal(at) {
			l.set(ip, append(slots[:i], slots[i+1:]...))
			return
		}
	}
}

// set stores an IP's slots, dropping the IP once it has none.
func (l *GuestLimiter) set(ip string, slots []time.Time) {
	if len(slots) == 0 {
		delete(l.byIP, ip)
		return
	}
	l.byIP[ip] = slots
}
