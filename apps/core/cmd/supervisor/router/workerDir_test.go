package router

import (
	"context"
	"errors"
	"net/http/httptest"
	"slices"
	"testing"

	"nexus/internal/supervisor/board"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
)

// 장비 판정(deviceAccess·deviceFolder) 시험 — 폴더 없는 주인 전용 길(folderId 0)과, 0이 아닌 길이 그대로인지

const (
	devOwner = int64(1) // 장비 d1·폴더 10의 주인
	visitor  = int64(2) // 폴더 10의 장비 카드가 놓인 구역의 사람(조작)
	stranger = int64(3) // 아무 자격 없는 회원
	admin    = int64(9) // 관리자 — 판정은 perms를 읽지 않으므로 다른 회원과 같아야 한다
)

// fakeDeviceDB: deviceQuerier의 가짜. calls = 부른 조회 이름(폴더 없는 길이 방문자 근거를 읽지 않는지 확인)
type fakeDeviceDB struct {
	devices map[string]int64 // 장비 이름 -> 주인
	nodes   map[int64]supervisordb.Node
	keys    map[int64]string // 폴더 -> 적용되는 device_key
	perms   map[[2]int64]int16
	roots   map[[2]int64][]supervisordb.ListDeviceCardRootsRow
	failDev error
	calls   []string
}

func (f *fakeDeviceDB) GetDevice(_ context.Context, mainKey string) (supervisordb.Device, error) {
	f.calls = append(f.calls, "GetDevice")
	if f.failDev != nil {
		return supervisordb.Device{}, f.failDev
	}
	owner, ok := f.devices[mainKey]
	if !ok {
		return supervisordb.Device{}, pgx.ErrNoRows
	}
	return supervisordb.Device{MainKey: mainKey, OwnerUserID: owner}, nil
}

func (f *fakeDeviceDB) GetNodeByID(_ context.Context, id int64) (supervisordb.Node, error) {
	f.calls = append(f.calls, "GetNodeByID")
	n, ok := f.nodes[id]
	if !ok {
		return supervisordb.Node{}, pgx.ErrNoRows
	}
	return n, nil
}

func (f *fakeDeviceDB) NodePermission(_ context.Context, arg supervisordb.NodePermissionParams) (int16, error) {
	f.calls = append(f.calls, "NodePermission")
	if n, ok := f.nodes[arg.NodeID]; ok && n.OwnerUserID == arg.UserID {
		return supervisordb.PermOwner, nil
	}
	return f.perms[[2]int64{arg.UserID, arg.NodeID}], nil
}

func (f *fakeDeviceDB) ResolveDeviceKey(_ context.Context, arg supervisordb.ResolveDeviceKeyParams) (pgtype.Text, error) {
	f.calls = append(f.calls, "ResolveDeviceKey")
	key, ok := f.keys[arg.ID]
	return pgtype.Text{String: key, Valid: ok}, nil
}

func (f *fakeDeviceDB) ListDeviceCardRoots(_ context.Context, arg supervisordb.ListDeviceCardRootsParams) ([]supervisordb.ListDeviceCardRootsRow, error) {
	f.calls = append(f.calls, "ListDeviceCardRoots")
	return f.roots[[2]int64{arg.UserID, arg.NodeID}], nil
}

func newFakeDeviceDB() *fakeDeviceDB {
	return &fakeDeviceDB{
		devices: map[string]int64{"d1": devOwner, "d2": stranger},
		nodes: map[int64]supervisordb.Node{
			10: {ID: 10, OwnerUserID: devOwner, Kind: supervisordb.NodeKindFolder}, // d1 지정
			11: {ID: 11, OwnerUserID: devOwner, Kind: supervisordb.NodeKindScript},
			12: {ID: 12, OwnerUserID: devOwner, Kind: supervisordb.NodeKindFolder}, // 장비 지정 없음
			13: {ID: 13, OwnerUserID: devOwner, Kind: supervisordb.NodeKindFolder}, // 남의 장비 d2가 지정됨(주인 바뀜)
		},
		keys:  map[int64]string{10: "d1", 11: "d1", 13: "d2"},
		perms: map[[2]int64]int16{{visitor, 10}: supervisordb.PermOperate},
		roots: map[[2]int64][]supervisordb.ListDeviceCardRootsRow{
			{visitor, 10}: {
				{Kind: board.KindDevice, Instance: "d1#s1", RootPath: "/share", Level: supervisordb.PermOperate},
				{Kind: board.KindImage, Instance: "d1#s1", RootPath: "/pic/a.png", Level: supervisordb.PermView},
			},
		},
	}
}

// statusOf: 판정은 거절을 panic(web.Err)으로 낸다 -> 상태 코드와 글로 받는다. 통과 = 200
func statusOf(fn func()) (status int, msg string) {
	defer func() {
		if r := recover(); r != nil {
			ce, ok := r.(web.ClientError)
			if !ok {
				panic(r)
			}
			status, msg = ce.Status, ce.Error.Error()
		}
	}()
	fn()
	return 200, ""
}

// 불변식 1: folderId 0 길은 요청한 사람 == 장비 주인만. 방문자·다른 회원·관리자는 404
func TestOwnerRoute(t *testing.T) {
	ctx := context.Background()
	cases := []struct {
		name    string
		user    int64
		mainKey string
		want    int
	}{
		{"장비 주인", devOwner, "d1", 200},
		{"다른 회원", stranger, "d1", 404},
		{"관리자(남의 장비)", admin, "d1", 404},
		{"폴더 길로는 닿는 방문자", visitor, "d1", 404},
		{"없는 장비", devOwner, "nope", 404},
		{"빈 장비 이름", devOwner, "", 404},
		{"남의 장비(주인이 남의 것을 요청)", devOwner, "d2", 404},
	}
	for _, c := range cases {
		for _, sub := range []string{"s1", ""} { // subKey "" = 장비 전체 실행 목록
			db := newFakeDeviceDB()
			var grant deviceGrant
			status, msg := statusOf(func() { grant = deviceAccess(ctx, db, c.user, 0, c.mainKey, sub) })
			if status != c.want {
				t.Errorf("deviceAccess %s(sub %q): %d %q, 기대 %d", c.name, sub, status, msg, c.want)
			}
			if status == 404 && msg != "장비를 찾을 수 없습니다" {
				t.Errorf("deviceAccess %s: 404 글 = %q", c.name, msg)
			}
			if status == 200 {
				if !grant.owner || grant.ownerID != c.user || len(grant.roots) != 0 {
					t.Errorf("deviceAccess %s: grant = %+v", c.name, grant)
				}
				if grant.levelFor("/any", "/where") != supervisordb.PermOwner || grant.rootFor("/any") != "" {
					t.Errorf("deviceAccess %s: 주인 단계·뿌리가 아님", c.name)
				}
			}
			// 폴더 없는 길은 장비 주인만 읽는다 — 폴더·구역 위 카드(방문자 근거)를 읽으면 안 된다(불변식 3)
			if !slices.Equal(db.calls, []string{"GetDevice"}) {
				t.Errorf("deviceAccess %s: 조회 = %v", c.name, db.calls)
			}
		}
		db := newFakeDeviceDB()
		status, msg := statusOf(func() { deviceFolder(ctx, db, c.user, 0, c.mainKey) })
		if status != c.want {
			t.Errorf("deviceFolder %s: %d %q, 기대 %d", c.name, status, msg, c.want)
		}
		if !slices.Equal(db.calls, []string{"GetDevice"}) {
			t.Errorf("deviceFolder %s: 조회 = %v", c.name, db.calls)
		}
	}

	// 조회 실패는 통과가 아니라 500
	db := newFakeDeviceDB()
	db.failDev = errors.New("db down")
	if status, _ := statusOf(func() { deviceAccess(ctx, db, devOwner, 0, "d1", "s1") }); status != 500 {
		t.Errorf("조회 실패: %d, 기대 500", status)
	}
	if status, _ := statusOf(func() { deviceFolder(ctx, db, devOwner, 0, "d1") }); status != 500 {
		t.Errorf("조회 실패(deviceFolder): %d, 기대 500", status)
	}
}

// 불변식 2: 0이 아닌 folderId 길은 그대로(폴더 주인 / 구역 위 카드로 닿는 방문자 / 그 밖 404)
func TestDeviceAccessFolder(t *testing.T) {
	ctx := context.Background()
	cases := []struct {
		name     string
		user     int64
		folder   int64
		mainKey  string
		sub      string
		want     int
		wantText string
	}{
		{"폴더 주인", devOwner, 10, "d1", "s1", 200, ""},
		{"방문자(구역 위 카드)", visitor, 10, "d1", "s1", 200, ""},
		{"방문자 — 다른 인스턴스", visitor, 10, "d1", "s2", 404, "노드를 찾을 수 없습니다"},
		{"방문자 — 인스턴스 안 가림", visitor, 10, "d1", "", 200, ""},
		{"다른 회원", stranger, 10, "d1", "s1", 404, "노드를 찾을 수 없습니다"},
		{"관리자", admin, 10, "d1", "s1", 404, "노드를 찾을 수 없습니다"},
		{"없는 폴더", devOwner, 99, "d1", "s1", 404, "노드를 찾을 수 없습니다"},
		{"음수 folderId는 폴더 없는 길이 아님", devOwner, -1, "d1", "s1", 404, "노드를 찾을 수 없습니다"},
		{"폴더가 아님", devOwner, 11, "d1", "s1", 400, "폴더가 아닙니다"},
		{"장비 지정 없음", devOwner, 12, "d1", "s1", 403, "이 폴더에 지정된 장비가 아닙니다"},
		{"다른 장비", devOwner, 10, "d2", "s1", 403, "이 폴더에 지정된 장비가 아닙니다"},
		{"폴더 주인의 장비가 아님", devOwner, 13, "d2", "s1", 403, "d2 는 이 폴더 소유자가 등록한 장비가 아닙니다"},
	}
	for _, c := range cases {
		db := newFakeDeviceDB()
		var grant deviceGrant
		status, msg := statusOf(func() { grant = deviceAccess(ctx, db, c.user, c.folder, c.mainKey, c.sub) })
		if status != c.want || msg != c.wantText {
			t.Errorf("%s: %d %q, 기대 %d %q", c.name, status, msg, c.want, c.wantText)
		}
		if status == 200 && grant.ownerID != devOwner {
			t.Errorf("%s: ownerID = %d, 기대 폴더 주인", c.name, grant.ownerID)
		}
	}

	// 방문자 단계는 카드의 뿌리 아래에서만
	grant := deviceAccess(ctx, newFakeDeviceDB(), visitor, 10, "d1", "s1")
	for _, c := range []struct {
		path string
		want int16
		root string
	}{
		{"/share", supervisordb.PermOperate, "/share"},
		{"/share/sub/f.txt", supervisordb.PermOperate, "/share"},
		{"/pic/a.png", supervisordb.PermView, "/pic/a.png"},
		{"/pic", supervisordb.PermBlock, ""},
		{"/pic/a.png/x", supervisordb.PermBlock, ""},
		{"/etc", supervisordb.PermBlock, ""},
		{"/share/../etc", supervisordb.PermBlock, ""},
	} {
		if got, root := grant.levelFor(c.path), grant.rootFor(c.path); got != c.want || root != c.root {
			t.Errorf("방문자 %s: 단계 %d 뿌리 %q, 기대 %d %q", c.path, got, root, c.want, c.root)
		}
	}
	if grant.owner {
		t.Error("방문자 grant가 owner")
	}
}

func TestDeviceFolderOwnerOnly(t *testing.T) {
	ctx := context.Background()
	cases := []struct {
		name     string
		user     int64
		folder   int64
		mainKey  string
		want     int
		wantText string
	}{
		{"폴더 주인", devOwner, 10, "d1", 200, ""},
		{"방문자(조작)", visitor, 10, "d1", 403, "권한이 없습니다"},
		{"다른 회원", stranger, 10, "d1", 404, "노드를 찾을 수 없습니다"},
		{"관리자", admin, 10, "d1", 404, "노드를 찾을 수 없습니다"},
		{"없는 폴더", devOwner, 99, "d1", 404, "노드를 찾을 수 없습니다"},
		{"음수 folderId", devOwner, -1, "d1", 404, "노드를 찾을 수 없습니다"},
		{"폴더가 아님", devOwner, 11, "d1", 400, "폴더가 아닙니다"},
		{"장비 지정 없음", devOwner, 12, "d1", 403, "이 폴더에 지정된 장비가 아닙니다"},
		{"다른 장비", devOwner, 10, "d2", 403, "이 폴더에 지정된 장비가 아닙니다"},
		{"폴더 주인의 장비가 아님", devOwner, 13, "d2", 403, "d2 는 이 폴더 소유자가 등록한 장비가 아닙니다"},
	}
	for _, c := range cases {
		status, msg := statusOf(func() { deviceFolder(ctx, newFakeDeviceDB(), c.user, c.folder, c.mainKey) })
		if status != c.want || msg != c.wantText {
			t.Errorf("%s: %d %q, 기대 %d %q", c.name, status, msg, c.want, c.wantText)
		}
	}
}

func TestQueryFolderID(t *testing.T) {
	read := func(query string) (id int64, status int) {
		c := echo.New().NewContext(httptest.NewRequest("GET", "/x"+query, nil), httptest.NewRecorder())
		status, _ = statusOf(func() { id = queryFolderID(c) })
		return id, status
	}
	for _, c := range []struct {
		query  string
		want   int64
		status int
	}{
		{"", 0, 200},
		{"?folderId=", 0, 200},
		{"?folderId=0", 0, 200},
		{"?folderId=17", 17, 200},
		{"?folderId=-4", -4, 200}, // 0이 아니면 폴더 길(없는 노드 = 404)
		{"?folderId=abc", 0, 400},
		{"?folderId=1.5", 0, 400},
	} {
		if id, status := read(c.query); id != c.want || status != c.status {
			t.Errorf("%q: %d (%d), 기대 %d (%d)", c.query, id, status, c.want, c.status)
		}
	}
}

// 불변식 4: 장비 카드(부모)와 요청의 길(폴더 있음·없음)을 섞지 않는다
func TestSameFolderRoute(t *testing.T) {
	node := pgtype.Int8{Int64: 10, Valid: true}
	cases := []struct {
		name     string
		parent   supervisordb.Card
		folderID int64
		want     bool
	}{
		{"폴더 있는 장비 카드 + folderId", supervisordb.Card{Kind: board.KindDevice, NodeID: node}, 10, true},
		{"폴더 있는 장비 카드 + folderId 0", supervisordb.Card{Kind: board.KindDevice, NodeID: node}, 0, false},
		{"폴더 없는 장비 카드 + folderId 0", supervisordb.Card{Kind: board.KindDevice}, 0, true},
		{"폴더 없는 장비 카드 + folderId", supervisordb.Card{Kind: board.KindDevice}, 10, false},
		{"모아 보기 카드는 안 봄", supervisordb.Card{Kind: board.KindRoot}, 0, true},
		{"폴더 카드는 안 봄", supervisordb.Card{Kind: board.KindFolder, NodeID: node}, 0, true},
	}
	for _, c := range cases {
		if got := sameFolderRoute(c.folderID)(c.parent); got != c.want {
			t.Errorf("%s: %v, 기대 %v", c.name, got, c.want)
		}
	}
	if d := dirNode(0); d.Valid {
		t.Error("folderId 0의 dir_node_id가 NULL이 아님")
	}
	if d := dirNode(10); !d.Valid || d.Int64 != 10 {
		t.Errorf("dirNode(10) = %+v", d)
	}
}

// 폴더 없는 장비·이미지·영상 카드는 구역 위에 있어도 방문자에게 안 간다
func TestVisibleToVisitorFolderless(t *testing.T) {
	zone := pgtype.Int8{Int64: 7, Valid: true}
	node := pgtype.Int8{Int64: 10, Valid: true}
	text := func(s string) pgtype.Text { return pgtype.Text{String: s, Valid: true} }
	acc := boardAccess{zones: map[int64]int16{7: supervisordb.PermEdit}}
	owner := boardAccess{owner: true}
	cases := []struct {
		name string
		card supervisordb.Card
		want int16
	}{
		{"폴더 있는 장비", supervisordb.Card{Kind: board.KindDevice, ZoneID: zone, NodeID: node, Instance: text("d1#s1"), RootPath: text("")}, supervisordb.PermEdit},
		{"폴더 없는 장비", supervisordb.Card{Kind: board.KindDevice, ZoneID: zone, Instance: text("d1#s1"), RootPath: text("")}, supervisordb.PermBlock},
		{"폴더 없는 이미지", supervisordb.Card{Kind: board.KindImage, ZoneID: zone, Instance: text("d1#s1"), RootPath: text("/a.png")}, supervisordb.PermBlock},
		{"폴더 없는 영상", supervisordb.Card{Kind: board.KindVideo, ZoneID: zone, Instance: text("d1#s1"), RootPath: text("/a.mp4")}, supervisordb.PermBlock},
		{"폴더 있는 영상", supervisordb.Card{Kind: board.KindVideo, ZoneID: zone, NodeID: node, Instance: text("d1#s1"), RootPath: text("/a.mp4")}, supervisordb.PermEdit},
		{"터미널", supervisordb.Card{Kind: board.KindTerminal, ZoneID: zone, ProcessUid: text("u1")}, supervisordb.PermEdit},
	}
	for _, c := range cases {
		if got := acc.cardLevel(c.card); got != c.want {
			t.Errorf("%s: 방문자 단계 %d, 기대 %d", c.name, got, c.want)
		}
		if got := owner.cardLevel(c.card); got != supervisordb.PermOwner {
			t.Errorf("%s: 주인 단계 %d", c.name, got)
		}
	}
}
