# REF — 장비 디렉토리 경로 북마크 (2026-12-30~)

> → 이력 `history/dir-marks.md` · → `CURRENT.md` · 바탕 = `REF-path-input.md`(경로 줄) · `REF-root-devices.md`(폴더 없는 주인 전용)

**상태: 마감(12-30) — 구현·시험(193/193)·사용자 확인·dev 머지 끝, 배포 전**

## 사용자 결정 (12-30)
| 번호(이름) | 결정 |
|---|---|
| BM-Q1(누구 것) | 내 계정만 봄 |
| BM-Q2(묶는 단위) | 장비(메인키)마다. 같은 장비의 instance끼리 같이 씀 |
| BM-Q3(이름) | 폴더 이름 자동으로 시작 + 직접 바꿀 수도 있음 |
| 범위 | 장비 디렉토리 카드의 폴더만(Nexus 폴더 카드·파일은 뺌) |

## 서버 (apps/core)
- 테이블 `dir_marks`(마이그레이션 00014). `name` `''` = 폴더 이름 자동. 회원·장비를 지우면 같이 지워짐(FK CASCADE)
- 유일 = `(user_id, main_key, md5(path))`. 경로가 4096바이트까지라 그대로 색인하면 btree 한 줄 한도(약 2700바이트)를 넘음
- `router/dirMark.go`: `GET /dir-marks?mainKey` · `POST /dir-marks {mainKey, subKey, folderId, path}` · `PATCH /:id {name}` · `DELETE /:id`. 바꾸는 요청은 모두 그 장비의 새 목록을 돌려줌
- 인가: 회원만(손님 403). 추가 = `requireDeviceAccess` + 보기 단계(목록 보기와 같은 판정), 나머지 = 본인 행만(남의 id 404). 북마크는 글자일 뿐이라 이동할 때 장비 API가 다시 판정함
- 장비마다 50개, 이름 40자. 이미 있는 경로를 다시 추가하면 그대로(이름 유지)
- 바뀌면 `DIRMARK:CHANGE {mainKey}`를 계정 토픽으로 -> 다른 탭·기기가 다시 읽음

## 프론트 (apps/frontend-react)
- `feature/device/DirMarks.tsx` = 경로 줄 왼쪽 묶음(`CardNav` children)의 마지막 칸. 오른쪽 도구 묶음은 좁으면 스크롤에 가려져 왼쪽에 둠
- 고르면 `goIn`(카드 안 이동)이라 뒤로 가기 기록에 남음. 지워진 폴더 = 원래 있던 목록 오류 화면
- 목록 = react-query `['DIR_MARKS', mainKey]` 하나 -> 같은 장비 카드끼리 바로 같이 바뀜
- 같은 폴더 판정 `pathText.ts` `samePath`: Windows는 대소문자·구분자 종류 무시(화면 표시용, 서버의 유일 조건은 글자 그대로)

## 지킬 것
- 메뉴·이름 창은 React 사건을 멈춰야 함(`still`). 포털이어도 경로 줄로 올라가 경로 입력칸이 열림
- 로그인 계정이 바뀌면 `queryClient`를 비워야 함(`auth.store.ts`, BM-B1): query 키에 계정이 없어 앞 계정 값이 보임
- 추가는 `LockDirMarks` 뒤에 넣고 셈(순서 의존, BM-B5)
