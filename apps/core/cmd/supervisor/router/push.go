package router

import (
	"crypto/rand"
	"encoding/base64"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"unicode/utf8"

	"nexus/cmd/supervisor/constants"
	"nexus/internal/protocol"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
)

// 웹 푸시 알림 — 세션 쿠키로 부르는 쪽(구독·수신 설정·송신 키·받은 알림). 보내기 = pushSend.go. 약속 = REF-web-push-api.md

const (
	pushSendKeyPrefix = "nxs_"
	pushSendKeyMax    = 16
	pushKeyNameMax    = 40
	pushSubMax        = 20 // 사람마다 구독 수 — 보낼 때마다 구독 수만큼 요청이 나가므로 막아 둔다
	pushInboxSize     = 30
	pushInboxSizeMax  = 100
)

// 구독 endpoint로 받는 푸시 서비스 호스트(끝 일치).
// 재발 방지: 서버가 사용자가 준 주소로 요청을 보내므로 이 목록을 풀면 안쪽 주소로 요청을 보내게 할 수 있다(SSRF)
var pushHosts = []string{"fcm.googleapis.com", ".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com"}

func (r *supervisorRouter) mountPush(e *echo.Group) {
	g := e.Group("/push")
	g.GET("/config", r.pushConfig)
	g.PUT("/subscription", r.putPushSubscription)
	g.DELETE("/subscription", r.deletePushSubscription)
	g.PUT("/on", r.setPushOn)
	g.PUT("/zones/:id/mute", r.setPushZoneMute)
	g.GET("/send-keys", r.listPushSendKeys)
	g.POST("/send-keys", r.createPushSendKey)
	g.PATCH("/send-keys/:id", r.renamePushSendKey)
	g.DELETE("/send-keys/:id", r.deletePushSendKey)
	g.GET("/inbox", r.listPushInbox)
	g.POST("/inbox/read", r.readPushInbox)
	g.DELETE("/inbox/:id", r.deletePushInboxItem)
	g.DELETE("/inbox", r.clearPushInbox)
	g.POST("/send", r.pushSend)      // 송신 키(pushSend.go)
	g.GET("/targets", r.pushTargets) // 송신 키 또는 세션
}

// ===== 설정 =====

type pushConfigResponse struct {
	VapidPublicKey string             `json:"vapidPublicKey"` // "" = 서버 푸시 끔
	PushKey        string             `json:"pushKey"`
	PushOn         bool               `json:"pushOn"`
	MutedZones     []int64            `json:"mutedZones"`
	Zones          []pushZoneResponse `json:"zones"` // 내가 닿는 구역(설정 탭)
	Unread         int64              `json:"unread"`
}

type pushZoneResponse struct {
	ID           int64  `json:"id"`
	Name         string `json:"name"`
	Board        string `json:"board"` // 탁자 이름("" = 이름 없음, boardDefault면 기본 탁자)
	BoardDefault bool   `json:"boardDefault"`
	Owner        string `json:"owner"` // 탁자 주인 닉네임
	Own          bool   `json:"own"`   // 내 탁자
	Members      int64  `json:"members"`
	Muted        bool   `json:"muted"`
}

func readPushConfig(c echo.Context, userID int64) pushConfigResponse {
	ctx, q := c.Request().Context(), TxQueries(c)
	user, err := q.GetUser(ctx, userID)
	if errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(401, "로그인 절차가 필요합니다"))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	muted, err := q.ListPushMutedZones(ctx, userID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if muted == nil {
		muted = []int64{}
	}
	rows, err := q.ListPushZones(ctx, userID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	zones := make([]pushZoneResponse, 0, len(rows))
	for _, z := range rows {
		zones = append(zones, pushZoneResponse{ID: z.ID, Name: z.Name, Board: z.BoardName, BoardDefault: z.BoardDefault, Owner: z.OwnerNickname, Own: z.Own, Members: z.Members, Muted: z.Muted})
	}
	return pushConfigResponse{VapidPublicKey: constants.GetEnv().VapidPublic, PushKey: user.PushKey, PushOn: user.PushOn, MutedZones: muted, Zones: zones, Unread: pushUnread(c, userID)}
}

func pushUnread(c echo.Context, userID int64) int64 {
	n, err := TxQueries(c).CountPushUnread(c.Request().Context(), userID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return n
}

// 아래 API는 손님에게도 연다(P2(손님 포함) = 받기만) — 송신 키만 requireSession
func (r *supervisorRouter) pushConfig(c echo.Context) error {
	sess := r.requireVisitor(c)
	return c.JSON(http.StatusOK, readPushConfig(c, sess.Data.ID))
}

type pushOnRequest struct {
	On *bool `json:"on" validate:"required"`
}

func (r *supervisorRouter) setPushOn(c echo.Context) error {
	sess := r.requireVisitor(c)
	body := bindBody[pushOnRequest](c)
	if err := TxQueries(c).SetPushOn(c.Request().Context(), supervisordb.SetPushOnParams{ID: sess.Data.ID, PushOn: *body.On}); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.JSON(http.StatusOK, readPushConfig(c, sess.Data.ID))
}

type pushMuteRequest struct {
	Muted *bool `json:"muted" validate:"required"`
}

// setPushZoneMute: 내가 닿는 구역만(주인이거나 구역 사람) — 그 밖은 구역이 있는지도 알려 주지 않음
func (r *supervisorRouter) setPushZoneMute(c echo.Context) error {
	sess := r.requireVisitor(c)
	userID, zoneID := sess.Data.ID, paramID(c)
	body := bindBody[pushMuteRequest](c)
	ctx, q := c.Request().Context(), TxQueries(c)
	ok, err := q.PushZoneReachable(ctx, supervisordb.PushZoneReachableParams{UserID: userID, ZoneID: zoneID})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if !ok {
		panic(web.Err(404, "구역을 찾을 수 없습니다"))
	}
	if *body.Muted {
		err = q.MutePushZone(ctx, supervisordb.MutePushZoneParams{UserID: userID, ZoneID: zoneID})
	} else {
		err = q.UnmutePushZone(ctx, supervisordb.UnmutePushZoneParams{UserID: userID, ZoneID: zoneID})
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.JSON(http.StatusOK, readPushConfig(c, userID))
}

// ===== 구독 =====

type pushSubscriptionRequest struct {
	Endpoint string `json:"endpoint" validate:"required"`
	Keys     struct {
		P256dh string `json:"p256dh"`
		Auth   string `json:"auth"`
	} `json:"keys"`
}

// pushEndpointOK: https + 푸시 서비스 호스트만. extra(시험용 host:port)는 http도 받는다
func pushEndpointOK(raw string, extra []string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" || u.User != nil || len(raw) > 2048 {
		return false
	}
	host := strings.ToLower(u.Host)
	for _, h := range extra {
		if host == h && (u.Scheme == "http" || u.Scheme == "https") {
			return true
		}
	}
	if u.Scheme != "https" || u.Port() != "" && u.Port() != "443" {
		return false
	}
	name := strings.ToLower(u.Hostname())
	for _, h := range pushHosts {
		if name == strings.TrimPrefix(h, ".") || (strings.HasPrefix(h, ".") && strings.HasSuffix(name, h)) {
			return true
		}
	}
	return false
}

// pushKeyBytes: 브라우저가 주는 구독 키(base64url, 패딩 있을 수도) -> 바이트
func pushKeyBytes(s string) []byte {
	b, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(s, "="))
	if err != nil {
		if b, err = base64.RawStdEncoding.DecodeString(strings.TrimRight(s, "=")); err != nil {
			return nil
		}
	}
	return b
}

// putPushSubscription: 같은 endpoint가 있으면 주인·세션을 지금 로그인으로 바꾼다(N5(구독 주인))
func (r *supervisorRouter) putPushSubscription(c echo.Context) error {
	sess := r.requireVisitor(c)
	userID := sess.Data.ID
	body := bindBody[pushSubscriptionRequest](c)
	if !pushEndpointOK(body.Endpoint, constants.GetEnv().PushExtraHosts) {
		panic(web.Err(400, "받을 수 없는 구독 주소입니다"))
	}
	if p := pushKeyBytes(body.Keys.P256dh); len(p) != 65 || p[0] != 4 {
		panic(web.Err(400, "잘못된 구독 키입니다"))
	}
	if len(pushKeyBytes(body.Keys.Auth)) != 16 {
		panic(web.Err(400, "잘못된 구독 키입니다"))
	}
	ctx, q := c.Request().Context(), TxQueries(c)
	others, err := q.CountPushSubscriptions(ctx, supervisordb.CountPushSubscriptionsParams{UserID: userID, Endpoint: body.Endpoint})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if others >= pushSubMax {
		panic(web.Err(400, "알림을 받는 브라우저가 너무 많습니다. 안 쓰는 기기에서 로그아웃하세요"))
	}
	ua := c.Request().UserAgent()
	if len(ua) > 512 {
		ua = ua[:512]
	}
	if err := q.UpsertPushSubscription(ctx, supervisordb.UpsertPushSubscriptionParams{
		UserID: userID, SessionID: sessionLogin(sess), Endpoint: body.Endpoint, P256dh: body.Keys.P256dh, Auth: body.Keys.Auth, UserAgent: ua,
	}); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.JSON(http.StatusOK, map[string]any{})
}

type pushUnsubscribeRequest struct {
	Endpoint string `json:"endpoint" validate:"required"`
}

func (r *supervisorRouter) deletePushSubscription(c echo.Context) error {
	sess := r.requireVisitor(c)
	body := bindBody[pushUnsubscribeRequest](c)
	if err := TxQueries(c).DeletePushSubscription(c.Request().Context(), supervisordb.DeletePushSubscriptionParams{Endpoint: body.Endpoint, UserID: sess.Data.ID}); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.JSON(http.StatusOK, map[string]any{})
}

// ===== 송신 키 =====

type pushSendKeyResponse struct {
	ID         int64  `json:"id"`
	Name       string `json:"name"`
	CreatedAt  int64  `json:"createdAt"`
	LastUsedAt *int64 `json:"lastUsedAt"`
	Key        string `json:"key,omitempty"` // 만들 때만
}

func newPushSendKeyResponse(k supervisordb.PushSendKey) pushSendKeyResponse {
	out := pushSendKeyResponse{ID: k.ID, Name: k.Name, CreatedAt: unixOf(k.CreatedAt)}
	if k.LastUsedAt.Valid {
		t := k.LastUsedAt.Time.Unix()
		out.LastUsedAt = &t
	}
	return out
}

func newPushSendKey() string {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return pushSendKeyPrefix + base64.RawURLEncoding.EncodeToString(b)
}

func validPushSendKey(k string) bool {
	raw, ok := strings.CutPrefix(k, pushSendKeyPrefix)
	if !ok {
		return false
	}
	b, err := base64.RawURLEncoding.DecodeString(raw)
	return err == nil && len(b) == 32
}

type pushKeyNameRequest struct {
	Name string `json:"name"`
}

func checkPushKeyName(raw string) string {
	name := strings.TrimSpace(raw)
	if n := utf8.RuneCountInString(name); n < 1 || n > pushKeyNameMax {
		panic(web.Err(400, "이름은 1~%d자입니다", pushKeyNameMax))
	}
	return name
}

func (r *supervisorRouter) listPushSendKeys(c echo.Context) error {
	sess := r.requireSession(c)
	rows, err := TxQueries(c).ListPushSendKeys(c.Request().Context(), sess.Data.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	out := make([]pushSendKeyResponse, 0, len(rows))
	for _, k := range rows {
		out = append(out, newPushSendKeyResponse(k))
	}
	return c.JSON(http.StatusOK, out)
}

// createPushSendKey: 키 원문은 이 응답에만 — 서버에는 해시만 남는다
func (r *supervisorRouter) createPushSendKey(c echo.Context) error {
	sess := r.requireSession(c)
	userID := sess.Data.ID
	name := checkPushKeyName(bindBody[pushKeyNameRequest](c).Name)
	ctx, q := c.Request().Context(), TxQueries(c)
	n, err := q.CountPushSendKeys(ctx, userID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if n >= pushSendKeyMax {
		panic(web.Err(400, "송신 키는 %d개까지 만들 수 있습니다", pushSendKeyMax))
	}
	key := newPushSendKey()
	row, err := q.CreatePushSendKey(ctx, supervisordb.CreatePushSendKeyParams{UserID: userID, Name: name, KeyHash: apiKeyHash(key)})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	out := newPushSendKeyResponse(row)
	out.Key = key
	return c.JSON(http.StatusOK, out)
}

func (r *supervisorRouter) renamePushSendKey(c echo.Context) error {
	sess := r.requireSession(c)
	name := checkPushKeyName(bindBody[pushKeyNameRequest](c).Name)
	row, err := TxQueries(c).RenamePushSendKey(c.Request().Context(), supervisordb.RenamePushSendKeyParams{ID: paramID(c), UserID: sess.Data.ID, Name: name})
	if errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(404, "송신 키를 찾을 수 없습니다"))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.JSON(http.StatusOK, newPushSendKeyResponse(row))
}

func (r *supervisorRouter) deletePushSendKey(c echo.Context) error {
	sess := r.requireSession(c)
	n, err := TxQueries(c).DeletePushSendKey(c.Request().Context(), supervisordb.DeletePushSendKeyParams{ID: paramID(c), UserID: sess.Data.ID})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if n == 0 {
		panic(web.Err(404, "송신 키를 찾을 수 없습니다"))
	}
	return c.JSON(http.StatusOK, map[string]any{})
}

// ===== 받은 알림 =====

type pushInboxItem struct {
	ID         int64  `json:"id"`
	SenderName string `json:"senderName"`
	Title      string `json:"title"`
	Body       string `json:"body"`
	Link       string `json:"link"`
	ReadAt     *int64 `json:"readAt"`
	CreatedAt  int64  `json:"createdAt"`
}

type pushInboxResponse struct {
	Items  []pushInboxItem `json:"items"`
	Unread int64           `json:"unread"`
}

type pushUnreadResponse struct {
	Unread int64 `json:"unread"`
}

func unixPtr(t pgtype.Timestamptz) *int64 {
	if !t.Valid {
		return nil
	}
	v := t.Time.Unix()
	return &v
}

func (r *supervisorRouter) listPushInbox(c echo.Context) error {
	sess := r.requireVisitor(c)
	before, _ := strconv.ParseInt(c.QueryParam("before"), 10, 64)
	size := pushInboxSize
	if n, err := strconv.Atoi(c.QueryParam("size")); err == nil && n > 0 {
		size = min(n, pushInboxSizeMax)
	}
	rows, err := TxQueries(c).ListPushInbox(c.Request().Context(), supervisordb.ListPushInboxParams{UserID: sess.Data.ID, Before: max(before, 0), Size: int32(size)})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	out := pushInboxResponse{Items: make([]pushInboxItem, 0, len(rows)), Unread: pushUnread(c, sess.Data.ID)}
	for _, m := range rows {
		out.Items = append(out.Items, pushInboxItem{ID: m.ID, SenderName: m.SenderName, Title: m.Title, Body: m.Body, Link: m.Link, ReadAt: unixPtr(m.ReadAt), CreatedAt: unixOf(m.CreatedAt)})
	}
	return c.JSON(http.StatusOK, out)
}

// pushInboxChanged: 바뀐 뒤의 안 읽은 수를 응답하고, 커밋 뒤 그 사람의 탭에 PUSH:CHANGE
func (r *supervisorRouter) pushInboxChanged(c echo.Context, userID int64) error {
	out := pushUnreadResponse{Unread: pushUnread(c, userID)}
	AfterCommit(c, func() { r.publishUser(userID, protocol.MsgPushChange, protocol.PushChangeEvent{Unread: out.Unread}) })
	return c.JSON(http.StatusOK, out)
}

type pushReadRequest struct {
	IDs *[]int64 `json:"ids"` // 없음 = 전부
}

func (r *supervisorRouter) readPushInbox(c echo.Context) error {
	sess := r.requireVisitor(c)
	userID := sess.Data.ID
	body := bindBody[pushReadRequest](c)
	ctx, q := c.Request().Context(), TxQueries(c)
	var err error
	if body.IDs == nil {
		err = q.MarkAllPushRead(ctx, userID)
	} else {
		err = q.MarkPushRead(ctx, supervisordb.MarkPushReadParams{UserID: userID, Ids: *body.IDs})
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return r.pushInboxChanged(c, userID)
}

func (r *supervisorRouter) deletePushInboxItem(c echo.Context) error {
	sess := r.requireVisitor(c)
	n, err := TxQueries(c).DeletePushInboxItem(c.Request().Context(), supervisordb.DeletePushInboxItemParams{ID: paramID(c), UserID: sess.Data.ID})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if n == 0 {
		panic(web.Err(404, "알림을 찾을 수 없습니다"))
	}
	return r.pushInboxChanged(c, sess.Data.ID)
}

func (r *supervisorRouter) clearPushInbox(c echo.Context) error {
	sess := r.requireVisitor(c)
	if err := TxQueries(c).ClearPushInbox(c.Request().Context(), sess.Data.ID); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return r.pushInboxChanged(c, sess.Data.ID)
}
