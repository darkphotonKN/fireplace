// Package entitlements decides what each role may do and how much (FS-Y3QMN,
// ADR-0024): the policy, the catalog of gated operations, the feature check in
// the protected chain, the role read and the per-day allowance ledger.
//
// The gateway is the only enforcer. plan-service and insights-service never
// learn that roles exist.
package entitlements

// Role is a users row's role (ADR-0023). Roles names the ones the policy must
// define, every one of them.
type Role string

const (
	Guest  Role = "guest"
	Member Role = "member"
)

// Roles are the roles a policy defines, all and only these (FS-Y3QMN R6).
var Roles = []Role{Guest, Member}

// Feature is a key of the catalog: one gated capability a role has on or off.
type Feature string

// Allowance is a limit key: a counted generation per server UTC day.
type Allowance string

// Limit is a role's bound on one allowance: a number per day, or unlimited.
// The zero value is a limit of 0, so a missing answer allows nothing.
type Limit struct {
	Unlimited bool
	Max       int
}

// GuestBounds bound how many guests can be made (FS-Y3QMN R21).
type GuestBounds struct {
	MaxNewPerIPPerHour int
	MaxNewPerDay       int
}

// Policy is everything enforcement, entitlements and guest creation need to
// know about roles, and nothing about where it comes from (ADR-0024 Decision
// 2). The YAML file is one implementation; an admin panel would be another,
// and no caller changes.
//
// An unknown role or key answers the closed value: feature off, limit 0.
type Policy interface {
	FeatureOn(role Role, feature Feature) bool
	Limit(role Role, allowance Allowance) Limit
	GuestBounds() GuestBounds
}
