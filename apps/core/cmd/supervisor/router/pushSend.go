package router

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"nexus/cmd/supervisor/constants"
	"nexus/internal/protocol"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/supervisor/store"
	"nexus/internal/web"

	webpush "github.com/SherClockHolmes/webpush-go"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
)

// 웹 푸시 보내기 — 송신 키(Authorization: Bearer nxs_…)로 부르는 쪽 + 브라우저 푸시 전송. 약속 = REF-web-push-api.md

const (
	pushToMax        = 20
	pushTitleMax     = 80
	pushBodyMax      = 2000
	pushLinkMax      = 512
	pushPayloadMax   = 3000 // 푸시 한 건 본문 한계(암호화 뒤 4096바이트) 안쪽
	pushTTL          = 24 * 60 * 60
	pushSendTimeout  = 10 * time.Second
	pushPerMinute    = 30
	pushPerHour      = 600
	pushInboxKeep    = 7 * 24 * time.Hour // W5(알림 내역 저장): 7일 뒤 서버에서 지움
	pushSweepEvery   = time.Hour
	pushSweepTimeout = 30 * time.Second
)

// pushLimiter: 보내는 사람마다 분당·시간당 횟수(메모리, 재시작 때 비워짐) — 푸시 서비스가 잦은 전송을 늦추거나 버리므로 우리 쪽에서 먼저 막는다
type pushLimiter struct {
	mu   sync.Mutex
	sent map[int64][]time.Time
}

func newPushLimiter() *pushLimiter { return &pushLimiter{sent: map[int64][]time.Time{}} }

func (l *pushLimiter) allow(userID int64, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	keep, minute := l.sent[userID][:0], 0
	for _, t := range l.sent[userID] {
		if now.Sub(t) < time.Hour {
			keep = append(keep, t)
			if now.Sub(t) < time.Minute {
				minute++
			}
		}
	}
	if len(keep) >= pushPerHour || minute >= pushPerMinute {
		l.sent[userID] = keep
		return false
	}
	l.sent[userID] = append(keep, now)
	return true
}

func (l *pushLimiter) prune(now time.Time) {
	l.mu.Lock()
	defer l.mu.Unlock()
	for id, ts := range l.sent {
		if len(ts) == 0 || now.Sub(ts[len(ts)-1]) >= time.Hour {
			delete(l.sent, id)
		}
	}
}

// requirePushSender: 송신 키 -> 보내는 사람. 키 없음·틀림·정지된 회원은 구분 없이 401
func (r *supervisorRouter) requirePushSender(c echo.Context) supervisordb.FindPushSenderRow {
	key, ok := strings.CutPrefix(c.Request().Header.Get("Authorization"), "Bearer ")
	key = strings.TrimSpace(key)
	if !ok || !validPushSendKey(key) {
		panic(web.Err(401, "송신 키가 필요합니다"))
	}
	sender, err := TxQueries(c).FindPushSender(c.Request().Context(), apiKeyHash(key))
	if errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(401, "송신 키가 필요합니다"))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if sender.IsGuest || r.blocked.has(sender.UserID) {
		panic(web.Err(401, "송신 키가 필요합니다"))
	}
	return sender
}

type pushSendRequest struct {
	To    []string `json:"to"` // 수신 공개키. 없음·빈 배열 = 본인
	Title string   `json:"title"`
	Body  string   `json:"body"`
	Link  string   `json:"link"`
}

type pushSendResponse struct {
	Sent     []string `json:"sent"`
	Rejected []string `json:"rejected"`
}

// pushLinkOK: 앱 안 경로만("/…") — 남이 보낸 알림으로 바깥 주소를 열게 하지 않는다
func pushLinkOK(link string) bool {
	if link == "" {
		return true
	}
	if len(link) > pushLinkMax || !strings.HasPrefix(link, "/") || strings.HasPrefix(link, "//") || strings.ContainsAny(link, "\\\r\n") {
		return false
	}
	u, err := url.Parse(link)
	return err == nil && u.Host == "" && u.Scheme == ""
}

// pushPayload: 서비스 워커가 받는 JSON. 한계를 넘으면 본문을 줄인다(전체는 받은 알림 목록에)
func pushPayload(id int64, title, body, link, sender string) []byte {
	build := func(text string) []byte {
		b, err := json.Marshal(map[string]any{"id": id, "title": title, "body": text, "link": link, "sender": sender})
		if err != nil {
			panic(err)
		}
		return b
	}
	if b := build(body); len(b) <= pushPayloadMax {
		return b
	}
	// 들어가는 가장 긴 앞부분을 이분 탐색(JSON 이스케이프로 글자마다 바이트 수가 달라 계산으로는 못 구함)
	runes := []rune(body)
	lo, hi := 0, len(runes)
	for lo < hi {
		mid := (lo + hi + 1) / 2
		if len(build(string(runes[:mid])+"…")) <= pushPayloadMax {
			lo = mid
		} else {
			hi = mid - 1
		}
	}
	if lo == 0 {
		return build("")
	}
	return build(string(runes[:lo]) + "…")
}

type pushDelivery struct {
	userID  int64
	payload []byte
}

// POST /push/send — 판정·기록까지 끝난 뒤 응답하고, 브라우저 푸시 전송은 커밋 뒤 따로 한다(실패해도 응답은 200)
func (r *supervisorRouter) pushSend(c echo.Context) error {
	sender := r.requirePushSender(c)
	if !r.pushLimit.allow(sender.UserID, time.Now()) {
		panic(web.Err(429, "알림을 너무 자주 보냈습니다. 잠시 뒤 다시 시도하세요"))
	}
	body := bindBody[pushSendRequest](c)
	title, text := strings.TrimSpace(body.Title), strings.TrimSpace(body.Body)
	if n := utf8.RuneCountInString(title); n < 1 || n > pushTitleMax {
		panic(web.Err(400, "제목은 1~%d자입니다", pushTitleMax))
	}
	if utf8.RuneCountInString(text) > pushBodyMax {
		panic(web.Err(400, "내용은 %d자까지입니다", pushBodyMax))
	}
	if !pushLinkOK(body.Link) {
		panic(web.Err(400, "링크는 /로 시작하는 앱 안 경로만 쓸 수 있습니다"))
	}
	keys := make([]string, 0, len(body.To))
	for _, k := range body.To {
		// 빈 항목(JSON null 포함)은 거절 — 버리면 목록이 비어 본인에게 조용히 가게 됨(시험 push.py send)
		if k = strings.TrimSpace(k); k == "" {
			panic(web.Err(400, "받는 사람에 빈 항목이 있습니다"))
		}
		if !containsStr(keys, k) {
			keys = append(keys, k)
		}
	}
	if len(keys) == 0 {
		keys = []string{sender.PushKey}
	}
	if len(keys) > pushToMax {
		panic(web.Err(400, "받는 사람은 %d명까지입니다", pushToMax))
	}

	ctx, q := c.Request().Context(), TxQueries(c)
	allowed, err := q.ListPushAllowed(ctx, supervisordb.ListPushAllowedParams{Keys: keys, Sender: sender.UserID})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	byKey := make(map[string]int64, len(allowed))
	for _, a := range allowed {
		byKey[a.PushKey] = a.ID
	}
	users := make([]int64, 0, len(allowed))
	for _, a := range allowed {
		users = append(users, a.ID)
	}
	links, err := pushJumpLinks(ctx, q, body.Link, users) // NJ-4: 그 카드를 볼 수 없는 사람은 링크 없이
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	out := pushSendResponse{Sent: []string{}, Rejected: []string{}}
	deliveries := make([]pushDelivery, 0, len(allowed))
	for _, k := range keys {
		userID, ok := byKey[k]
		if !ok {
			out.Rejected = append(out.Rejected, k)
			continue
		}
		id, err := q.CreatePushInbox(ctx, supervisordb.CreatePushInboxParams{
			UserID: userID, SenderID: pgtype.Int8{Int64: sender.UserID, Valid: true}, SenderName: sender.Nickname, Title: title, Body: text, Link: links[userID],
		})
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		out.Sent = append(out.Sent, k)
		deliveries = append(deliveries, pushDelivery{userID: userID, payload: pushPayload(id, title, text, links[userID], sender.Nickname)})
	}
	if err := q.TouchPushSendKey(ctx, sender.KeyID); err != nil {
		panic(web.Err(500, "%v", err))
	}
	if len(deliveries) > 0 {
		AfterCommit(c, func() { go r.deliverPush(deliveries) })
	}
	return c.JSON(http.StatusOK, out)
}

func containsStr(list []string, s string) bool {
	for _, v := range list {
		if v == s {
			return true
		}
	}
	return false
}

// pushHTTP: 푸시 서비스로 나가는 요청 — 다른 주소로 넘기는 응답(3xx)은 따라가지 않는다(안쪽 주소로 돌려보내는 것 막기)
var pushHTTP = &http.Client{
	Timeout:       pushSendTimeout,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

// deliverPush: 커밋 뒤 고루틴에서 — 받는 사람 탭에 PUSH:CHANGE, 그 사람의 구독 전부에 푸시(W2(대상 단위) = 사람 단위).
// 푸시 서비스가 404·410을 주면 그 구독은 없어진 것이라 지운다
func (r *supervisorRouter) deliverPush(list []pushDelivery) {
	ctx, cancel := context.WithTimeout(context.Background(), pushSendTimeout*3)
	defer cancel()
	q := store.GetStorePool().Queries()
	ids := make([]int64, 0, len(list))
	payloads := make(map[int64][]byte, len(list))
	for _, d := range list {
		ids = append(ids, d.userID)
		payloads[d.userID] = d.payload
		if n, err := q.CountPushUnread(ctx, d.userID); err == nil {
			r.publishUser(d.userID, protocol.MsgPushChange, protocol.PushChangeEvent{Unread: n})
		}
	}
	env := constants.GetEnv()
	if env.VapidPublic == "" {
		return // 서버 푸시 끔 — 받은 알림 목록만
	}
	subs, err := q.ListPushSubscriptionsOfUsers(ctx, ids)
	if err != nil {
		log.Printf("[web-push] 구독 조회 실패: %v", err)
		return
	}
	opts := &webpush.Options{
		HTTPClient:      pushHTTP,
		Subscriber:      strings.TrimPrefix(env.VapidSubject, "mailto:"), // 라이브러리가 https:가 아니면 mailto:를 붙인다
		VAPIDPublicKey:  env.VapidPublic,
		VAPIDPrivateKey: env.VapidPrivate,
		TTL:             pushTTL,
	}
	for _, s := range subs {
		res, err := webpush.SendNotificationWithContext(ctx, payloads[s.UserID], &webpush.Subscription{Endpoint: s.Endpoint, Keys: webpush.Keys{P256dh: s.P256dh, Auth: s.Auth}}, opts)
		if err != nil {
			log.Printf("[web-push] 전송 실패 sub=%d host=%s: %v", s.ID, pushHostOf(s.Endpoint), err)
			continue
		}
		res.Body.Close()
		switch {
		case res.StatusCode == http.StatusNotFound || res.StatusCode == http.StatusGone:
			if err := q.DeletePushSubscriptionByID(ctx, supervisordb.DeletePushSubscriptionByIDParams{ID: s.ID, Endpoint: s.Endpoint}); err != nil {
				log.Printf("[web-push] 없어진 구독 삭제 실패 sub=%d: %v", s.ID, err)
			}
		case res.StatusCode >= 300:
			log.Printf("[web-push] 전송 거절 sub=%d host=%s status=%d", s.ID, pushHostOf(s.Endpoint), res.StatusCode)
		}
	}
}

// pushHostOf: 로그용 — endpoint 경로에는 그 브라우저로 보내는 토큰이 들어 있어 호스트만 남긴다
func pushHostOf(endpoint string) string {
	u, err := url.Parse(endpoint)
	if err != nil {
		return "?"
	}
	return u.Host
}

// ===== 보낼 수 있는 사람 =====

type pushTargetResponse struct {
	PushKey  string   `json:"pushKey"`
	Nickname string   `json:"nickname"`
	Self     bool     `json:"self"`
	Zones    []string `json:"zones"` // 같이 닿는 구역 이름
}

// GET /push/targets — 송신 키(Bearer) 또는 세션. 받는 사람의 수신 설정은 알려 주지 않는다(꺼 둔 사람도 목록에 있음)
func (r *supervisorRouter) pushTargets(c echo.Context) error {
	var userID int64
	if strings.HasPrefix(c.Request().Header.Get("Authorization"), "Bearer ") {
		userID = r.requirePushSender(c).UserID
	} else {
		userID = r.requireSession(c).Data.ID
	}
	ctx, q := c.Request().Context(), TxQueries(c)
	me, err := q.GetUser(ctx, userID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	rows, err := q.ListPushTargets(ctx, userID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	out := []pushTargetResponse{{PushKey: me.PushKey, Nickname: me.Nickname, Self: true, Zones: []string{}}}
	at := map[int64]int{}
	for _, row := range rows {
		i, ok := at[row.ID]
		if !ok {
			i = len(out)
			at[row.ID] = i
			out = append(out, pushTargetResponse{PushKey: row.PushKey, Nickname: row.Nickname, Zones: []string{}})
		}
		if !containsStr(out[i].Zones, row.ZoneName) {
			out[i].Zones = append(out[i].Zones, row.ZoneName)
		}
	}
	return c.JSON(http.StatusOK, out)
}

// ===== 주기 정리 · 실행 환경 =====

// runPushSweep: 7일 지난 받은 알림 삭제 + 횟수 제한 기록 비우기
func (r *supervisorRouter) runPushSweep() {
	for {
		r.sweepPush()
		time.Sleep(pushSweepEvery)
	}
}

func (r *supervisorRouter) sweepPush() {
	ctx, cancel := context.WithTimeout(context.Background(), pushSweepTimeout)
	defer cancel()
	now := time.Now()
	if n, err := store.GetStorePool().Queries().DeleteOldPushInbox(ctx, pgtype.Timestamptz{Time: now.Add(-pushInboxKeep), Valid: true}); err != nil {
		log.Printf("[web-push] 지난 알림 정리 실패: %v", err)
	} else if n > 0 {
		log.Printf("[web-push] 지난 알림 %d건 삭제", n)
	}
	r.pushLimit.prune(now)
}

// pushBase: 셸에 넣는 자동 서버 값의 바깥 주소(PL2(주소 자동 주입)) — PUBLIC_URL, 없으면 실행 요청의 Origin. 둘 다 없으면 ""
func pushBase(c echo.Context) string {
	base := constants.GetEnv().PublicURL
	if base == "" {
		base = c.Request().Header.Get("Origin")
	}
	u, err := url.Parse(base)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		return ""
	}
	return u.Scheme + "://" + u.Host
}
