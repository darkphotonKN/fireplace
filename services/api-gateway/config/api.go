package config

import (
	"net/http"
	"strconv"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humagin"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/apierr"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/drawingboard"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/entitlements"
	authgw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/auth"
	calendargw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/calendar"
	plangw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/plan"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/insights"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/notes"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/planlayout"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/scratchpad"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/useranalytics"
	"github.com/gin-gonic/gin"
)

// The serialized (typed) API surface — ADR-0002 plane 1.
//
// THE SPLIT THAT MAKES CODE-FIRST GENERATION POSSIBLE:
//
//	SetupRouter(db, registry)  = WIRING. Needs Postgres, RabbitMQ and an API
//	                             key. Cannot run in CI.
//	RegisterAPI(engine, deps)  = REGISTRATION. Pure. Reads type signatures only.
//	                             cmd/openapi calls THIS to emit the spec.
//
// Without the split, generating openapi.yaml would mean booting the whole
// gateway — so the spec could never be regenerated in CI, and the
// regenerate-and-diff gate ADR-0002 mandates would be unenforceable.
// Handlers may be nil: registration never invokes them.

func init() {
	// Every huma-generated error becomes RFC 9457 problem+json with a domain
	// code (ADR-0004). This covers huma's own errors (validation, 404, 422) —
	// handler-returned errors already come back as *apierr.Problem.
	huma.NewError = func(status int, msg string, errs ...error) huma.StatusError {
		return humaProblem(nil, status, msg)
	}
	// huma raises its own errors through this one when it has the request in
	// hand (body limit, validation), so the operation can choose a code: a 413
	// on an operation capped through apierr.LimitBody carries that operation's
	// code instead of INTERNAL_ERROR (FS-KP5R3 R63).
	huma.NewErrorWithContext = func(ctx huma.Context, status int, msg string, errs ...error) huma.StatusError {
		var op *huma.Operation
		if ctx != nil {
			op = ctx.Operation()
		}
		return humaProblem(op, status, msg)
	}
}

// humaProblem is the problem+json for an error huma raised itself while
// serving op (nil when huma has no operation in hand).
func humaProblem(op *huma.Operation, status int, msg string) *apierr.Problem {
	p := apierr.ProblemFor("request", nil)
	p.Status = status
	p.Title = statusTitle(status)
	p.Detail = apierr.DetailForOperation(op, status, msg)
	p.Code = apierr.CodeForOperation(op, status)
	p.Errors = []*huma.ErrorDetail{}
	return p
}

// APIDeps is the (currently tiny) set of collaborators serialized operations
// need. Nil is legal — spec generation constructs none of them.
type APIDeps struct {
	Profile    authgw.ProfileClient
	Users      authgw.UsersClient
	Plans      plangw.PlansClient
	Checklists plangw.ChecklistsClient

	// PlanAccess is the one plan-access seam (ADR-0015) every plan-scoped
	// operation asks first: plans, checklists, notes and insights here, and the
	// calendar through its LocalClient. Nil refuses every plan-scoped request
	// with 403; it never allows.
	PlanAccess *plangw.Access

	// Members is plan-service's member half, and People resolves member ids
	// and emails against the gateway's users table (FS-12ZMF R15–R21).
	Members plangw.MembersClient
	People  plangw.People

	// NoteComments is plan-service's comment half (FS-65B3N); authors are
	// named through People.
	NoteComments plangw.NoteCommentsClient

	// PlanDrawings is plan-service's drawing half (FS-KP5R3 R47): a plan
	// drawing's document, save and thumbnail, behind PlanAccess.
	PlanDrawings plangw.PlanDrawingsClient

	// Notes is a gateway-LOCAL domain: unlike the fields above it is not a
	// downstream client but this service's own service object.
	Notes notes.NotesService

	// insights is served in-process today; these two seams are what the gRPC
	// repoint will swap out (ADR-0002 slice ⓪ established the contract first).
	// Two, not one: the router builds a separate service per generator.
	Suggestions      insights.SuggestionsService
	VideoSuggestions insights.VideoSuggestionsService
	// DayPlans serves the day plan (FS-02JBZ), through the insights-service
	// gRPC client.
	DayPlans insights.DayPlanService
	// CustomDayPlans serves the hand-built day plan and its pickable items
	// (FS-QVWTD), through the same insights-service gRPC client.
	CustomDayPlans insights.CustomDayPlanService
	// NoteSummaries serves the AI note summary (FS-PGG2N R38), through the
	// insights-service gRPC client.
	NoteSummaries insights.NoteSummaryService

	// Analytics may be nil — its operation answers 501 before consulting it.
	Analytics useranalytics.AnalyticsService

	Calendar calendargw.CalendarClient

	// PlanLayout is gateway-LOCAL like Notes: the plan page layout, one per
	// account, in the gateway's own table (FS-QMRB1, ADR-0021).
	PlanLayout planlayout.PlanLayoutService

	// Scratchpad is gateway-LOCAL like Notes: one shared scratchpad per plan in
	// the gateway's own table, behind PlanAccess (FS-7VZMC R19, R21).
	Scratchpad scratchpad.ScratchpadService

	// DrawingBoard is gateway-LOCAL like PlanLayout: one Drawing board per
	// account in the gateway's own table (FS-KP5R3 R14, ADR-0022).
	DrawingBoard drawingboard.DrawingBoardService
	// BoardCopies saves the board into a plan: the copy in plan-service, the
	// link in the board's row, behind the plan-access seam (FS-KP5R3 R27–R34).
	BoardCopies drawingboard.BoardCopyService

	// Entitlements is the feature check every protected operation runs after
	// authentication (FS-Y3QMN R12, ADR-0024). Nil refuses every gated
	// operation with 503; it never allows.
	Entitlements *entitlements.Check
	// MyEntitlements answers getEntitlements (FS-Y3QMN R27). Nil answers 503.
	MyEntitlements entitlements.Reader
	// Allowances counts planMyDay and orderCustomDayPlan against the caller's
	// role's daily limit (FS-Y3QMN R17, R18). Nil counts nothing.
	Allowances insights.Allowances

	// Guests makes guests and claims them (FS-Y3QMN R20–R26).
	Guests authgw.GuestsClient
}

// Doc surface paths. Public by design: the contract is browsable without a
// token, and every operation appears whether or not it needs one.
const (
	// BearerAuth names the security scheme protected operations reference.
	BearerAuth = "bearerAuth"

	OpenAPIPath = "/api/openapi"
	DocsPath    = "/api/docs"
)

// Protected adapts the gateway's gin auth middleware into a per-operation Huma
// middleware, and bridges the identity it sets onto the typed handler context.
//
// Why per-operation rather than scoping the whole API to a gin group: huma
// registers on the ENGINE here, so one document can hold public AND protected
// operations. humagin.NewWithGroup — which this used to use — scopes every
// operation to a single group, which cannot express a surface with both, and
// forced the docs onto a separately hand-mounted route to escape the auth
// middleware.
//
// mw is invoked directly rather than through gin's chain: the middleware
// writes-and-aborts on failure and falls through on success, so there is no
// chain to re-enter.
func Protected(mws ...gin.HandlerFunc) func(huma.Context, func(huma.Context)) {
	return func(ctx huma.Context, next func(huma.Context)) {
		gc := humagin.Unwrap(ctx)
		for _, mw := range mws {
			if mw == nil {
				return // fail closed
			}
			mw(gc)
			if gc.IsAborted() {
				return
			}
		}
		next(ctx)
	}
}

// Secured is the Security value every protected operation must carry. Kept next
// to Protected: an operation that runs the middleware but omits this publishes a
// contract saying it is public, then answers 401.
var Secured = []map[string][]string{{BearerAuth: {}}}

// RegisterAPI mounts a huma API on the ENGINE and registers every serialized
// operation. Handlers may be nil: registration never invokes them.
func RegisterAPI(engine *gin.Engine, deps APIDeps, protect func(huma.Context, func(huma.Context))) huma.API {
	cfg := huma.DefaultConfig("Fireplace API", "1.0.0")
	cfg.Info.Description = "The HTTP surface of the Fireplace api-gateway. " +
		"This document is generated from the typed handlers and is the only " +
		"description of the API — there is no second, hand-written one. " +
		"Endpoints not listed here are not yet serialized (FS-0004); they are " +
		"reachable but undocumented until their group lands."

	// huma's built-in doc surface, served on the engine and therefore public.
	// Replaces a hand-rolled HTML page: the renderer is now huma's default
	// (Stoplight Elements), which is also the house that makes Spectral — the
	// linter already in this repo's gates.
	cfg.OpenAPIPath = OpenAPIPath
	cfg.DocsPath = DocsPath

	// Operations declare their FULL path, so the document describes the real
	// URL without a Servers indirection.
	//
	// huma's default CreateHooks install a SchemaLinkTransformer that injects a
	// `$schema` member into every response body. That would publish an 8th field
	// on ProfileResponse, where FS-0002 §Requirements 6 specifies exactly seven.
	// The contract is a designed artifact; the framework does not get to add to it.
	cfg.CreateHooks = nil

	// Declare HOW to authenticate, in the document itself. Without this the
	// contract lists protected operations but never says they need a token — no
	// padlock in the docs, nowhere to paste credentials in try-it, and a
	// generated client unaware auth exists.
	cfg.Components.SecuritySchemes = map[string]*huma.SecurityScheme{
		BearerAuth: {
			Type:         "http",
			Scheme:       "bearer",
			BearerFormat: "JWT",
			Description:  "Access token sent as `Authorization: Bearer <token>`.",
		},
	}

	api := humagin.New(engine, cfg)
	authgw.RegisterOperations(api, deps.Profile, protect, Secured)
	authgw.RegisterUsersOperations(api, deps.Users, protect, Secured)
	plangw.RegisterPlanOperations(api, deps.Plans, deps.PlanAccess, protect, Secured)
	plangw.RegisterChecklistOperations(api, deps.Checklists, deps.PlanAccess, protect, Secured)
	plangw.RegisterNoteCommentOperations(api, deps.NoteComments, deps.People, deps.PlanAccess, protect, Secured)
	plangw.RegisterMemberOperations(api, deps.Members, deps.People, deps.PlanAccess, protect, Secured)
	plangw.RegisterDrawingOperations(api, deps.PlanDrawings, deps.PlanAccess, protect, Secured)
	notes.RegisterNotesOperations(api, deps.Notes, deps.PlanAccess, protect, Secured)
	insights.RegisterInsightsOperations(api, deps.Suggestions, deps.VideoSuggestions, deps.PlanAccess, protect, Secured)
	insights.RegisterDayPlanOperations(api, deps.DayPlans, deps.PlanAccess, deps.Allowances, protect, Secured)
	insights.RegisterCustomDayPlanOperations(api, deps.CustomDayPlans, deps.PlanAccess, deps.Allowances, protect, Secured)
	insights.RegisterNoteSummaryOperations(api, deps.NoteSummaries, deps.PlanAccess, protect, Secured)
	useranalytics.RegisterAnalyticsOperations(api, deps.Analytics, protect, Secured)
	calendargw.RegisterCalendarOperations(api, deps.Calendar, protect, Secured)
	planlayout.RegisterPlanLayoutOperations(api, deps.PlanLayout, protect, Secured)
	scratchpad.RegisterScratchpadOperations(api, deps.Scratchpad, deps.PlanAccess, protect, Secured)
	drawingboard.RegisterDrawingBoardOperations(api, deps.DrawingBoard, protect, Secured)
	drawingboard.RegisterBoardCopyOperations(api, deps.BoardCopies, protect, Secured)
	authgw.RegisterGuestOperations(api, deps.Guests, protect, Secured)
	entitlements.RegisterEntitlementsOperations(api, deps.MyEntitlements, protect, Secured)
	documentRoleRefusals(api)
	return api
}

// documentRoleRefusals adds the role policy's refusals to the contract
// (FS-Y3QMN R15): 403 on every operation the catalog gates, and 429 on every
// operation an allowance counts, where the operation doesn't document them
// already. From the catalog, after registration, so no package lists them
// itself. The response is the operation's own problem+json shape.
func documentRoleRefusals(api huma.API) {
	for _, item := range api.OpenAPI().Paths {
		for _, op := range []*huma.Operation{item.Get, item.Post, item.Put, item.Patch, item.Delete} {
			if op == nil {
				continue
			}
			if _, gated := entitlements.FeatureFor(op.OperationID); gated {
				documentError(op, http.StatusForbidden)
			}
			if _, counted := entitlements.AllowanceFor(op.OperationID); counted {
				documentError(op, http.StatusTooManyRequests)
			}
		}
	}
}

// documentError documents status on op with the content of the error
// response huma already documents on it (every operation has a 500).
func documentError(op *huma.Operation, status int) {
	key := strconv.Itoa(status)
	if _, ok := op.Responses[key]; ok {
		return
	}
	model, ok := op.Responses[strconv.Itoa(http.StatusInternalServerError)]
	if !ok {
		panic("documentRoleRefusals: " + op.OperationID + " documents no 500 to copy")
	}
	op.Responses[key] = &huma.Response{Description: http.StatusText(status), Content: model.Content}
	op.Errors = append(op.Errors, status)
}

// MountSerialized is the one line SetupRouter needs. The protected chain is
// authentication, then the role policy's feature check (FS-Y3QMN R12).
func MountSerialized(engine *gin.Engine, deps APIDeps) huma.API {
	authenticate := Protected(auth.ProblemMiddleware(), auth.BridgeIdentity())
	protect := func(ctx huma.Context, next func(huma.Context)) {
		authenticate(ctx, func(ctx huma.Context) { deps.Entitlements.Middleware(ctx, next) })
	}
	return RegisterAPI(engine, deps, protect)
}

func statusTitle(status int) string {
	switch status {
	case 400:
		return "Bad Request"
	case 401:
		return "Unauthorized"
	case 403:
		return "Forbidden"
	case 404:
		return "Not Found"
	case 409:
		return "Conflict"
	case 413:
		return "Request Entity Too Large"
	case 422:
		return "Unprocessable Entity"
	case 429:
		return "Too Many Requests"
	default:
		return "Internal Server Error"
	}
}
