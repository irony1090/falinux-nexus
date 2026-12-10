package router

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"log"
	"math/big"
	"net/http"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"nexus/internal/protocol"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/supervisor/store"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
)

// 초대 링크·손님·누가 와 있나 — S4(구역·방문자), REF-react-rework-s4.md
// 잠금 순서 = 탁자 행 -> 링크 행(들어오기·끊기·정리 모두). 손님 행은 링크 FK CASCADE로 같이 지워진다(초대-3)

const (
	msgBoardPresence protocol.MsgType = "BOARD:PRESENCE" // sup→browser: 그 탁자를 보는 사람이 바뀜 -> GET /boards/:hash/presence

	inviteMax       = 10 // 구역마다 살아 있는 링크
	guestMax        = 30 // 구역마다 손님
	guestNameMax    = 20
	inviteTokenSize = 32
	inviteTTLMin    = 10 * time.Minute // 정리 주기(1분)보다 길어야 깨기 전에 지나치는 링크가 없음
	inviteTTLMax    = 30 * 24 * time.Hour
	inviteSweepMax  = time.Minute
)

var errInviteNotFound = web.Err(404, "링크를 찾을 수 없습니다") // 없음·지남·끊김을 같은 응답으로

type inviteRequest struct {
	Level      int16 `json:"level"`
	ExpiresIn  int64 `json:"expiresIn"` // 초
	AllowGuest bool  `json:"allowGuest"`
}

type inviteResponse struct {
	ID         int64  `json:"id"`
	Token      string `json:"token"` // 다시 볼 수 없으면 ""(KEY_SECRET이 바뀜)
	Level      int16  `json:"level"`
	AllowGuest bool   `json:"allowGuest"`
	ExpiresAt  int64  `json:"expiresAt"`
	Guests     int32  `json:"guests"`
}

type inviteInfoResponse struct {
	OwnerNickname string `json:"ownerNickname"`
	ZoneName      string `json:"zoneName"`
	Level         int16  `json:"level"`
	AllowGuest    bool   `json:"allowGuest"`
	ExpiresAt     int64  `json:"expiresAt"`
	Me            string `json:"me"` // owner · member · guest · none
}

type acceptRequest struct {
	GuestName *string `json:"guestName"`
}

type acceptResponse struct {
	BoardHash string `json:"boardHash"`
	ZoneID    int64  `json:"zoneId"`
	Guest     bool   `json:"guest"`
}

type presenceUser struct {
	UserID   int64   `json:"userId"`
	Nickname string  `json:"nickname"`
	Guest    bool    `json:"guest"`
	Owner    bool    `json:"owner"`
	ZoneIDs  []int64 `json:"zoneIds"` // 그 사람이 든 구역 중 내가 볼 수 있는 것(주인 = 빈 목록, 모든 구역에 든 것으로 봄)
	PushKey  string  `json:"pushKey"` // 수신 공개키(REF-web-push-api.md)
}

type boardPresenceEvent struct {
	Hash string `json:"hash"`
}

// 경로 이름은 :key 하나 — echo는 같은 자리의 경로 이름이 다르면 섞인다(DELETE = 링크 id, GET·accept = 토큰)
func (r *supervisorRouter) mountInvites(e *echo.Group) {
	e.POST("/zones/:id/invites", r.createInvite)
	e.GET("/zones/:id/invites", r.listInvites)
	e.DELETE("/zones/:id/guests/:userId", r.kickGuest)
	e.GET("/boards/:hash/presence", r.boardPresence)
	g := e.Group("/invites")
	g.GET("/:key", r.inviteInfo)
	g.POST("/:key/accept", r.acceptInvite)
	g.DELETE("/:key", r.revokeInvite)
}

func tokenHash(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func newInviteToken() string {
	b := make([]byte, inviteTokenSize)
	if _, err := rand.Read(b); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return base64.RawURLEncoding.EncodeToString(b)
}

func unixOf(t pgtype.Timestamptz) int64 {
	if !t.Valid {
		return 0
	}
	return t.Time.Unix()
}

func checkMemberLevel(level int16) {
	if level != supervisordb.PermView && level != supervisordb.PermOperate && level != supervisordb.PermEdit {
		panic(web.Err(400, "단계는 10(보기)·20(조작)·30(편집) 중 하나입니다"))
	}
}

// ===== 주인: 링크 만들기·목록·끊기·손님 내보내기 =====

// POST /zones/:id/invites {level, expiresIn, allowGuest}
func (r *supervisorRouter) createInvite(c echo.Context) error {
	sess := r.requireSession(c)
	z, b := requireOwnZone(c, sess.Data.ID, paramID(c))
	body := bindBody[inviteRequest](c)
	checkMemberLevel(body.Level)
	ttl := time.Duration(body.ExpiresIn) * time.Second
	if body.ExpiresIn <= 0 || ttl < inviteTTLMin || ttl > inviteTTLMax {
		panic(web.Err(400, "기간은 10분 ~ 30일 사이여야 합니다"))
	}
	q, ctx := TxQueries(c), c.Request().Context()

	lockBoard(c, b.ID)
	n, err := q.CountLiveInvites(ctx, z.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if n >= inviteMax {
		panic(web.Err(400, "링크는 구역마다 %d개까지 만들 수 있습니다", inviteMax))
	}
	token := newInviteToken()
	inv, err := q.CreateInvite(ctx, supervisordb.CreateInviteParams{
		ZoneID: z.ID, Level: body.Level, AllowGuest: body.AllowGuest,
		TokenHash: tokenHash(token), TokenEnc: sealAPIKey(token),
		ExpiresAt: pgtype.Timestamptz{Time: time.Now().Add(ttl), Valid: true},
	})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	AfterCommit(c, r.wakeInviteSweep)
	return c.JSON(http.StatusCreated, inviteResponse{
		ID: inv.ID, Token: token, Level: inv.Level, AllowGuest: inv.AllowGuest, ExpiresAt: unixOf(inv.ExpiresAt),
	})
}

// GET /zones/:id/invites — 살아 있는 링크(토큰 다시 보기, S4-Q3(링크 다시 보기))
func (r *supervisorRouter) listInvites(c echo.Context) error {
	sess := r.requireSession(c)
	z, _ := requireOwnZone(c, sess.Data.ID, paramID(c))
	rows, err := TxQueries(c).ListLiveInvites(c.Request().Context(), z.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	out := make([]inviteResponse, 0, len(rows))
	for _, row := range rows {
		token, err := openAPIKey(row.TokenEnc)
		if err != nil {
			token = ""
		}
		out = append(out, inviteResponse{
			ID: row.ID, Token: token, Level: row.Level, AllowGuest: row.AllowGuest,
			ExpiresAt: unixOf(row.ExpiresAt), Guests: row.Guests,
		})
	}
	return c.JSON(http.StatusOK, out)
}

// DELETE /invites/:key(링크 id) — 끊기. 그 링크로 들어온 손님도 끝(회원은 남음, 구역-Q20-3)
func (r *supervisorRouter) revokeInvite(c echo.Context) error {
	sess := r.requireSession(c)
	id, err := strconv.ParseInt(c.Param("key"), 10, 64)
	if err != nil {
		panic(web.Err(400, "잘못된 id입니다"))
	}
	q, ctx := TxQueries(c), c.Request().Context()
	inv, err := q.GetInvite(ctx, id)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(500, "%v", err))
	}
	if err != nil {
		panic(errInviteNotFound)
	}
	z, b := requireOwnZone(c, sess.Data.ID, inv.ZoneID)

	lockBoard(c, b.ID)
	guests, err := q.ListInviteGuests(ctx, id)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if err := q.DeleteInvite(ctx, id); err != nil {
		panic(web.Err(500, "%v", err))
	}
	r.dropGuests(c, b, z.ID, guests)
	return c.JSON(http.StatusOK, map[string]any{})
}

// DELETE /zones/:id/guests/:userId — 손님 내보내기
func (r *supervisorRouter) kickGuest(c echo.Context) error {
	sess := r.requireSession(c)
	z, b := requireOwnZone(c, sess.Data.ID, paramID(c))
	userID, err := strconv.ParseInt(c.Param("userId"), 10, 64)
	if err != nil {
		panic(web.Err(400, "잘못된 userId입니다"))
	}
	lockBoard(c, b.ID)
	n, err := TxQueries(c).DeleteGuestMember(c.Request().Context(), supervisordb.DeleteGuestMemberParams{ZoneID: z.ID, UserID: userID})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if n == 0 {
		panic(web.Err(404, "손님을 찾을 수 없습니다"))
	}
	r.dropGuests(c, b, z.ID, []int64{userID})
	return c.JSON(http.StatusOK, map[string]any{})
}

// dropGuests: 손님 행을 지운 요청의 뒷일 — 구역에 하나도 안 남은 손님 계정 삭제 + 커밋 뒤 신호·구독 다시 맞추기 -> 세션 끊기(초대-6)
func (r *supervisorRouter) dropGuests(c echo.Context, b supervisordb.Board, zoneID int64, guests []int64) {
	sessions := cleanupGuests(c.Request().Context(), TxQueries(c), guests, false)
	r.afterZoneChange(c, b, []int64{zoneID}, zoneProcCards(c, zoneID), guests)
	AfterCommit(c, func() { r.endLogins(sessions...) }) // afterZoneChange의 신호·구독 뒤에
}

// cleanupGuests: 구역에 하나도 안 든 손님 계정을 지우고 그 세션 id를 돌려준다(소켓은 커밋 뒤 endLogins).
// all = 주기 정리(손님 전부에서 찾음), 아니면 ids 중에서만
func cleanupGuests(ctx context.Context, q *supervisordb.Queries, ids []int64, all bool) []string {
	if !all && len(ids) == 0 {
		return nil
	}
	if all {
		ids = []int64{}
	}
	orphans, err := q.ListOrphanGuests(ctx, ids)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if len(orphans) == 0 {
		return nil
	}
	sessions, err := q.DeleteSessionsOfUsers(ctx, orphans)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if err := q.DeleteGuestUsers(ctx, orphans); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return sessions
}

// ===== 누구나: 링크 확인·들어오기 =====

func findInvite(c echo.Context, token string) supervisordb.FindLiveInviteRow {
	if token == "" || len(token) > 128 {
		panic(errInviteNotFound)
	}
	inv, err := TxQueries(c).FindLiveInvite(c.Request().Context(), tokenHash(token))
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(500, "%v", err))
	}
	if err != nil {
		panic(errInviteNotFound)
	}
	return inv
}

// GET /invites/:key(토큰) — 로그인 없이
func (r *supervisorRouter) inviteInfo(c echo.Context) error {
	inv := findInvite(c, c.Param("key"))
	me := "none"
	if sess, guest, ok := r.currentLogin(c); ok {
		switch {
		case sess.Data.ID == inv.OwnerUserID:
			me = "owner"
		case guest:
			me = "guest"
		default:
			me = "member"
		}
	}
	return c.JSON(http.StatusOK, inviteInfoResponse{
		OwnerNickname: inv.OwnerNickname, ZoneName: inv.ZoneName, Level: inv.Level,
		AllowGuest: inv.AllowGuest, ExpiresAt: unixOf(inv.ExpiresAt), Me: me,
	})
}

// POST /invites/:key/accept {guestName?} — 초대-4(들어오기)
func (r *supervisorRouter) acceptInvite(c echo.Context) error {
	var body acceptRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	inv := findInvite(c, c.Param("key"))
	sess, guest, logged := r.currentLogin(c)
	q, ctx := TxQueries(c), c.Request().Context()
	resp := acceptResponse{BoardHash: inv.BoardHash, ZoneID: inv.ZoneID}
	if logged && sess.Data.ID == inv.OwnerUserID {
		return c.JSON(http.StatusOK, resp)
	}
	var name string
	if !logged {
		if body.GuestName == nil {
			panic(web.Err(401, "로그인 절차가 필요합니다"))
		}
		name = checkGuestName(*body.GuestName)
	}

	// 순서 의존: 탁자 -> 링크(FOR SHARE). 끊기도 탁자를 먼저 잠그므로 손님 행이 끊긴 링크에 붙어 남지 않는다
	lockBoard(c, inv.BoardID)
	live, err := q.LockLiveInvite(ctx, inv.ID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(500, "%v", err))
	}
	if err != nil {
		panic(errInviteNotFound)
	}
	if (!logged || guest) && !live.AllowGuest {
		panic(web.Err(401, "로그인 절차가 필요합니다"))
	}

	var userID int64
	var newGuest *supervisordb.User
	joined := false
	switch {
	case logged && !guest: // 회원 = 사람 목록에 더함, 이미 있으면 높은 쪽 단계(S4-Q4(이미 든 회원))
		userID = sess.Data.ID
		joined, err = q.UpsertInvitedMember(ctx, supervisordb.UpsertInvitedMemberParams{ZoneID: live.ZoneID, UserID: userID, Level: live.Level})
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
	case logged: // 다른 링크로 들어온 손님 = 이 구역에도 손님 행
		userID = sess.Data.ID
		inserted, err := q.AddGuestMember(ctx, supervisordb.AddGuestMemberParams{ZoneID: live.ZoneID, UserID: userID, InviteID: live.ID})
		switch {
		case errors.Is(err, pgx.ErrNoRows): // 이미 더 늦게 끝나는 링크에 묶여 있음
		case err != nil: // 정리와 겹쳐 손님 계정이 막 지워짐(드묾) -> 처음부터 다시
			panic(web.Err(401, "로그인 절차가 필요합니다"))
		}
		joined = inserted
	default: // 세션 없음 = 손님 계정 + 손님 행 + 세션
		user := createGuest(c, name)
		userID = user.ID
		if _, err := q.AddGuestMember(ctx, supervisordb.AddGuestMemberParams{ZoneID: live.ZoneID, UserID: userID, InviteID: live.ID}); err != nil {
			panic(web.Err(500, "%v", err))
		}
		newGuest = &user
		joined, resp.Guest = true, true
	}
	resp.Guest = resp.Guest || guest
	if joined {
		cnt, err := q.CountZoneMembers(ctx, live.ZoneID)
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		if cnt.All > zoneMemberMax || cnt.Guests > guestMax {
			panic(web.Err(409, "구역이 가득 찼습니다"))
		}
	}

	b, err := q.GetBoard(ctx, inv.BoardID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	var users []int64
	if joined {
		users = []int64{userID}
	}
	r.afterZoneChange(c, b, []int64{live.ZoneID}, zoneProcCards(c, live.ZoneID), users)
	by := c.Request().Header.Get(tabIDHeader)
	AfterCommit(c, func() { // 새로 든 사람은 아직 구역 토픽을 구독하지 않음(putZoneMembers와 같음)
		r.publishUsers(users, msgZonesChange, zonesChangeEvent{Hash: b.Hash, By: by})
	})
	if newGuest != nil { // 세션·쿠키는 거절(가득 참 409 등)이 더 없을 때만: 되돌린 손님 계정의 세션이 남지 않게(찾음-F5-1(가득 찬 구역의 손님 쿠키))
		r.startSession(c, *newGuest)
	}
	return c.JSON(http.StatusOK, resp)
}

func checkGuestName(raw string) string {
	name := strings.TrimSpace(raw)
	if name == "" || utf8.RuneCountInString(name) > guestNameMax {
		panic(web.Err(400, "이름은 1 ~ %d자로 적어 주세요", guestNameMax))
	}
	return name
}

const guestTagChars = "0123456789abcdefghijklmnopqrstuvwxyz"

// createGuest: 손님 계정 — 닉네임 = "이름 #xxxx", 겹치면 다시 뽑음(회원 닉네임과 같은 글자가 되지 않게, 초대-1)
func createGuest(c echo.Context, name string) supervisordb.User {
	q, ctx := TxQueries(c), c.Request().Context()
	for range 10 {
		tag := make([]byte, 4)
		for i := range tag {
			n, err := rand.Int(rand.Reader, big.NewInt(int64(len(guestTagChars))))
			if err != nil {
				panic(web.Err(500, "%v", err))
			}
			tag[i] = guestTagChars[n.Int64()]
		}
		u, err := q.CreateGuestUser(ctx, name+" #"+string(tag))
		if err == nil {
			return u
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			panic(web.Err(500, "%v", err))
		}
	}
	panic(web.Err(409, "잠시 뒤 다시 시도해 주세요"))
}

// guestLeave: 손님이 나감(DELETE /users/session) — 손님 행·계정을 지우고 커밋 뒤 그 탁자들에 구역 신호
func (r *supervisorRouter) guestLeave(c echo.Context, userID int64) {
	q, ctx := TxQueries(c), c.Request().Context()
	zones, err := q.ListGuestZones(ctx, userID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if err := q.DeleteGuestMemberships(ctx, userID); err != nil {
		panic(web.Err(500, "%v", err))
	}
	sessions := cleanupGuests(ctx, q, []int64{userID}, false)
	by := c.Request().Header.Get(tabIDHeader)
	AfterCommit(c, func() {
		byBoard := map[string][]int64{}
		for _, z := range zones {
			byBoard[z.Hash] = append(byBoard[z.Hash], z.ZoneID)
		}
		for hash, ids := range byBoard {
			r.publishZones(hash, by, ids)
			r.resubscribeBoard(hash)
			r.signalPresence(hash, 0) // 손님은 소켓이 끊기기 전에 자격을 잃어 끊김 신호(notePresence)가 안 감
		}
		r.endLogins(sessions...)
	})
}

// ===== 기간이 지난 링크 정리 =====

// sweepInvitesAtStart: supervisor 시작 때 세션을 메모리로 읽기 전에 — 지난 링크와 그 손님(세션 행 포함)을 지운다. 소켓이 없어 신호도 없음
func sweepInvitesAtStart() {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	err := inTx(ctx, func(q *supervisordb.Queries) error {
		if err := q.DeleteExpiredInvites(ctx); err != nil {
			return err
		}
		return catchWebErr(func() { cleanupGuests(ctx, q, nil, true) })
	})
	if err != nil {
		log.Printf("[invite] 시작 정리 실패: %v", err)
	}
}

// catchWebErr: panic(web.Err)로 던지는 도우미를 요청 밖에서 쓸 때 error로 바꾼다
func catchWebErr(fn func()) (err error) {
	defer func() {
		if p := recover(); p != nil {
			if e, ok := p.(web.ClientError); ok {
				err = e.Error
				return
			}
			panic(p)
		}
	}()
	fn()
	return nil
}

func (r *supervisorRouter) wakeInviteSweep() {
	select {
	case r.inviteWake <- struct{}{}:
	default:
	}
}

// runInviteSweep: 가장 이른 기간 끝(최대 1분 뒤)에 깨어 지난 링크를 지운다. 새 링크가 생기면 깨워 다시 잰다
func (r *supervisorRouter) runInviteSweep() {
	for {
		timer := time.NewTimer(nextInviteWait())
		select {
		case <-timer.C:
			r.sweepInvites()
		case <-r.inviteWake:
			timer.Stop()
		}
	}
}

func nextInviteWait() time.Duration {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	at, err := store.GetStorePool().Queries().NextInviteExpiry(ctx)
	if err != nil || !at.Valid {
		return inviteSweepMax
	}
	return min(max(time.Until(at.Time)+100*time.Millisecond, time.Second), inviteSweepMax)
}

// sweepInvites: 지난 링크마다 한 트랜잭션(탁자 -> 링크 순으로 잠금) + 끝에 구역 없는 손님 전부
func (r *supervisorRouter) sweepInvites() {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	rows, err := store.GetStorePool().Queries().ListExpiredInvites(ctx)
	if err != nil {
		log.Printf("[invite] 지난 링크 조회 실패: %v", err)
		return
	}
	for _, row := range rows {
		var sessions []string
		var procs []procRef
		err := inTx(ctx, func(q *supervisordb.Queries) error {
			if _, err := q.LockBoard(ctx, row.BoardID); err != nil {
				return err
			}
			guests, err := q.ListInviteGuests(ctx, row.ID)
			if err != nil {
				return err
			}
			if err := q.DeleteInvite(ctx, row.ID); err != nil {
				return err
			}
			cards, err := q.ListProcUidsInZones(ctx, []int64{row.ZoneID})
			if err != nil {
				return err
			}
			for _, card := range cards {
				procs = append(procs, procRef{cardID: card.ID, uid: card.ProcessUid})
			}
			return catchWebErr(func() { sessions = cleanupGuests(ctx, q, guests, false) })
		})
		if err != nil {
			if !errors.Is(err, pgx.ErrNoRows) { // 그 사이 탁자가 지워짐
				log.Printf("[invite] 링크 정리 실패 id=%d: %v", row.ID, err)
			}
			continue
		}
		r.publishZones(row.Hash, "", []int64{row.ZoneID})
		r.resubscribeBoard(row.Hash)
		r.reconcileProcCards(procs)
		r.signalPresence(row.Hash, 0) // 그 링크의 손님이 이 탁자의 자격을 잃었을 수 있음
		r.endLogins(sessions...)
	}
	var sessions []string
	err = inTx(ctx, func(q *supervisordb.Queries) error {
		return catchWebErr(func() { sessions = cleanupGuests(ctx, q, nil, true) }) // 탁자·구역이 지워져 남은 손님
	})
	if err != nil {
		log.Printf("[invite] 손님 정리 실패: %v", err)
		return
	}
	r.endLogins(sessions...)
}

// ===== 누가 와 있나 — 초대-7 =====

// boardAudience: 그 탁자의 주인 + 구역에 든 사람 — 누가 와 있나의 목록·신호는 이 안에서만.
// 재발 방지(시험-S4-2(누가 와 있나 자격)): TAB:VIEW는 자격을 안 보고 받으므로 "보는 탭"만으로 세면 아무나 목록에 오르고 신호를 받는다
func boardAudience(ctx context.Context, q *supervisordb.Queries, b supervisordb.Board) (map[int64]bool, error) {
	ids, err := q.ListBoardMemberIDs(ctx, b.ID)
	if err != nil {
		return nil, err
	}
	aud := map[int64]bool{b.OwnerUserID: true}
	for _, id := range ids {
		aud[id] = true
	}
	return aud, nil
}

// GET /boards/:hash/presence — 지금 그 탁자를 보는 사람. 주인 = 주인 + 구역에 든 사람 / 방문자 = 주인 + 나와 같은 구역의 사람(구역-8(방문자는 자기 구역만))
func (r *supervisorRouter) boardPresence(c echo.Context) error {
	sess := r.requireVisitor(c)
	userID := sess.Data.ID
	b, acc := requireBoard(c, userID, c.Param("hash"))
	q, ctx := TxQueries(c), c.Request().Context()

	pairs, err := q.ListBoardZoneMembers(ctx, b.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	// 주인 = 모든 구역의 사람 / 방문자 = 내가 든 구역의 사람만, 그 구역만 알려 줌
	zonesOf := map[int64][]int64{}
	for _, p := range pairs {
		if acc.owner || acc.zones[p.ZoneID] > 0 {
			zonesOf[p.UserID] = append(zonesOf[p.UserID], p.ZoneID)
		}
	}
	allowed := func(id int64) bool { return id == b.OwnerUserID || len(zonesOf[id]) > 0 }
	var ids []int64
	for _, v := range r.tabs.viewersOf(b.Hash) {
		if allowed(v.userID) && !slices.Contains(ids, v.userID) {
			ids = append(ids, v.userID)
		}
	}
	out := []presenceUser{}
	if len(ids) > 0 {
		rows, err := q.ListUsersBrief(ctx, ids)
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		for _, row := range rows {
			owner := row.ID == b.OwnerUserID
			zones := []int64{}
			if !owner {
				zones = append(zones, zonesOf[row.ID]...)
			}
			out = append(out, presenceUser{UserID: row.ID, Nickname: row.Nickname, Guest: row.IsGuest, Owner: owner, ZoneIDs: zones, PushKey: row.PushKey})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Owner != out[j].Owner {
			return out[i].Owner
		}
		return out[i].Nickname < out[j].Nickname
	})
	return c.JSON(http.StatusOK, out)
}

// notePresence: 한 사람의 탭이 그 탁자를 보기 시작했거나(joined) 그만둠 — 자격 있는 사람의 집합이 바뀔 때만 신호(같은 사람의 탭 수 변화는 안 보냄)
func (r *supervisorRouter) notePresence(hash string, userID int64, joined bool) {
	if hash == "" {
		return
	}
	n := r.tabs.userViewCount(hash, userID)
	if (joined && n != 1) || (!joined && n != 0) {
		return
	}
	r.signalPresence(hash, userID)
}

// signalPresence: 그 탁자를 보는 탭 중 자격 있는 사람(boardAudience)에게만 BOARD:PRESENCE. who != 0이면 그 사람이 자격이 있을 때만
func (r *supervisorRouter) signalPresence(hash string, who int64) {
	q, ctx := store.GetStorePool().Queries(), context.Background()
	b, err := q.GetBoardByHash(ctx, hash)
	if err != nil {
		return
	}
	aud, err := boardAudience(ctx, q, b)
	if err != nil {
		log.Printf("[presence] 자격 조회 실패 board=%s: %v", hash, err)
		return
	}
	if who != 0 && !aud[who] {
		return
	}
	for _, v := range r.tabs.viewersOf(hash) {
		if !aud[v.userID] {
			continue
		}
		if err := v.conn.Emit(msgBoardPresence, boardPresenceEvent{Hash: hash}); err != nil {
			log.Printf("[push] 발행 실패 presence board=%s: %v", hash, err)
		}
	}
}
