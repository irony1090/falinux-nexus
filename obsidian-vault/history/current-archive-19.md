# CURRENT 옛 줄 원문 19 (2026-12-30 저녁에 내림)

→ `CURRENT.md` · `INDEX-current-archive.md`

- **herdr 칸(12-27)**: 내 세션 = `w7:pE`, 시험 칸은 12-27 닫음(없음). 5051은 12-27 community의 test2 서버가 씀 = 끄지 말 것(시험은 5053~). herdr 서버는 pts/5 카드(`proc=M03FF…`)에서 띄움, 클라이언트 pts/2 = `kscyz…`(내 칸을 봄)·pts/1 = `GBgWc…`. 칸 지시문·임시 스크립트 = `~/.cache/nexus-claude/ct/`. 새로 켜는 법·대기 함정 = 메모리 `herdr_agent_usage.md`. 다시 쓰기 전 `/context` 70% 확인 또는 `/exit` 뒤 새로
- 12-14 밤까지의 맨 위 블록 원문·12-15에 내린 줄 → `history/current-archive-16.md`
- 12-15 `/vault` ~ 12-18 오전의 맨 위 블록 원문(12-15·12-16에 한 것, 다음 일 후보) → `history/current-archive-17.md`
- 시험에서 나와 고친 것(12-10, FL-B1~B3·FL-C1~C4) = 모두 커밋·배포 끝 → `REF-fling.md`·`REF-fling-area.md` "시험에서 나온 것"
- git 기록: **12-27: `feat/tap-focus` -> dev(`06abf7b`) -> master(`bb4007f`), 태그 `supervisor-261227-tapfocus`, push 끝. 12-30: `feat/dir-bookmark` -> dev 머지, push 안 함, `feat/agent-mcp` -> dev -> master + 태그 `supervisor-261230-agent`, `feat/env-registry` -> dev -> master + 태그 `supervisor-261230-envlist`, push 끝**(배포 기록까지 master에 올린 전례 = 태그 `supervisor-261224-shortcuts-deployed`).

## 12-30 밤 — 에이전트 자리 도구 마감 때 내린 맨 위 블록
### 세션 시작 시 먼저 할 것 (12-30 밤)
1. 집 서버 `261230-termpinch` 배포·curl 확인 끝(12-30 22:48) = 다시 묻지 않음
2. PF8(고른 터미널 두 손가락 끊김) 폰 확인 끝(12-30 밤 사용자 "축소 잘 돼") = 다시 묻지 않음. 가로 쓸기는 따로 말 없음. 부탁했던 것: 고른 터미널 안 두 손가락 축소·확대, 한 손가락 가로 쓸기(넘치는 터미널)
3. **열린 질문 PF9(폴더 목록 두 손가락 끊김)를 고칠지** 답을 받는다. 그 뒤 파트(에이전트 자리 도구) 마감을 물음
4. push는 하지 않음(요청 때만)

### 하던 일 / 다음 한 걸음
- **파트 = 에이전트 자리 도구** → `REF-agent-place.md` · 이력 `history/agent-place.md`. dev·master 머지, 태그 `supervisor-261230-agentplace`, 집 서버 배포(12-30 17:04)·실사용 확인 끝. 연결선은 사용자 PC에서 "선 잘 보여" 확인

| 작업 | 상태 |
|---|---|
| PL1~PL6(자리·크기·화면 보기·연결선), PF1~PF5(시험에서 나온 다섯 건) | 끝, 배포됨 |
| PF7(화면 밖에서 크기 바뀌면 글자가 늘어남) · PF6(AI가 연 터미널의 크기 주인) | 끝(12-30). 빌드 `261230-termstretch`, master·태그, test3 링크, 집 서버 배포·확인까지 |
| PF8(고른 터미널 두 손가락 끊김) | 끝(12-30 밤). 빌드 `261230-termpinch`, master·태그, test3 링크, 집 서버 배포·curl 확인(22:48), 사용자 폰 확인(축소) |
| 폰·iPad 확인, 파트 마감(INDEX로 접기) | PF6·PF7 배포 뒤 사용자 확인을 받고 |

- 결정: 둘 다 Opus가 직접(시험도 직접, 재현 스크립트가 있음). PF6은 **에이전트가 열 때만** 마지막으로 만진 화면에 줌, 사용자가 "이 탭 크기로 맞추기"로 정한 것은 안 바꿈
- 열린 터미널: `move-nexus`(나). 내가 연 것은 모두 닫음(12-30). `모델앱-0.9.0`은 다른 AI가 연 것 = 건드리지 않음. 사용자에게 말할 때 터미널은 번호가 아니라 제목으로
- 이 세션의 nexus 도구는 옛 목록일 수 있음(`view_desk`가 안 보이면 `~/.cache/nexus-claude/ct/agent-place/mcp-call.py`처럼 토큰으로 직접 부름, 값은 출력하지 않음)
- 사용자가 켜 둔 다른 프로그램(node)이 8013을 씀(12-30) = 끄지 않음
- | Q10(폴더 목록도 고칠지) | "폴더 카드 목록에서도 같은 끊김이 있는데(PF9), 이어서 고칠까요?" | 고치면 목록 스크롤을 앱이 직접 맡아 스크롤 느낌이 바뀔 수 있음 | 폰에서 실제로 불편하면 고치기 추천 | 아래 PF9 줄 |
