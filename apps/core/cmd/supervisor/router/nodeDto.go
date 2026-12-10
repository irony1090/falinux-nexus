package router

import (
	"nexus/internal/patch"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
)

// node 요청/응답 DTO + DTO↔pgtype 변환. 핸들러는 node.go, PATCH 래퍼는 internal/patch.
// 변환 헬퍼가 여기 남는 이유: pgtype 전용(worker는 SQLite Null* 라 공유 불가).

type nodeCreateRequest struct {
	Kind      string  `json:"kind" validate:"required,oneof=FOLDER SCRIPT"`
	ParentID  *int64  `json:"parentId"` // null=루트
	Name      string  `json:"name" validate:"required"`
	Ord       *int64  `json:"ord"`       // null=형제 끝에 append(핸들러 계산)
	DeviceKey *string `json:"deviceKey"` // FOLDER 전용
	Content   *string `json:"content"`   // SCRIPT 전용
}

type nodePatchRequest struct {
	Name      patch.Field[string] `json:"name"`
	Ord       patch.Field[int64]  `json:"ord"`
	ParentID  patch.Field[int64]  `json:"parentId"`
	DeviceKey patch.Field[string] `json:"deviceKey"`
	Content   patch.Field[string] `json:"content"`
}

// bindCreateRequest는 요청을 nodeCreateRequest로 바인딩·검증한다(실패=panic 400).
// 라우터가 panic-style이라 error 대신 구조체만 돌려줘 핸들러를 한 줄로 만든다.
func bindCreateRequest(c echo.Context) nodeCreateRequest {
	var body nodeCreateRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	if err := c.Validate(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	return body
}

// bindPatchRequest는 요청을 nodePatchRequest로 바인딩한다(실패=panic 400).
// patch 필드는 전부 옵셔널이라 validate 태그가 없어, NOT NULL 컬럼 가드만 직접 건다.
func bindPatchRequest(c echo.Context) nodePatchRequest {
	var body nodePatchRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	if body.Name.Set && body.Name.Value == nil {
		panic(web.Err(400, "name은 null이 될 수 없습니다"))
	}
	if body.Ord.Set && body.Ord.Value == nil {
		panic(web.Err(400, "ord는 null이 될 수 없습니다"))
	}
	return body
}

// toParams는 PATCH 요청을 PatchNodeParams로 변환한다.
//   - name/ord(NOT NULL): Set+값일 때만 채우고 아니면 skip(narg NULL → SQL COALESCE가 기존값 유지)
//   - nullable 필드: set_* 플래그 + 값(NULL 포함). 플래그로 skip/갱신 구분
func (body nodePatchRequest) toParams(id, ownerID int64) supervisordb.PatchNodeParams {
	p := supervisordb.PatchNodeParams{ID: id, OwnerUserID: ownerID}
	if body.Name.Set {
		p.Name = pgtype.Text{String: *body.Name.Value, Valid: true}
	}
	if body.Ord.Set {
		p.Ord = pgtype.Int8{Int64: *body.Ord.Value, Valid: true}
	}
	p.SetParent, p.ParentID = patchInt8(body.ParentID)
	p.SetDevice, p.DeviceKey = patchText(body.DeviceKey)
	p.SetContent, p.Content = patchText(body.Content)
	return p
}

type nodeResponse struct {
	ID        int64   `json:"id"`
	ParentID  *int64  `json:"parentId"`
	OwnerID   int64   `json:"ownerUserId"` // 같은 소유자 판정(잘라내기 붙여넣기) — CP3(붙여넣기 제약)
	Kind      string  `json:"kind"`
	Name      string  `json:"name"`
	Ord       int64   `json:"ord"`
	DeviceKey *string `json:"deviceKey"`
	Content   *string `json:"content"`
	CreatedAt int64   `json:"createdAt"`
	UpdatedAt *int64  `json:"updatedAt"`

	Permission *int16 `json:"permission,omitempty"` // 요청 계정의 단계(supervisordb.Perm*). 계정 기준이라 REST 응답에만(토픽 발행 땐 nil)

	OwnerNickname *string `json:"ownerNickname,omitempty"` // 남의 노드 응답만(지금은 getNode)
	ParentVisible *bool   `json:"parentVisible,omitempty"` // GET /nodes/:id만: 요청 계정이 parent를 볼 수 있나 — SD9(경로 줄 멈춤)
}

func newNodeResponse(n supervisordb.Node) nodeResponse {
	r := nodeResponse{ID: n.ID, OwnerID: n.OwnerUserID, Kind: n.Kind, Name: n.Name}
	if n.ParentID.Valid {
		v := n.ParentID.Int64
		r.ParentID = &v
	}
	r.Ord = n.Ord
	if n.DeviceKey.Valid {
		v := n.DeviceKey.String
		r.DeviceKey = &v
	}
	if n.Content.Valid {
		v := n.Content.String
		r.Content = &v
	}
	if n.CreatedAt.Valid {
		r.CreatedAt = n.CreatedAt.Time.Unix()
	}
	if n.UpdatedAt.Valid {
		t := n.UpdatedAt.Time.Unix()
		r.UpdatedAt = &t
	}
	return r
}

func withNodePermission(r nodeResponse, perm int16) nodeResponse {
	r.Permission = &perm
	return r
}

// newOwnedNodeResponses는 소유한 노드 목록(루트)을 소유자 단계로 변환한다.
func newOwnedNodeResponses(ns []supervisordb.Node) []nodeResponse {
	out := make([]nodeResponse, len(ns))
	for i, n := range ns {
		out[i] = withNodePermission(newNodeResponse(n), supervisordb.PermOwner)
	}
	return out
}

func newVisibleNodeResponses(rows []supervisordb.ListChildrenVisibleRow) []nodeResponse {
	out := make([]nodeResponse, len(rows))
	for i, row := range rows {
		out[i] = withNodePermission(newNodeResponse(row.Node), row.Permission)
	}
	return out
}

// ===== DTO ↔ pgtype 변환 =====

func int8Ptr(p *int64) pgtype.Int8 {
	if p == nil {
		return pgtype.Int8{}
	}
	return pgtype.Int8{Int64: *p, Valid: true}
}

func textPtr(p *string) pgtype.Text {
	if p == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *p, Valid: true}
}

// patch.Field[T] → (set_* 플래그, pgtype 값). 플래그 false면 값은 무시된다.
func patchText(p patch.Field[string]) (bool, pgtype.Text) {
	if !p.Set {
		return false, pgtype.Text{}
	}
	if p.Value == nil {
		return true, pgtype.Text{} // Valid:false = NULL
	}
	return true, pgtype.Text{String: *p.Value, Valid: true}
}

func patchInt8(p patch.Field[int64]) (bool, pgtype.Int8) {
	if !p.Set {
		return false, pgtype.Int8{}
	}
	if p.Value == nil {
		return true, pgtype.Int8{}
	}
	return true, pgtype.Int8{Int64: *p.Value, Valid: true}
}
