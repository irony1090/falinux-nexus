package router

import (
	"context"
	"errors"
	"net/url"
	"regexp"

	supervisordb "nexus/internal/supervisor/db/gen"

	"github.com/jackc/pgx/v5"
)

// NJ(알림 눌러 카드로, vault REF-push-jump.md): 셸 env NEXUS_PUSH_LINK = 그 터미널 카드로 가는 앱 안 링크.
// 카드는 실행 뒤에 생기므로 카드 id가 아니라 process uid로 가리킨다(NJ-5). 보낼 때 받는 사람마다 그 카드를 볼 수 있는지 다시 본다(NJ-4)

const pushLinkEnv = "NEXUS_PUSH_LINK"

var jumpPathRe = regexp.MustCompile(`^/b/[0-9a-f]{12}$`)

func pushJumpLink(hash, uid string) string { return "/b/" + hash + "?proc=" + url.QueryEscape(uid) }

// withPushLink: 맨 앞에 둔다 — 셸 env는 앞의 것이 이김(프리셋에 같은 이름이 있어도 이 값)
func withPushLink(env []string, hash, uid string) []string {
	if hash == "" {
		return env
	}
	return append([]string{pushLinkEnv + "=" + pushJumpLink(hash, uid)}, env...)
}

// jumpUID: 링크가 /b/<hash>?proc=<uid> 모양(그 밖의 쿼리·조각 없음)이면 uid
func jumpUID(link string) (string, bool) {
	u, err := url.Parse(link)
	if err != nil || u.Fragment != "" || !jumpPathRe.MatchString(u.Path) {
		return "", false
	}
	q := u.Query()
	if len(q) != 1 || len(q["proc"]) != 1 || q.Get("proc") == "" {
		return "", false
	}
	return q.Get("proc"), true
}

// pushJumpLinks: 받는 사람마다 줄 링크. 카드가 없으면 모두 "", 볼 수 없는 사람도 "". hash는 카드가 지금 있는 탁자로 고친다
func pushJumpLinks(ctx context.Context, q *supervisordb.Queries, link string, users []int64) (map[int64]string, error) {
	out := make(map[int64]string, len(users))
	uid, ok := jumpUID(link)
	if !ok {
		for _, u := range users {
			out[u] = link
		}
		return out, nil
	}
	card, err := q.GetCardByProcess(ctx, uid)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, nil
	}
	if err != nil {
		return nil, err
	}
	b, err := q.GetBoard(ctx, card.BoardID)
	if err != nil {
		return nil, err
	}
	fixed := pushJumpLink(b.Hash, uid)
	for _, u := range users {
		acc, err := loadBoardAccess(ctx, q, u, b)
		if err != nil {
			return nil, err
		}
		if acc.cardLevel(card) >= supervisordb.PermView {
			out[u] = fixed
		}
	}
	return out, nil
}
