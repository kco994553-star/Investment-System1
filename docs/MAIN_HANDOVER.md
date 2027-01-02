# Main 전체 인수인계 (2026-12-23)

대표 지시(2026-12-23)에 따라 투자시스템 개발을 GPT와 OpenAI Codex 중심으로 옮긴다. 이 문서는 기존 Main(Claude Code)의 일을 새 Codex Main이 이어받는 데 필요한 것만 모은다. 기준 시각은 2026-12-23 12:15 UTC다.

- 먼저 읽을 것: [START_HERE](../START_HERE.md) → [방향 전환 대장](SPEC/DIRECTION_CHANGES.md) → [WORKING_RULES](../WORKING_RULES.md) → 이 문서. 작업 규칙은 그 문서들이 정본이며 여기서 되풀이하지 않는다.
- [CURRENT_HANDOFF](../CURRENT_HANDOFF.md)는 11/28까지의 상태다. 그 뒤의 현재 상태는 이 문서가 우선한다.
- 비밀값은 적지 않았다. 설정 이름과 위치만 있다.
- 7절의 권한안은 제안이다. 역할 문서의 변경은 #815에서 한다.

## 1. 지금 멈추면 안 되는 것

| 작업 | 시작하는 주체 | 시각(UTC) | Claude 세션이 없어지면 |
|---|---|---|---|
| **KIS 일일 수집** (`kis-stock-publish`) | **Claude 예약 작업**이 점검한 뒤 직접 실행 | 매일 04:05 | **멈춘다.** GitHub 예약은 주석 처리돼 있다 |
| Codex PR 확인·병합·게시 | Claude 예약 작업 | 매시 11분(04시 제외) | 멈춘다 |
| 저녁 요약 | Claude 예약 작업 | 10:47(19:47 KST) | 멈춘다 |
| 자문 세션 점검 | 다른 Claude 세션의 1회 예약(스스로 다시 예약) | 약 3시간마다 | 멈춘다 |
| 비공개 조립 (`private-assembly`) | 사람이 직접 실행, 예약 없음 | 필요할 때 | 마지막 판이 유지되고 갱신은 멈춘다 |
| SEC·매크로·공시 공개 입력 (`sec-daily-public-inputs`) | GitHub cron | 22:17(실제 시작은 최근 00:53~03:18) | 계속된다 |
| KIS 종목 마스터 (`kis-security-master`) | GitHub cron, KIS 열쇠 없음 | 평일 하루 5회 | 계속된다 |
| 화면 시험 (`browser-look`, `browser-date-shift`) | GitHub cron | 18:41, 19:17, 토 19:47 | 계속된다 |

Claude 예약 작업의 내용은 GitHub에 없으므로 부록 A에 옮겼다. 작업은 지금도 켜져 있고, 이번 인수인계에서 바꾸거나 새로 만든 것은 없다.

### KIS 일일 수집을 넘기는 순서
**시작 주체는 언제나 하나다.** 장부의 중복 거절은 마지막 방어일 뿐이다. 장부의 `locked`는 단계 잠금으로도 쓰여 그것만으로 모든 실행을 막지 않는다.

| 정할 것 | 지금 | 전환 뒤 |
|---|---|---|
| 시작 주체 | 기존 Main의 Claude 예약 | Codex Main(시작 수단 미정) |
| 예약 시각 | 04:05 UTC | 같음 |
| 기존 예약을 끄는 사람 | 기존 Main. 만든 세션만 고친다 | — |
| 종료 확인자 | — | 대표와 Codex Main. 기존 예약이 꺼진 화면이나 조회 결과를 #437에 남긴다 |
| 응답이 없거나 불확실할 때 | 다시 보내지 않음 | 다시 보내지 않음 |

1. Codex가 3.1절 점검을 읽기 전용으로 하루 해 보고 Claude 쪽 결과와 맞춘다.
2. Codex 쪽의 워크플로 실행 권한을 확인한다. **시험 삼아 실행하지 않는다.** 실행하면 실제 수집이다.
3. 대표가 전환일을 승인한다.
4. 전환일 전날 마지막 실행이 끝난 뒤 기존 예약을 끄고 증빙을 남긴다. **증빙이 없으면 새 주체는 보내지 않는다.** 그날은 기존 주체가 맡거나 쉰다.
5. 새 주체는 3.1절 점검을 모두 통과했을 때 한 번만 보낸다. 응답을 잃었으면 실행 목록만 조회하고 다시 보내지 않는다.
6. 첫 실행의 결과, 장부, 기준일이 맞으면 전환을 마친다. 문제가 생기면 그날은 다시 돌리지 않는다.

대체 수단은 대표가 폰에서 누르는 것이다: 비공개 저장소 → Actions → `kis-stock-publish` → Run workflow → `main`, `job=publish`, `mode=daily`, `diagnose_only=no`. GitHub cron은 늦게 시작한 기록(7~9시간)이 있어 허용 창을 놓치므로 권하지 않는다.

## 2. 저장소와 최신 상태

| 저장소 | 용도 | 기본 가지 | SHA |
|---|---|---|---|
| `Investment-System1` (공개) | 코드, 화면, 공개 자료 수집, Worker 원본, Pages | `claude/investment-system-top500-validation-alrugm` | `403b19b1115d9154e984e7c6ed63be6c9c5b16f3` |
| `investment-system1-kis-private` (비공개) | KIS 수집·게시, 비공개 조립 | `main` | `975b255f3749f59292a897b470b542c1eb3447a9` |
| 〃 | 운영 자료: 수집 기록, 화면 색인 | `data` | `cff6c2c1e562fc1c0782f73abd72989d1e9c6e55` |
| 〃 | KIS 호출 장부 | `kis-ledger` | `b9b4679e7d0136f854b256db284ffc7556daf4f9` |
| `investment-system1-raw` (비공개) | SEC 원문·전진검증 원장·QGV 이력(릴리스), Codex 비공개 실행 | `main` | `1bc3373c2d59a76335265e5d4cd10535e553074f` |

`Investment-System`과 `-`는 9월 이후 변경이 없는 비공개 저장소이고 `lol-coach`는 별개 프로젝트다. 세 곳의 내용은 확인하지 않았고, 투자시스템 운영 워크플로에서 쓰지 않는다.

`data` 가지는 `kis-journal/`(수집 원본 행과 영수증), `views/kis-stock-packs*`(일봉 색인), `views/private-assembly*`(비공개 조립 색인)로 이뤄진다. 큰 파일은 같은 저장소 릴리스 `kis-view-*`, `private-assembly-*`에 있다. **`data`와 `kis-ledger`는 손으로 고치지 않는다.**

### 진행 중인 PR
열린 PR은 공개 113개, 비공개 12개, raw 4개다. 대부분 보존용 Draft다. 이어서 볼 것은 다음과 같다.

| PR | head | 상태 | 다음 |
|---|---|---|---|
| 비공개 #69 KIS 공식 V 생산기 | `8d2528a2` | **Codex Main이 인수해 수정 중.** 차단 3건 중 1건 일부가 남음 | 4.2절 |
| #815 역할 이관 문서 | `7f6b66c4` | Codex Main의 WIP | 검토 뒤 대표 확인 |
| #812 로그인 뒤 화면 결함 8건 | `7e29e42f` | **Codex 독립 검토 수정 요청 1건**(공시 조회 실패를 「수집 범위 밖」으로 표시), CI 진행 중 | 수정 → 재검토 0건 → 병합·게시(DC-116) |
| #811 연구 결함 수정 | `410616df` | Main 검토 0건, CI 통과 | 대표 결정 D-1221-1 |
| #813 화면 인계 문서 | 이 문서와 짝 | 자문 세션의 Draft, 문서만 | 화면 쪽 인수는 이 PR의 `docs/FRONTEND_HANDOVER.md`를 따른다 |
| #808 차트 모집단 계약 | `4f60e157` | 문서 Draft. 판독기는 #809로 구현됨 | 병합 여부 정리 |
| #640 결정 기록 | `2c90dc0c` | Draft. **11/28 이후 결정이 여기에만 있음** | 기본 가지로 옮기기(4.8절) |
| #766 화면 차트 | `589734aa` | #805로 대체, 충돌 | 닫을지 대표 확인 |
| #717, #715, #713, #630 | 각 PR | 부품·연구, 검토 0건 기록 있음 | 필요 여부를 다시 판단 |

`#437`은 병합 대상이 아니라 세션 간 연락판이다.

### 로컬에만 있는 것
- 미커밋 변경과 푸시하지 않은 커밋은 없다(확인한 작업 폴더 4곳).
- Claude 예약 작업의 지시문: 부록 A에 옮겼다.
- 재무 차트 495곳 로컬 산출 절차: 부록 B에 적었다. 산출물은 비공개 원문에서 다시 만들 수 있어 지웠다.
- 자문 세션의 `scratchpad`(점검 스크립트와 메모)는 그 세션에만 있고 이 세션에서 볼 수 없다. 화면 쪽 인계는 #813에서 자문 세션이 한다.
- 대화 기록은 GitHub에 없다. 결정은 #640과 #437에 옮겨져 있다.

### 대표 승인 상태
- **완료:** D-1218-1, D-1220-1~6(P2 전환, KIS_CLOSE 별도 계약, 11/11 기준본 임시 사용), DC-101·108·111·116·118의 병합 규칙.
- **상시 승인:** KIS 일일 수집(11/29부터 취소 전까지, 점검 하나라도 실패하면 정지).
- **미승인·답변 전**

| 번호 | 내용 | 기존 Main 권고 |
|---|---|---|
| D-1223-1 | 비공개 #69 병합과 시험 실행 | 차단 3건을 고치고 재검토 0건 뒤 승인 |
| D-1223-2 | 월말 분할 점검에 걸린 13건 처리 | 현행 유지, 기업행위와 주식수 기준일 확인 뒤 결정 |
| D-1223-3 | 재무 차트 자료를 공개 일일 작업에서 생산 | 승인 |
| D-1221-1 | #811을 #505 연구 가지에 병합 | 승인 |
| D-1218-2~9 | 공시 상태 칸, 신호등·뉴스·전체 공시의 비공개 경로 등 | #437 `7839447137` 참고 |
| 기타 | CI 병렬화, 공개 파일 묶음, 조립 예약 실행, P3, P4 | 각각 별도 승인 |

## 3. 운영 환경

### 3.1 KIS 수집과 검증
실행 전에 모두 확인하고, 하나라도 어긋나면 시작하지 않는다.
1. 비공개 `main`이 마지막 승인 SHA와 같다(지금 `975b255f`).
2. 직전 `kis-stock-publish`가 성공했다.
3. `kis-ledger`의 `kis-call-ledger.json`에서 `locked`가 false, `review_required`가 null이고, `daily`에 **오늘 날짜 항목이 없다.**
4. 오늘 `kis-stock-publish` 일일 실행이 **시도된 적이 없다**(성공, 실패, 취소, 재시도 모두 포함).
5. KIS 열쇠를 쓰는 다섯 워크플로 `kis-stock-publish`, `kis-daily-collect`, `kis-recent-pages`, `kis-year-pages`, `kis-auth-check`에 끝나지 않은 실행이 없다. `queued`, `in_progress`, `waiting`, `pending`, `requested`를 모두 보고, 목록은 끝 쪽까지 넘긴다.
6. 실행을 보내는 시각이 04:05~04:30 UTC 사이다.

조회가 하나라도 실패하거나 결과가 불완전하면 **보내지 않는다.** 4번과 5번의 일부는 부록 A의 기존 지시문에는 없고, 전환 절차를 위해 더한 것이다.

```
P=repos/kco994553-star/investment-system1-kis-private
gh api $P/commits/main --jq .sha
gh api "$P/actions/workflows/kis-stock-publish.yml/runs?per_page=2" --jq '.workflow_runs[]|[.id,.conclusion]'
gh api "$P/contents/kis-call-ledger.json?ref=kis-ledger" -H 'Accept: application/vnd.github.raw' | jq '{locked,review_required}'
gh api "$P/contents/kis-call-ledger.json?ref=kis-ledger" -H 'Accept: application/vnd.github.raw' | jq --arg d "$(date -u +%F)" '.daily|tostring|contains($d)'  # false여야 함
gh api "$P/actions/workflows/kis-stock-publish.yml/runs?created=$(date -u +%F)&per_page=100" --jq '.workflow_runs[]|[.id,.status,.conclusion,.run_attempt]'  # 비어 있어야 함
for s in queued in_progress waiting pending requested; do
  gh api "$P/actions/runs?status=$s&per_page=100&page=1" --jq '[.total_count,(.workflow_runs[].path)]'  # 100건을 넘으면 다음 쪽도
done
# 실제 수집을 시작하는 명령. 전환 승인 전에는 실행하지 않는다.
gh api -X POST $P/actions/workflows/kis-stock-publish.yml/dispatches -f ref=main \
  -f 'inputs[job]=publish' -f 'inputs[mode]=daily' -f 'inputs[diagnose_only]=no'
```

- 결과는 로그의 `KIS_` 고정 줄로 확인한다. 정상 예: 봉 517, 거절 0, 호출 525. 하루 상한은 6,049다.
- **실패하면 다시 실행하지 않는다.** 단계와 사유를 보고하고 새 승인을 받는다.
- 517은 운영 504와 ETF 15를 합친 요청 519 중 받은 수다.
- 비공개 `main`을 바꾸면 1번 기준 SHA도 같은 단계에서 옮긴다. KIS 워크플로 5개와 `tools/`가 한 줄이라도 바뀌면 대표 승인이 필요하다(DC-111).
- **시각은 네 가지가 다르다.**
  - 보내도 되는 시각: 04:05~04:30 UTC. 운영 규칙이며 코드가 막아 주지 않는다.
  - 코드가 막는 시각: 작업의 기준 시각이 04:00 UTC 전이면 `daily_outside_window`로 멈춘다.
  - KIS 단계의 마감: 작업 기준 시각에서 90분 뒤.
  - 봉 확정: 고정 공개 코드(`44b12708`)의 `latest_finalized_session`이 확정한 거래일까지만 저장하고, 그 뒤의 봉은 유보한다.
- 보낸 뒤 실제 시작이 04:30 UTC를 넘겼을 때의 중단 절차는 아직 없다. 전환 전에 정한다.
- **서머타임:** 2027-03-15부터 04:05 UTC는 뉴욕에서 이미 다음 날이다. 비공개 `docs/KIS_STOCK_PUBLISH.md`의 「수집할 수 있는 창이 없다」는 설명은 유보 처리가 들어가기 전의 것이다. Codex의 합성 시험에서는 유보가 맞게 동작했다. 실제 공급으로는 확인하지 않았으므로 첫 평일인 3/16 전에 합성 일봉과 거래일 달력으로 한 번 더 확인한다.

### 3.2 비공개 조립과 운영 팩
- 조립은 비공개 `private-assembly.yml`을 `main`에서 직접 실행한다. 최신 공개 입력 릴리스 `public-inputs-YYYYMMDD`를 받아 QGV 기준본, 매크로, 기업별 공시를 만들고 검증한 뒤 `data`의 색인을 바꾼다.
- 마지막 실행 `51307034696`: 판 2026-12-22, 504곳, 미연결 6건, 불일치 0.
- 운영 팩은 게시 실행의 `pack_input`과 `pack_input_sha256`이 있어야 만들어진다. 4.3절 참고.

### 3.3 Cloudflare Worker
- 원본 `implementation/worker/`, 이름 `private-investment-history`, 설정 `wrangler.toml`. Durable Object는 `HistoryRateLimiter`와 `AccountStore`다.
- 화면이 쓰는 Worker 주소와 Google 클라이언트 설정은 `product/web_assets/app-config.js`에 있다.
- 배포는 공개 저장소 `private-history-deploy.yml`을 기본 가지에서 실행하고, 대표가 GitHub 환경 `private-worker`에서 승인한다. 시험 → 배포 → 무로그인 거절 확인 순서로 돈다.
- 마지막 배포는 12/17 실행 `50037979545`(`b091b95b`)다.

### 3.4 GitHub Pages
- 코드 변경은 `cockpit-pages.yml`을 기본 가지에서 직접 실행해 게시한다(약 45분). 이미 게시된 자료 파일은 보존한다. 자료는 `sec-daily-public-inputs.yml`이 매일 게시한다.
- 04:05~05:45 UTC에는 게시하지 않고, 여러 PR은 한 번에 묶는다.
- 마지막 코드 게시는 `50843672281`(`403b19b1`)이다. 새 화면은 `app-scope.html`이고, 옛 화면 `index.html`과 `app.html`도 같은 공개 자료를 쓴다.
- 파일 상한은 200이고 실사이트는 199다. `pages_artifact_guard.py`가 고정 해시와 함께 막는다. 상한을 올리거나 검사를 빼지 않는다.

### 3.5 GitHub Actions와 승인
- 기본 가지 규칙(HG-02)은 삭제와 강제 푸시를 막고, PR과 `repository-guard` 통과를 요구한다. 승인 인원은 0으로 설정돼 있어 **나머지 검토 규칙은 GitHub가 아니라 사람이 지켜야 한다.** 비공개 저장소는 요금제 때문에 규칙을 확인할 수 없었다.
- 정상 CI는 7개 성공, `replay_source`와 `deploy`는 건너뜀이다. `build`가 가장 길다.
- 병합은 검토한 SHA를 지정한다: `gh api -X PUT repos/<저장소>/pulls/<번호>/merge -f sha=<전체 SHA> -f merge_method=merge`.

### 3.6 설정과 비밀값의 위치
이 세션은 비밀값 목록과 환경 설정을 조회할 권한이 없다. 아래는 코드에서 확인한 **이름**이며, 실제 등록 여부와 만료일은 대표가 설정 화면에서 확인해야 한다.

| 위치 | 이름 | 필요한 권한·용도 | 확인 방법 |
|---|---|---|---|
| 비공개 저장소 Actions Secret | `KIS_APP_KEY`, `KIS_APP_SECRET` | KIS 시세 조회. 주문·계좌는 부르지 않음 | 일일 실행 성공 |
| 비공개 저장소 Actions 변수 | `WORKER_READ_TOKEN_EXPIRES_ON` | 만료 표시. 무기한이면 `NEVER` | 저장소 설정 |
| 공개 저장소 Actions Secret | `SEC_USER_AGENT`, `BEA_USERID`, `CENSUS_API_KEY`, `DART_API_KEY` | 공개 자료 수집 | SEC 일일 실행 로그 |
| 〃 | `RAW_REPO_TOKEN`, `RAW_REPO_READ_TOKEN` | raw 저장소 쓰기 / 읽기 | 일일 실행의 raw 릴리스 |
| 〃 | `QGV_OFFICIAL_HMAC_KEY` | 공식 QGV 게시 서명 | QGV 단계 로그 |
| 공개 저장소 환경 `private-worker` | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Workers Scripts Write | 배포 사전 점검 |
| Cloudflare Worker 설정 | `ALLOWED_EMAIL`, `GOOGLE_CLIENT_ID`, `PRIVATE_REPO_READ_TOKEN`, `PRIVATE_REPO_READ_TOKEN_EXPIRES_ON` | 소유자 로그인, 비공개 저장소 읽기 | 로그인 뒤 `/kis/status` |
| raw 저장소 Actions Secret | `SEC_USER_AGENT` | SEC 원문 수집 | 수집 실행 로그 |

비공개 저장소의 워크플로 대부분은 GitHub가 주는 임시 토큰만 쓴다. Codex에 위 비밀값을 넘길 필요는 없다. 실행은 GitHub 안에서 한다.

### 3.7 장애 복구

| 장애 | 되돌리는 방법 |
|---|---|
| 화면·코드 | 문제 병합을 되돌리는 PR → 병합 → `cockpit-pages` 실행. P2 이전 기준은 `c21cfcb4` |
| KIS 일봉 색인 | `data`에서 해당 `kis-stock: index -> …` 커밋을 `git revert`하고 일반 푸시. 직전 세대 릴리스는 정리 작업이 남겨 둔다. 비공개 `docs/KIS_STOCK_PUBLISH.md` Rollback |
| 비공개 조립 | 같은 방식으로 `data`의 색인 커밋을 되돌린다. 옛 공개 입력으로 다시 실행하면 `edition_rewind`로 멈춘다. **실제로 되돌려 본 적은 없다** |
| Worker | 되돌리는 PR을 병합하고 다시 배포(대표 승인). `AccountStore`를 추가하기 전 버전으로는 되돌릴 수 없으므로 문제 경로를 닫는 배포를 쓴다 |
| KIS 장부 잠김, `review_required` | 수집을 멈추고 보고. 장부를 직접 고치지 않는다 |
| 공식 QGV 게시 실패 | 마지막 정상 게시본이 유지된다. 지금이 이 상태다(IEX 원천 거절) |

## 4. 현재 개발 과제

경로가 `product/`, `universe/`, `research/`로 시작하면 공개 저장소 `implementation/src/investment_system/` 아래다.

「로컬」은 실자료를 로컬에서 계산한 것이고 운영 반영이 아니다.

### 4.1 P2 실제 운영 검증
- **구현:** 게시 완료(#799, #806, #807, #810). **검증:** 합성 로그인과 로그인 전 실사이트 점검만 통과했다. **실제 로그인 뒤 검증은 없다.**
- **파일:** `product/web_app_scope/`, `web_app_scope_parts/private-live.js`, `private-hookup.js`.
- **다음:** 대표 점검 11항목(#437 `7988651510`), #812 병합·게시.

### 4.2 KIS 공식 V 전환
- **구현:** 비공개 #69. `KIS_SINCE = None`이라 전환되지 않았다. 화면은 2026-11-11 기준본이다.
- **검증:** 로컬 12/22 자료로 V 346, QGV 345, 순위 344(기준본 357, 356, 355). 화면 검증기 통과.
- **파일:** 비공개 `assembly/kis_qgv_edition.py`, `private_assembly.py`, `validate_kis_edition.mjs`, 공개 `web_assets/qgv-official.js`의 `validateKis`, `docs/PRIVATE_ROUTES_CONTRACT_P1.md` 4절.
- **막는 결함(Codex 검토 `7988773157`, head `24191a36` 기준).** `8d2528a2`에서 고쳤고, 재검토(`7991966538`)에서 3번의 일부인 자산 번호 손상 검사만 남았다:
  1. 마감 근거가 봉의 수신 시각뿐이다. 지정 일일 실행의 성공·저장·검증 시각을 묶어 05:45 UTC 시점으로 고정하고, 월말가에도 같은 마감을 적용해야 한다.
  2. 전환 뒤 그림자 실행을 요청하면 `active`로 처리된다. 그림자를 우선하거나 거절해야 한다.
  3. 기존 색인이 `{}`처럼 손상돼도 새 판으로 게시할 수 있다. 파일 없음과 구분해 멈춰야 한다.
- **다음:** 남은 결함 수정 → 작성자가 아닌 쪽의 재검토 0건 → 대표 승인·병합 → 시험 실행 → 전환일 승인. 판의 날짜는 QGV, 매크로, 공시가 모두 같아야 한다. 13건의 분할 점검은 규칙을 풀지 말고 근거부터 확인한다.

### 4.3 운영 팩 no_input
- **구현:** 팩 생산기와 게시 작업은 있다. 입력 묶음과 명부 고정 파일을 만드는 조립기는 없다.
- **검증:** 원인 확인 완료. 두 입력값이 비어 건너뛴 것이며 수집 장애가 아니다. `views/screen-packs.json`은 만들어진 적이 없다.
- **파일:** 비공개 `kis-stock-publish.yml`의 pack 작업(KIS 고정 파일), 공개 `research/operating_population_pack.py`, `docs/research/screen_phase0/OPERATING_PACK_V2.md`.
- **관련 PR:** 비공개 #63.
- **다음:** 일일 세대마다 입력을 만드는 조립기 설계. 자동 연결은 KIS 고정 워크플로를 바꾸므로 대표 승인 대상이다. KIS 공식 V의 선행 조건은 아니다.

### 4.4 기업별 차트
- **KIS 일봉(`/kis/stock`, `kis-stock-view/1`):** 매일 생산하며 판독기까지 있다. 로그인 뒤 화면은 미확인이다.
- **재무 차트(`/private/charts`, `private-charts/1` 안의 schema 2):** 일봉과 다른 계약이다. Worker와 판독기(#801, #805, #809)는 있고 조립이 없다.
- **검증:** 펀더멘털 추세를 로컬에서 495곳 생성(산출 492, 연간 재무 없음 3). 표본 60건이 판독기를 통과했다. 전체 1.59MB(상한 1.8MB). 경쟁 성장 비교와 실적 기대는 자료가 없다.
- **파일:** `universe/company_financial_charts.py`, `web_app_scope_parts/company-financial-charts.js`, 계약 #808.
- **다음:** D-1223-3 승인 뒤 공개 일일 작업에 생산 단계 추가 → 비공개 조립에 charts 경로 추가.

### 4.5 분류와 관계망
- **분류:** 생산기(#794)와 판독기는 있다. 운영 확정 기록 `OPERATING_CONFIRMATION`이 없고 실자료 산출이 없다. 분류는 QGV 판의 publication_id와 평가일에 묶인다. 다음은 그 날짜 명부로 확정 기록을 만드는 것이다. 파일: `universe/public_classification_producer.py`.
- **관계망:** 계약과 부품만 있다. 자료 수집, 생산기, `loadRelations` 연결이 없다. 다음은 구조화된 13D/G 한 종류로 생산기를 만드는 것이다. 파일: `product/web_app_scope_parts/relationship/contract.py`.
- **발행사 미연결 6건:** 모두 `CIK_UNRESOLVED`다. 이전 CIK는 있으나 SEC에서 현재 종목·거래소를 확인한 뒤에만 연결한다.

### 4.6 잔여 공개 자료 의존성
기능별 표는 #437 `7988741977`에 있다. 요약:
- 새 화면이 아직 공개 파일을 읽는 기능: 뉴스, 신호등, 전체 공시, 기업 성격 두 축, 기업명, SEC 원지표(파일은 404).
- 새 화면이 호출하지만 자료가 없는 기능: 관계 전체, 섹터 민감도, 월간 경고, 분기 사이클, 경제 역사.
- QGV, 매크로, 뉴스, 기업명 파일은 옛 화면도 쓴다.
- 관련: #812 뒤 자문 세션의 계약 질문(#437 `7989084102`). 공개 JSON 7종을 유지할지 옮길지 답해야 한다.

### 4.7 P3·P4 진입 조건
둘 다 **대표 별도 승인 전에는 실행하지 않는다.**
- **P3 공개 자료 제거:** ① 로그인 뒤 실화면 검증 완료 ② 4.6의 기능이 비공개 경로로 옮겨짐 ③ 옛 화면의 처리 결정 ④ 제거할 파일 목록과 되돌릴 SHA 확정.
- **P4 공개 예약 작업 정리:** ① P3 안정화 ② 비공개 조립이 쓰는 `public-inputs-*` 릴리스의 대체 생산처 확정. `sec-daily-public-inputs`를 먼저 끄면 비공개 화면의 자료도 멈춘다.

### 4.8 기술 부채와 미해결 결함

| 항목 | 상태 | 다음 |
|---|---|---|
| KIS 서머타임 전환 | 코드는 처리하도록 돼 있고 합성 시험 통과. 실제 공급은 미확인, 비공개 문서는 옛 설명 | 2027-03-16 전 재확인과 문서 정정 |
| DC-67~120 결정이 기본 가지에 없음 | #640 Draft와 START_HERE 일부에만 있음 | `DIRECTION_CHANGES`로 옮기는 문서 PR |
| 비공개 조립에 예약이 없음 | 매크로·공시가 직접 실행할 때만 갱신 | 예약 승인 요청 |
| IEX 원천 거절(HTTP 403) | 공식 QGV가 11/11에 머묾 | KIS 전환으로 해결 |
| `sec-qgv2-official.json` 404 | QGV 원지표가 모두 NA | 정상 QGV 게시가 있어야 생김 |
| 공개 파일 199/200 | 여유 1개 | 새 화면 부품 8개를 1개로 묶는 안(−7, 미시험) |
| 뉴스 GDELT 429, 일부 IR 404 | 부분 공급 | D-1218-6 |
| 공시 「수령 지연」 표시 | SEC 원문은 7일에 한 바퀴, 판정은 48시간 | D-1218-7 |
| 보존용 Draft 다수 | 113개 열림 | 임의로 닫지 말고 목록으로 대표 확인 |

## 5. 개발 환경 재현

2026-12-23에 빈 폴더에 세 저장소를 새로 내려받아 확인했다. 결과는 5.3절에 있다.

### 5.1 필요한 것
- Linux(CI는 Ubuntu 24.04), Git, GitHub CLI(`gh`), `jq`.
- Python **3.12**: 운영 코드는 표준 라이브러리만 쓴다. 시험에는 `pytest==9.1.1`, `jsonschema==4.26.0`.
- Node **22**: 브라우저 시험에는 `playwright@1.58.2`와 Chromium.
- Wrangler는 로컬에 필요 없다. 배포는 GitHub에서 한다(검증 버전 4.149.0).
- 네트워크: `github.com`, `api.github.com`, GitHub 릴리스 저장소, PyPI, npm, Playwright 다운로드 주소. 로컬 시험에는 비밀값이 필요 없다.

### 5.2 설치와 시험
```
git clone https://github.com/kco994553-star/Investment-System1.git pub
git clone https://github.com/kco994553-star/investment-system1-kis-private.git kis
git clone https://github.com/kco994553-star/investment-system1-raw.git raw
python3.12 -m venv venv && . venv/bin/activate
pip install pytest==9.1.1 jsonschema==4.26.0
npm install --prefix browser playwright@1.58.2
browser/node_modules/.bin/playwright install --with-deps chromium
export NODE_PATH=$PWD/browser/node_modules

# 공개: 파이썬 전체. pytest-xdist는 쓰지 않는다(시험 이름에 시각이 있어 수집이 어긋남)
(cd pub/implementation && PYTHONPATH=src python -m pytest -q -p no:cacheprovider tests)
# 공개: 화면 빌드와 가드
cd pub
python implementation/tools/build_pages_cockpit.py --out /tmp/site
python implementation/tools/pages_artifact_guard.py --artifact-dir /tmp/site
python implementation/tools/spec_direction_guard.py
# 공개: Node와 Worker
bash implementation/tools/run_js_tests.sh implementation/tools/ci_node_tests.txt
node --test implementation/worker/tests/*.test.mjs
# 공개: 브라우저
python -m http.server 8990 --bind 127.0.0.1 --directory /tmp/site &
PAGES_COCKPIT_URL=http://127.0.0.1:8990/ PRIVATE_HISTORY_URL=http://127.0.0.1:8990/ \
PAGES_COCKPIT_EVIDENCE_DIR=/tmp/evidence node implementation/tools/run_js_tests_parallel.js \
  implementation/tools/ci_browser_tests.txt --groups 3 \
  --solo implementation/tools/ci_browser_tests_solo.txt --weights implementation/tools/ci_browser_test_seconds.txt
# 비공개: 전체 목록은 .github/workflows/static-checks.yml
cd ../kis && python3 -I assembly/test_private_assembly.py && python3 -I tools/check_kis_stock_publish.py
# raw
cd ../raw && python -m pytest -q tests
```

### 5.3 새 환경 확인 결과
| 확인한 것 | 결과 |
|---|---|
| 공개 파이썬 전체(3.12.3, 파일 단위로 셋으로 나눠 실행) | 5,352 통과, 1 건너뜀, 약 12분 |
| 화면 빌드와 가드 | 통과, 파일 191개 |
| 공개 Node 목록 | 82개 통과 |
| Worker | 269 통과 |
| 비공개 조립·KIS 정적 점검 | 실행한 것 모두 통과. `acceptance` 작업 등 일부는 실행하지 않음 |
| raw | 74 통과, 1 건너뜀 |
| 브라우저 | 목록 중 **2개만** 실행해 통과. 전체는 CI에서 확인 |

이 확인은 Claude 실행 환경에서 했다. 브라우저 시험에는 미리 설치된 Playwright를 써서 위의 설치 명령은 돌려 보지 않았다. **Codex 환경에서는 아직 확인하지 않았다.** 브라우저 시험을 다른 무거운 작업과 함께 돌리면 시간 초과가 날 수 있다.

## 6. Codex가 바로 할 수 있는 일과 준비가 필요한 일

**바로 가능(저장소 읽기·쓰기만 있으면 됨)**
1. 비공개 #69의 남은 차단 1건 수정(진행 중)
2. 재무 차트 생산 단계 PR 준비(병합은 D-1223-3 뒤)
3. 분류 확정 기록 초안, 관계망 생산기 설계
4. 발행사 미연결 6건 확인
5. #640 결정을 기본 가지 문서로 옮기는 PR
6. 서머타임 전환 전후 확인과 비공개 문서 정정
7. #811, #812 검토 마무리

**환경 설정이 필요**
1. Codex 환경에서 비공개 저장소 두 곳 접근
2. Actions 실행, PR 병합, 릴리스 읽기 권한
3. 매일 04:05 UTC에 점검하고 실행할 수 있는 시작 수단. Codex가 이 시각을 지킬 수 있는지는 **확인하지 않았다**
4. 매시 PR 확인과 저녁 요약의 새 주체

**대표만 할 수 있음**
1. 7절 역할안과 KIS 수집 전환일 승인
2. Codex GitHub 연결 권한 부여
3. 실제 로그인 점검 11항목
4. 비밀값의 등록 여부와 만료일 확인(3.6절)
5. Worker 배포 승인(`private-worker`)
6. 2절의 미승인 결정
7. 화면 PR의 독립 검토를 누가 맡을지 결정(#813의 질문)

## 7. 권한·역할 변경안 (제안, 미승인)

| 역할 | 하는 일 | 하지 않는 일 |
|---|---|---|
| **대표** | 방향, 방법론·가중치, 권한 경계, P3·P4, Worker 배포, KIS 고정 파일 변경 승인 | — |
| **Codex Main** | 자료 생산·조립·통합, 승인 범위의 병합·게시, 일일 운영, 결정 기록 | 자기 PR을 스스로 검토해 병합, 비밀값 열람, 가드 완화 |
| **Codex Frontend** | 화면 코드와 화면 시험(#813) | 자료 계약, 가드, 워크플로, 병합 |
| **Codex 검토(별도 작업)** | Main과 Frontend가 만든 PR의 독립 검토 | 검토한 PR의 코드 수정, 병합 |
| **GPT 자문** | 방향, 명세, 사용성 검토 | 코드 수정, 병합·게시 |
| **기존 Main(Claude)** | 전환 완료 때까지 예약 작업 유지와 질의 응답 | 새 기능 개발 |

- Codex Main은 12/23 11:57 UTC에 인수를 알렸고(#437 `7991638057`), 역할 문서 변경은 #815에서 진행한다. 기존 Main은 START_HERE와 비공개 #69를 더 고치지 않는다.
- **가장 큰 변화는 검토 구조다.** 지금은 Claude가 만들면 Codex가, Codex가 만들면 Claude가 검토한다. 양쪽이 모두 Codex가 되면 같은 작업이 만들고 검토하게 된다. 만든 작업과 다른 작업이 정확한 head SHA를 검토하고 차단 0건일 때만 병합하는 규칙을 유지한다.
- **GitHub 권한 제안(역할별):** Secrets, Environments, Administration은 누구에게도 주지 않는다.

| 역할 | Contents | Pull requests | Actions | Workflows 파일 |
|---|---|---|---|---|
| Codex Main | 쓰기 | 쓰기 | 쓰기(실행) | 쓰기. 변경마다 대표 승인 |
| Codex Frontend | 쓰기(작업 가지) | 쓰기 | 읽기 | 없음 |
| 독립 검토 | 읽기 | 쓰기(댓글) | **읽기만** | 없음 |

- 지금 모든 병합과 실행은 대표 계정 이름으로 남는다. Codex도 같은 계정을 쓰면 주체를 구분할 수 없으므로 PR과 댓글 첫 줄에 역할을 적는다.
- 전환 완료 조건: Codex가 일일 수집, 조립, PR 병합, 게시를 각각 한 번 이상 성공하고 대표가 확인한다. 그때까지 기존 환경, 가지, 예약, 인증 설정을 지우지 않는다.

## 부록 A. Claude 예약 작업의 내용

**KIS 일일 수집 (매일 04:05 UTC, 대표 상시 승인 11/29)**
다섯 점검(비공개 `main` SHA, 직전 실행 성공, 장부 `locked`·`review_required`, 진행 중인 다른 KIS 실행 없음, 시각) → 새 실행 한 번 → 결과를 #437과 대표에게 한 줄로 보고(기준일, 받은 봉, 거절, 호출, 운영 팩 결과). 점검이 실패하거나 실행이 실패하면 재실행하지 않고 새 승인을 요청한다. 실행 요청이 권한 검사에 거절되면 우회하지 않고 대표가 폰에서 누를 순서를 #437에 올린다. `kis-year-pages`는 시작하지 않는다.

**PR 확인 (매시 11분, 04시 제외)**
1. 새 head의 충돌과 CI를 확인하고 필요한 독립 검토를 한다.
2. 병합 조건: 해당 head의 차단 0건, CI 통과, 충돌 없음, 병합 직전 PR head = 검토 SHA. 병합으로 새로 생기는 커밋 SHA는 따로 기록한다. 워크플로, 가드, Worker 경로, 방법론, 가중치 변경은 대표 승인도 필요하다(DC-101).
3. 화면 PR은 허용 파일만 바뀌었는지 본다(DC-116). 부품 PR은 자문 검토 0건이면 병합하고 게시하지 않는다(DC-118).
4. 게시는 회차마다 한 번으로 묶는다. 03:11 회차는 03:55 전에 끝낸다. KIS·SEC 수집은 건드리지 않는다.
5. #437의 요청과 승인 대기 목록을 처리하고, 바뀐 것이 있을 때만 한 줄 보고한다.

**저녁 요약 (19:47 KST)**
병합(검토 SHA → 병합 SHA, 대기 시간), 게시와 되돌릴 버전, KIS 결과, 승인 대기, 대표가 볼 화면, 막힌 것, 내일 할 일. 건수만 쓰고 실행하지 않은 것을 통과로 적지 않는다.

**중지된 예약 2개**는 10~11월의 끝난 작업이다. 다시 켜지 않는다.

## 부록 B. 재무 차트 로컬 산출 절차
1. raw 저장소의 최근 `sec-universe-raw-<날짜>-shard0`~`shard6` 릴리스를 하나씩 받아 자산 해시를 확인한다.
2. 각 묶음의 `manifest.json`에 있는 해시로 기업별 `companyfacts.json`과 `submissions.json`을 확인한다.
3. `company_financial_charts.build_trends(..., operands=True)`를 부른 뒤 `build_document_v2`로 기업 한 곳 문서를 만든다.
4. #808의 `population` 다섯 항목을 붙인다. `member_count`는 원래 모집단의 발행사 수다.
5. `company-financial-charts.js`의 `parse`로 확인한다. 4개 프로세스로 약 1분 걸렸다. 원문과 산출물은 공개 위치에 두지 않는다.
