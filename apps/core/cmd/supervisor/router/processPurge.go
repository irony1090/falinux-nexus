package router

import (
	"context"
	"errors"
	"log"
	"slices"
	"time"

	supervisordb "nexus/internal/supervisor/db/gen"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// 끝난 process 주기 삭제 — K2(supervisor 정리), REF-react-rework-s2.md "종료·정리"
// 카드가 남아 있으면 끝난 지 7일 뒤(안 오는 사람 때문에 카드가 계속 남지 않게), 카드가 없으면 24시간 뒤. 카드를 먼저 지우고(자식의 부모를 올림) process를 지운다

const (
	purgeBareAge = 24 * time.Hour
	purgeCardAge = 7 * 24 * time.Hour
	purgeEvery   = time.Hour
)

func (r *supervisorRouter) runPurge() {
	bare, carded, every := envDuration("SUPERVISOR_PURGE_BARE_AGE", purgeBareAge), envDuration("SUPERVISOR_PURGE_CARD_AGE", purgeCardAge), envDuration("SUPERVISOR_PURGE_EVERY", purgeEvery)
	for {
		now := time.Now()
		if err := r.purgeProcesses(now.Add(-bare), now.Add(-carded)); err != nil {
			log.Printf("[purge] %v", err)
		}
		time.Sleep(every)
	}
}

// purgeProcesses: 카드 없는 것은 bareBefore, 카드 있는 것은 cardedBefore보다 먼저 끝난 process를 지우고 사라진 카드를 알린다
func (r *supervisorRouter) purgeProcesses(bareBefore, cardedBefore time.Time) error {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	gone := map[string][]int64{}   // 탁자 hash -> 사라진 카드
	zones := map[string][]int64{}  // 탁자 hash -> 그 카드들이 있던 구역(방문자에게 신호)
	raised := map[string][]int64{} // 탁자 hash -> 부모가 바뀐 카드
	n := 0
	err := inTx(ctx, func(q *supervisordb.Queries) error {
		rows, err := q.ListExpiredProcesses(ctx, supervisordb.ListExpiredProcessesParams{
			BareBefore:   pgtype.Timestamptz{Time: bareBefore, Valid: true},
			CardedBefore: pgtype.Timestamptz{Time: cardedBefore, Valid: true},
		})
		if err != nil || len(rows) == 0 {
			return err
		}
		uids := make([]string, 0, len(rows))
		var boards []int64
		for _, row := range rows {
			uids = append(uids, row.Uid)
			if row.CardID.Valid {
				boards = append(boards, row.BoardID.Int64)
				gone[row.Hash] = append(gone[row.Hash], row.CardID.Int64)
				if row.ZoneID.Valid {
					zones[row.Hash] = append(zones[row.Hash], row.ZoneID.Int64)
				}
			}
		}
		// 순서 의존: 탁자 행 -> 카드 행. 카드가 같이 지워지므로 그 탁자 행을 먼저 잠근다(id 순서) — 열기·닫기와 한 줄로
		if len(boards) > 0 {
			if _, err := q.LockBoards(ctx, boards); err != nil {
				return err
			}
		}
		for _, row := range rows {
			if !row.CardID.Valid {
				continue
			}
			// 부모는 잠근 뒤에, 한 장씩 다시 읽는다 — 부모·자식이 같이 지워지면 앞에서 올린 값이 있어야 남는 카드가 조부모까지 올라간다
			card, err := q.LockCard(ctx, row.CardID.Int64)
			if errors.Is(err, pgx.ErrNoRows) {
				continue
			}
			if err != nil {
				return err
			}
			ids, err := deleteProcCard(ctx, q, card)
			if err != nil {
				return err
			}
			raised[row.Hash] = append(raised[row.Hash], ids...)
		}
		n = len(uids)
		return q.DeleteProcesses(ctx, uids)
	})
	if err != nil {
		return err
	}
	for hash, ids := range gone {
		r.publishCardsTo(hash, "", zones[hash], ids...)
	}
	for hash, ids := range raised {
		ids = slices.DeleteFunc(ids, func(id int64) bool { return slices.Contains(gone[hash], id) })
		slices.Sort(ids)
		if ids = slices.Compact(ids); len(ids) > 0 {
			r.publishCards(hash, "", ids...)
		}
	}
	if n > 0 {
		log.Printf("[purge] 끝난 process %d개 삭제(카드 %d장 같이)", n, func() (c int) {
			for _, ids := range gone {
				c += len(ids)
			}
			return
		}())
	}
	return nil
}
