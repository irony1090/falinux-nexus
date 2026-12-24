# history — CURRENT 옛 줄 원문 18 (12-24 `/vault`에 내림)

→ `INDEX-current-archive.md` · 앞 = `history/current-archive-17.md` · `CURRENT.md`

## 세션 시작 시 먼저 할 것 (12-22 — SP1(영역 아래 띠 빼기) 마감, 집 서버 `261222-spotpad` 배포 끝. 모델 = Opus)
1. (끝) 집 서버 = `261222-spotpad` 배포 끝(12-22 사용자, curl 확인) → `REF-home-deploy-updater.md` "12-22". 다음 파트 = `BACKLOG.md`에서 고름
2. (끝) test3 = `261222-spotpad`(12-22 사용자 요청). 보관 터미널 4개는 `261219-basezoom/worker -hold` = **그 폴더 지우지 말 것**
3. (끝) 사용자 화면 확인 "확인했어"(12-22). 옛 위치는 기기마다 Shift+글자로 다시 등록해야 적용됨
4. git: `fix/spot-pad` -> dev(`d4d58a7`) -> master(`e48b941`, 태그 `supervisor-261222-spotpad`) 머지·push 끝, 작업 폴더 = dev

## 세션 시작 시 먼저 할 것 (12-19 밤 — BZ(기준 배율) 마감·집 서버 `261219-basezoom` 배포 끝. 모델 = Opus)
1. (끝) 집 서버 = `261219-basezoom` 배포 끝(12-19 밤 사용자, curl 확인 → `REF-home-deploy-updater-1219.md` "12-19 밤") · test3 = `261219-basezoom`(12-19 22:47 교체)
2. git: `feat/base-zoom` -> dev(`31017ba`) -> master(`f07ccf0`, 태그 `supervisor-261219-basezoom`) 머지 끝, **dev·master·태그 push 끝(12-19 밤)** · 작업 폴더 = dev
3. 개발 쪽(8011·8022·개발 worker) = 12-19 밤 사용자 요청으로 끔
- 이번 파트 = `INDEX-desk-1219.md` · 몸짓 규칙 원본 `REF-gesture-rules.md`(기준 배율 반영)

## 세션 시작 시 먼저 할 것 (12-18 저녁 — HP·WP·DZ·영역 맞춤 마감·배포 끝(test3·집 서버 = `261218-wheel`). 모델 = Opus)
1. 없음 — 사용자 지시를 기다린다(12-18 저녁 집 서버 `261218-wheel` 배포 확인 끝 → `REF-home-deploy-updater-1219.md` "12-18 저녁"). 다음 파트 = `BACKLOG.md`에서 고름
2. (끝) 12-18 저녁 사용자 "앗차쪽은 건들지마. test3도 바꿔주고 옛빌드는 지워줘" -> test3 = `261218-wheel`(17시쯤), `261214-guide` 지움. **atcha(`/home/jh-bae/irony/community`)는 건드리지 않는다**
3. (끝) herdr 시험 칸 `w7:pK` 닫음(12-18 저녁) · 개발 서버 8011·8022·개발 worker = 12-18 저녁 사용자 요청으로 끔
- **12-16 robots.txt 되살림**(`apps/frontend-react/public/robots.txt`) — 12-18 `261218-wheel`로 test3·집 서버 배포 끝(`/robots.txt` 200 확인) → `REF-external-access.md` "검색 엔진 색인 금지"
- 배포 상태: test3 8013 = **`build/261219-basezoom`(12-19 22:47 교체, 태그 `supervisor-261219-basezoom`)** · 집 서버 = **`261219-basezoom`**(12-19 밤)(12-18 저녁 사용자 배포, curl 확인). **test1 꺼짐**(12-18 11:18 HP 확인용으로 켰다가 저녁에 사용자 요청으로 끔). 다시 켜는 법 = 아래 "운영 상태"(개발 DB goose **v13**)
