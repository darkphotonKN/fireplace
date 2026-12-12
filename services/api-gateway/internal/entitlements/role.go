package entitlements

import (
	"context"

	commonhelpers "github.com/darkphotonKN/fireplace/common/utils"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

// RoleReader answers a user's role. A missing user is ErrNotFound.
type RoleReader interface {
	Role(ctx context.Context, userID uuid.UUID) (Role, error)
}

// RoleRepository reads the role from the users row (FS-Y3QMN R12): one
// primary-key read per call, no cache and no token claim, so a claimed guest
// is a member on its very next request (R14).
type RoleRepository struct {
	db *sqlx.DB
}

func NewRoleRepository(db *sqlx.DB) *RoleRepository {
	return &RoleRepository{db: db}
}

func (r *RoleRepository) Role(ctx context.Context, userID uuid.UUID) (Role, error) {
	var role Role
	err := r.db.GetContext(ctx, &role, `SELECT role FROM users WHERE id = $1`, userID)
	if err != nil {
		return "", commonhelpers.WrapDBErr("entitlements repo", "read role "+userID.String(), err)
	}
	return role, nil
}
