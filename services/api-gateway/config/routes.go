package config

import (
	"log/slog"
	"os"
	"strings"
	"time"

	commonbroker "github.com/darkphotonKN/fireplace/common/broker"
	commondiscovery "github.com/darkphotonKN/fireplace/common/discovery"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/ai"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/drawingboard"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/entitlements"
	authgw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/auth"
	calendargw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/calendar"
	insightsgw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/insights"
	plangw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/plan"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/logger"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/notes"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/planlayout"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/scratchpad"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/useranalytics"
	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"github.com/jmoiron/sqlx"
)

// SetupRouter wires every domain handler, mounts public + protected route
// groups, and starts background jobs. The registry is used by `gateway/*`
// clients to discover the remaining downstream services (plan-service,
// insights-service); auth and calendar are in-process (ADR-0009 §1).
//
// After Phase 4c, no plan/checklist data lives in this DB — plan-service owns
// it, reached via the planGw client + adapter.
//
// policy is the role policy, loaded at boot (FS-Y3QMN R6).
func SetupRouter(db *sqlx.DB, registry commondiscovery.Registry, publisher commonbroker.Publisher, policy entitlements.Policy) *gin.Engine {
	router := gin.Default()

	router.Use(func(c *gin.Context) {
		logger.Debug("Incoming request", "method", c.Request.Method, "path", c.Request.URL.Path, "host", c.Request.Host)
		c.Next()
	})

	router.Use(cors.New(corsConfig()))

	api := router.Group("/api")

	// --- SERVICE SETUP ---

	// The auth domain runs IN-PROCESS (ADR-0009 §1) — auth-service was folded
	// back into the gateway, so there is no gRPC hop. Tokens are still validated
	// by auth.AuthMiddleware using the shared JWT_SECRET, and verification stays
	// in common/auth (ADR-0009 §5) because plan-service and insights-service
	// verify independently. Do not duplicate the verifier here.
	//
	// No legacy gin handler is constructed for auth: every users endpoint is
	// serialized, so LocalClient is consumed directly by the typed operations.
	jwtSecret := os.Getenv("JWT_SECRET")
	if jwtSecret == "" {
		slog.Warn("JWT_SECRET is empty — issued tokens will fail validation")
	}
	// Token lifetimes are env-driven so each environment tunes without a code
	// change. docker-compose.yml sets them for the deployed stack, and these
	// fallbacks match it: 1 hour access, 30 day refresh.
	accessTTL := parseDurationOr("ACCESS_TOKEN_TTL", time.Hour)
	refreshTTL := parseDurationOr("REFRESH_TOKEN_TTL", 720*time.Hour)

	authRepo := authgw.NewRepository(db)
	authService := authgw.NewService(authRepo, publisher, jwtSecret, accessTTL, refreshTTL)
	authClient := authgw.NewLocalClient(authService)

	// plan-service is remote — HTTP routes for /plans and /plans/:id/checklists
	// proxy through plangw via gRPC. The adapter satisfies the in-process
	// interfaces that cross-domain consumers (insights, notes, calendar,
	// useranalytics, jobs) depend on.
	// No legacy gin handler: every plan and checklist endpoint is serialized, so
	// client is consumed directly by the typed operations.
	planGwClient := plangw.NewClient(registry)
	planAdapter := plangw.NewAdapter(planGwClient)
	// The one plan-access seam (ADR-0015): plan-service answers the relation,
	// and every plan-scoped route below asks this before doing anything else.
	planAccess := plangw.NewAccess(planGwClient)

	userAnalyticsRepo := useranalytics.NewRepository(db)
	userAnalyticsService := useranalytics.NewService(userAnalyticsRepo, planAdapter)

	// insights-service is remote — /api/insights/* proxies through insightsgw
	// via gRPC. The in-process implementation (internal/insights service +
	// repository, internal/discovery, and the checklist/search-term generators)
	// was deleted with this move rather than left alongside.
	insightsGwClient := insightsgw.NewClient(registry)

	notesRepo := notes.NewRepository(db)
	notesGen := ai.NewNotesGenerator()
	notesService := notes.NewService(notesRepo, notesGen, planAdapter, planAdapter)

	// The calendar domain runs IN-PROCESS (ADR-0009 §1) — calendar-service was
	// folded back in. It owns no data: the read model is assembled entirely from
	// plan-service's checklist items, reached through the SAME plan client
	// everything else here uses rather than a second connection of its own.
	calendarGwClient := calendargw.NewLocalClient(planGwClient, planAccess)

	// The plan page layout is gateway-LOCAL (FS-QMRB1, ADR-0021): its own
	// table here, no downstream call.
	planLayoutService := planlayout.NewService(planlayout.NewRepository(db))

	// The plan scratchpad is gateway-LOCAL too (FS-7VZMC R19): its own table,
	// with access answered by planAccess at the operation (R21).
	scratchpadService := scratchpad.NewService(scratchpad.NewRepository(db))

	// The Drawing board is gateway-LOCAL like the layout (FS-KP5R3 R14): one
	// per account in its own table, no downstream call. Its copies are
	// drawings in plan-service, behind planAccess (R27–R34).
	drawingBoardRepo := drawingboard.NewRepository(db)
	drawingBoardService := drawingboard.NewService(drawingBoardRepo)
	boardCopier := drawingboard.NewCopier(drawingBoardRepo, planGwClient, planAccess)

	// The role policy's feature check (FS-Y3QMN R12, ADR-0024): on a gated
	// operation the caller's role is read from users, every request, no cache.
	roleRepo := entitlements.NewRoleRepository(db)
	featureCheck := entitlements.NewCheck(policy, roleRepo)
	// One allowance ledger (R2): what the caller's role may do today reads its
	// count (R27), and planMyDay and orderCustomDayPlan reserve from it before
	// calling insights (R17, R18).
	allowanceStore := entitlements.NewAllowanceStore(db, nil)
	myEntitlements := entitlements.NewLookup(policy, roleRepo, allowanceStore, nil)
	allowances := entitlements.NewRoleAllowances(policy, roleRepo, allowanceStore)

	// Guests (FS-Y3QMN R20–R26): made with their one plan through plan-service,
	// bounded per IP in this process and per UTC day from users.
	guests := authgw.NewGuests(authService, guestPlans{plans: planGwClient}, policy, authgw.NewGuestLimiter(nil), nil)

	// --- PROTECTED ROUTES (auth middleware) ---

	protected := api.Group("")
	protected.Use(auth.AuthMiddleware())

	// --- SERIALIZED (typed) SURFACE — ADR-0002 plane 1 ---
	//
	// The ENTIRE users group — signup, signin, get-by-id, list — plus the profile
	// pair is served by typed huma handlers. Their legacy gin registrations are
	// deleted rather than left alongside: gin panics on duplicate route
	// registration, and serialization is replacement, not coexistence per path.
	//
	// Every other group here is still enveloped and is retrofitted group by group
	// under FS-0004. Until a group lands it is reachable but undocumented — a
	// stated trade, since the swaggo document that used to describe it was
	// removed outright (ADR-0006 §5).
	MountSerialized(router, APIDeps{
		Profile:    authClient,
		Users:      authClient,
		Plans:      planGwClient,
		Checklists: planGwClient,
		PlanAccess: planAccess,
		Members:    planGwClient,
		People:     planPeople{users: authRepo},
		Notes:      notesService,

		NoteComments: planGwClient,
		PlanDrawings: planGwClient,

		Suggestions:      insightsGwClient,
		VideoSuggestions: insightsGwClient,
		DayPlans:         insightsGwClient,
		CustomDayPlans:   insightsGwClient,
		NoteSummaries:    insightsGwClient,
		Analytics:        userAnalyticsService,
		Calendar:         calendarGwClient,
		PlanLayout:       planLayoutService,
		Scratchpad:       scratchpadService,
		DrawingBoard:     drawingBoardService,
		BoardCopies:      boardCopier,

		Entitlements:   featureCheck,
		MyEntitlements: myEntitlements,
		Allowances:     allowances,
		Guests:         guests,
	})

	// Plan routes are SERIALIZED (FS-0004, I-0016) and registered above via
	// MountSerialized. Their gin registrations are deleted, not left alongside.

	// Checklist routes are SERIALIZED (FS-0004, I-0017), registered above.

	// Analytics and insights routes are SERIALIZED (FS-0004, I-0019), registered
	// above via MountSerialized. Their gin registrations are deleted, not left
	// alongside: gin panics on duplicate route registration.

	// Notes routes are SERIALIZED (FS-0004, I-0018), registered above via
	// MountSerialized. Their gin registrations are deleted, not left alongside:
	// gin panics on duplicate route registration, and serialization is
	// replacement, not coexistence per path.

	// Calendar routes are SERIALIZED (FS-0004, I-0019), registered above.

	return router
}

// devOrigins are the local Next.js dev servers (main checkout + worktrees).
var devOrigins = []string{"http://localhost:3010", "http://localhost:3011", "http://localhost:3012"}

// corsConfig is the gateway's CORS policy. Wildcards are on so production can
// allow every Vercel deployment URL of the client with one entry:
// https://fireplace-*-kranti-nebhwanis-projects.vercel.app. Each URL embeds a
// per-deploy hash, so an exact origin breaks on every frontend deploy. One "*"
// per origin, matched as prefix + suffix, and the team-slug suffix means only
// this Vercel team's deployments can match.
func corsConfig() cors.Config {
	return cors.Config{
		AllowOrigins:     corsAllowedOrigins(),
		AllowWildcard:    true,
		AllowMethods:     []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Accept", "Authorization", "X-Requested-With"},
		ExposeHeaders:    []string{"Content-Length", "Content-Type"},
		AllowCredentials: true,
		MaxAge:           12 * time.Hour,
	}
}

// corsAllowedOrigins reads CORS_ALLOWED_ORIGINS as a comma-separated list of
// origins (scheme://host, no trailing slash). Unset or empty falls back to the
// local dev servers, so local development needs no configuration; production
// sets it to the deployed frontend's origin or a wildcard pattern for it (docker-compose.prod.yml).
func corsAllowedOrigins() []string {
	var origins []string
	for _, o := range strings.Split(os.Getenv("CORS_ALLOWED_ORIGINS"), ",") {
		if o = strings.TrimRight(strings.TrimSpace(o), "/"); o != "" {
			origins = append(origins, o)
		}
	}
	if len(origins) == 0 {
		return devOrigins
	}
	return origins
}

// parseDurationOr returns the parsed env var or fallback on error/empty.
// Accepts standard Go duration strings: "30m", "24h", "720h". No "d" suffix —
// use hours: 24h = 1 day, 168h = 7 days.
func parseDurationOr(env string, fallback time.Duration) time.Duration {
	v := os.Getenv(env)
	if v == "" {
		return fallback
	}
	d, err := time.ParseDuration(v)
	if err != nil {
		slog.Warn("invalid duration in env, using fallback", "env", env, "value", v, "error", err)
		return fallback
	}
	return d
}
