package authgw

import (
	"strings"
	"time"

	"github.com/google/uuid"
)

// User mirrors the auth-service users table. The column is named "password"
// (not "hashed_password") to match the existing schema inherited from the
// monolith; Go field name HashedPassword keeps the intent visible. JSON tag
// "-" keeps the hash out of any responses.
type User struct {
	ID             uuid.UUID `db:"id" json:"id"`
	Email          string    `db:"email" json:"email"`
	Name           string    `db:"name" json:"name"`
	HashedPassword string    `db:"password" json:"-"`
	DisplayName    *string   `db:"display_name" json:"displayName,omitempty"`
	Bio            *string   `db:"bio" json:"bio,omitempty"`
	CreatedAt      time.Time `db:"created_at" json:"created_at"`
	UpdatedAt      time.Time `db:"updated_at" json:"updated_at"`
}

// ShownName is how other people see this user: the display name when one is
// set, otherwise the account name (FS-12ZMF R15).
func (u *User) ShownName() string {
	if u.DisplayName != nil && strings.TrimSpace(*u.DisplayName) != "" {
		return *u.DisplayName
	}
	return u.Name
}

type SignUpInput struct {
	Email    string
	Password string
	Name     string
}

type SignInInput struct {
	Email    string
	Password string
}

type UpdateProfileParams struct {
	ID          uuid.UUID
	Name        *string
	DisplayName *string
	Bio         *string
}

type AuthTokens struct {
	User             *User
	AccessToken      string
	RefreshToken     string
	AccessExpiresIn  time.Duration
	RefreshExpiresIn time.Duration
}

// ClaimInput is what a guest gives to become a member (FS-Y3QMN R24): sign-up's
// three fields.
type ClaimInput struct {
	Name     string
	Email    string
	Password string
}

// ClaimParams is the claim as the repository writes it: the password already
// hashed.
type ClaimParams struct {
	ID             uuid.UUID
	Name           string
	Email          string
	HashedPassword string
}

// GuestTokens is a new guest's session: the token pair sign-in issues, plus
// the guest's one plan (FS-Y3QMN R20).
type GuestTokens struct {
	AuthTokens
	PlanID uuid.UUID
}
