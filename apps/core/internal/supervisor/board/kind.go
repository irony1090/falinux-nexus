// Package board: 탁자·카드의 순수 규칙(종류 표·자리 계산·이동 기록). DB·HTTP를 모른다 — REF-react-rework-s1.md
package board

import (
	"encoding/json"
	"errors"
	"strings"
)

const (
	KindRoot     = "root" // 모아 보기 카드 — 탁자마다 하나, 서버만 만들고 못 닫음
	KindFolder   = "folder"
	KindDevice   = "device"
	KindImage    = "image"
	KindVideo    = "video"
	KindTerminal = "terminal"
	KindDevInfo  = "devinfo" // 장비 상세 — instance = 메인키(# 없음)
	KindDevNew   = "devnew"  // 장비 등록 — 등록하면 같은 카드가 devinfo로 바뀜(POST /cards/:id/registered)
)

// 크기·자리 한계(탁자 px). INT 넘침과 실수로 생긴 값을 막는다
const (
	MaxSize  = 4000
	MaxCoord = 1_000_000
)

type Size struct{ W, H int }

// Refs: 카드가 가리키는 것(cards 표의 참조 열). nil = 비어 있음
type Refs struct {
	NodeID     *int64
	ProcessUID *string
	Instance   *string
	Path       *string
}

// Kind: 종류를 비교하지 말고 능력으로 묻는다. 새 종류 = Kinds 줄 하나
type Kind struct {
	CanParent  bool // 다른 카드를 연다(parent가 될 수 있음)
	HoldsProc  bool // process를 담음(process_uid)
	ServerOnly bool // 열기 API로 못 만듦(서버만 넣음)
	Fixed      bool // 못 닫음
	HasHistory bool // 카드 안 이동 기록(state.back·fwd)
	ShowsFile  bool // 파일 하나를 보여 줌 — 보기 사본·이어보기 위치를 남겨 둘 근거
	NodeRoot   bool // 공유 뿌리 = 노드(root_node_id). 뿌리가 없으면(루트 목록) 방문자에게 안 보임 — S3-Q2(루트 목록을 보는 폴더 카드)
	PathRoot   bool // 공유 뿌리 = 장비 경로(root_path)
	OwnerOnly  bool // 방문자에게 안 줌(모아 보기 카드)
	Default    Size
	Min        Size
	check      func(Refs) error
}

var Kinds = map[string]Kind{
	KindRoot: {CanParent: true, ServerOnly: true, Fixed: true, OwnerOnly: true,
		Default: Size{420, 480}, Min: Size{240, 160}, check: noRefs},
	// node_id nil = 내 루트 목록
	KindFolder: {CanParent: true, HasHistory: true, NodeRoot: true,
		Default: Size{480, 420}, Min: Size{240, 160}, check: func(r Refs) error {
			if r.ProcessUID != nil || r.Instance != nil || r.Path != nil {
				return errors.New("폴더 카드에는 nodeId만 둘 수 있습니다")
			}
			return nil
		}},
	// node_id = 장비가 묶인 폴더(nil = 폴더 없는 주인 전용), path "" = 최상위
	KindDevice: {CanParent: true, HasHistory: true, PathRoot: true,
		Default: Size{560, 420}, Min: Size{240, 160}, check: func(r Refs) error {
			if err := deviceRefs(r); err != nil {
				return err
			}
			return nil
		}},
	KindImage: {ShowsFile: true, PathRoot: true, Default: Size{480, 360}, Min: Size{160, 120}, check: fileRefs},
	KindVideo: {ShowsFile: true, PathRoot: true, Default: Size{640, 400}, Min: Size{240, 160}, check: fileRefs},
	KindTerminal: {HoldsProc: true, ServerOnly: true,
		Default: Size{720, 450}, Min: Size{320, 200}, check: func(r Refs) error {
			if r.ProcessUID == nil || *r.ProcessUID == "" {
				return errors.New("터미널 카드에 processUid가 없습니다")
			}
			if r.NodeID != nil || r.Instance != nil || r.Path != nil {
				return errors.New("터미널 카드에는 processUid만 둘 수 있습니다")
			}
			return nil
		}},
	KindDevInfo: {OwnerOnly: true, Default: Size{480, 432}, Min: Size{368, 288}, check: devInfoRefs},
	KindDevNew:  {OwnerOnly: true, Default: Size{480, 432}, Min: Size{368, 288}, check: noRefs},
}

func noRefs(r Refs) error {
	if r.NodeID != nil || r.ProcessUID != nil || r.Instance != nil || r.Path != nil {
		return errors.New("이 카드에는 참조를 둘 수 없습니다")
	}
	return nil
}

// deviceRefs: NodeID는 없어도 된다(nil = 폴더 없는 주인 전용, Folderless). 0 이하는 "없음"과 섞이지 않게 거절
func deviceRefs(r Refs) error {
	if r.Instance == nil || !strings.Contains(*r.Instance, "#") || r.Path == nil {
		return errors.New("장비 카드에 instance·path가 없습니다")
	}
	if r.NodeID != nil && *r.NodeID <= 0 {
		return errors.New("장비 카드의 nodeId가 올바르지 않습니다")
	}
	if r.ProcessUID != nil {
		return errors.New("장비 카드에는 processUid가 없습니다")
	}
	return nil
}

func devInfoRefs(r Refs) error {
	if r.Instance == nil || *r.Instance == "" || strings.Contains(*r.Instance, "#") {
		return errors.New("장비 상세 카드에 장비 이름(instance)이 없습니다")
	}
	if r.NodeID != nil || r.ProcessUID != nil || r.Path != nil {
		return errors.New("장비 상세 카드에는 instance만 둘 수 있습니다")
	}
	return nil
}

func fileRefs(r Refs) error {
	if err := deviceRefs(r); err != nil {
		return errors.New("이미지·영상 카드의 nodeId·instance·path가 올바르지 않습니다")
	}
	if *r.Path == "" {
		return errors.New("이미지·영상 카드에 파일 경로가 없습니다")
	}
	return nil
}

// Folderless: 폴더 없이 장비를 가리키는 카드인지(장비·이미지·영상 + node_id 없음) — 장비 주인 전용이라 방문자에게 안 준다.
// hasNode = 그 카드(참조)에 node_id가 있는지
func (k Kind) Folderless(hasNode bool) bool { return k.PathRoot && !hasNode }

// Check: 종류가 있고 참조 열이 그 종류에 맞는지
func Check(kind string, r Refs) error {
	k, ok := Kinds[kind]
	if !ok {
		return errors.New("카드 종류가 올바르지 않습니다")
	}
	return k.check(r)
}

// KindsWhere: 능력으로 고른 종류 이름(SQL에 종류 목록을 줄 때)
func KindsWhere(has func(Kind) bool) []string {
	var out []string
	for name, k := range Kinds {
		if has(k) {
			out = append(out, name)
		}
	}
	return out
}

// InitState: 새 카드의 state — 이동 기록이 있는 종류는 빈 기록({"back":[],"fwd":[]}), 나머지는 {}
func (k Kind) InitState() []byte {
	if !k.HasHistory {
		return []byte(`{}`)
	}
	b, _ := json.Marshal(History{})
	return b
}

// Fit: 크기를 그 종류의 최소 ~ MaxSize 안으로 맞춘다
func (k Kind) Fit(w, h int) Size {
	return Size{W: min(max(w, k.Min.W), MaxSize), H: min(max(h, k.Min.H), MaxSize)}
}

// ValidPos: 자리가 탁자 범위 안인지
func ValidPos(x, y int) bool {
	return x >= -MaxCoord && x <= MaxCoord && y >= -MaxCoord && y <= MaxCoord
}
