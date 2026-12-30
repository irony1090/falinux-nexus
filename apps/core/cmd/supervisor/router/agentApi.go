package router

import (
	"log"
	"net/http"

	"nexus/internal/protocol"
	"nexus/internal/supervisor/board"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/web"

	"github.com/labstack/echo/v4"
)

// 카드의 에이전트 허용 값·기록(브라우저 쪽) — REF-agent-mcp.md "약속"

type cardAgentRequest struct {
	Access string `json:"access" validate:"required,oneof=block read write"`
}

// requireAgentCard: 탁자 주인의 터미널 카드만
func requireAgentCard(c echo.Context, userID int64) (supervisordb.Card, supervisordb.Board, boardAccess) {
	card, b, acc := requireCard(c, userID, paramID(c), supervisordb.PermView)
	if !acc.owner {
		panic(web.Err(403, "탁자 주인만 할 수 있습니다"))
	}
	if card.Kind != board.KindTerminal || !card.ProcessUid.Valid {
		panic(web.Err(400, "터미널 카드가 아닙니다"))
	}
	return card, b, acc
}

// PUT /cards/:id/agent {access}
func (r *supervisorRouter) setCardAgent(c echo.Context) error {
	sess := r.requireSession(c)
	card, b, acc := requireAgentCard(c, sess.Data.ID)
	body := bindBody[cardAgentRequest](c)
	card = lockCard(c, card.ID)
	if card.AgentAccess != body.Access {
		var err error
		if card, err = TxQueries(c).SetCardAgentAccess(c.Request().Context(), supervisordb.SetCardAgentAccessParams{ID: card.ID, Access: body.Access}); err != nil {
			panic(web.Err(500, "%v", err))
		}
		r.publishCardsAfterCommit(c, b.Hash, card.ID)
	}
	return c.JSON(http.StatusOK, cardView(c, sess.Data.ID, b, acc, card))
}

// GET /cards/:id/agent/log
func (r *supervisorRouter) cardAgentLog(c echo.Context) error {
	sess := r.requireSession(c)
	card, _, _ := requireAgentCard(c, sess.Data.ID)
	return c.JSON(http.StatusOK, map[string]any{"items": agents.items(card.ProcessUid.String)})
}

// publishAgent: 그 터미널을 볼 수 있는 사람 모두에게(process 토픽)
func (r *supervisorRouter) publishAgent(uid, state string) {
	if err := r.subscribeHub.Publish(processTopic(uid), protocol.MsgProcessAgent, protocol.AgentEvent{UID: uid, State: state}); err != nil {
		log.Printf("[agent] 발행 실패 uid=%s: %v", uid, err)
	}
}
