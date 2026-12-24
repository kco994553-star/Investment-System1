# 현재 인수인계 — 2026-11-01

## 2026-12-24 GitHub 자동 인계

[Main 현황](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-7991638057)과 해당 PR에서 최신 변경을 확인한다. Main 대기열은 서울 매시 10분이며 KIS 수집을 제외한다. 과거 기록의 담당과 게시 상태는 당시 기준이다. #812 첫 게시는 빌드에서 실패했고 #816 시험 변경 후 별도 승인을 받아 [46a1299c 게시](https://github.com/kco994553-star/Investment-System1/actions/runs/51554727631)를 한 번 요청했다. 재발송 금지.

## 2026-12-24 독립 운영 결정 D-20261224-OPS

- Codex Main이 단독 운영·통합을 담당한다. 이전 세션에 의존하지 않는다. 기존 예약 상태가 불명이라 신규 실행은 보류했다. 아래 시점별 기록에 우선한다.
- #811은 #505 연구 가지에만 병합했다. #812 병합본의 화면 게시 1회 승인으로 [실행](https://github.com/kco994553-star/Investment-System1/actions/runs/51541949594)을 요청했다. 결과는 원격에서 확인하며 중복 요청하지 않는다.
- 공식 판 시험은 조건부 승인이다. 운영 전환, 재무 차트 공개 생산, Worker 배포, 공개 자료 제거는 승인되지 않았다.

## 2026-12-24 통합 기록 (07:42 UTC)

- 공개 기본 가지에서 #812의 독립 검토 SHA `9add70ae1b138a489c66142be13153f2821005a2`를 `6643d17b2457d6c80e243d1293bc2b8aee5cef1a`로 병합했다. 직전 기본 가지는 `403b19b1`이다. 화면·CSS·시험 및 화면 해시 두 줄을 변경했다. 가드 규칙 변경은 없다.
- [독립 재검토](https://github.com/kco994553-star/Investment-System1/pull/812#issuecomment-7995191358) 차단 0건, 병합 전 검사 성공 7건(워크플로 6개와 별도 boundary 검사)과 조건부 생략 2건을 확인했다. 병합본 로컬 빌드 191개, 가드 2종, CSS와 JS 해시 일치를 확인했다.
- Pages에는 아직 #812가 게시되지 않았다. 마지막 정상 화면 코드는 `403b19b1`이다. 실제 로그인 점검 11항목은 미확인이다. 화면 게시 전 대표 확인이 필요하다.
- 12/24 [공개 입력 실행](https://github.com/kco994553-star/Investment-System1/actions/runs/51492462591)은 수집 성공 후 브라우저 검증 실패로 게시와 날짜별 릴리스를 생략했다. 이전 자료를 보존한다.
- 인수 관련 열린 PR은 #813, #814, #815이며 결정 대장은 #640에서 관리 중이다. #811 연구 가지 병합과 공식 판 시험, 재무 차트 공개 생산은 각각 대표 결정 대기다. 다음 작업은 운영 연속성 확인과 게시 전후 검증이다.

## 2026-12-23 담당 변경

담당은 [START_HERE 4절](START_HERE.md#main-20261223)과 D-20261223-MAIN을 따른다. 아래 과거 SHA와 PR 현황은 작업 시작 시 원격에서 다시 확인한다. 인수 기록은 [#437](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-7991638057), Main 인계 문서는 [docs/MAIN_HANDOVER.md (#814)](https://github.com/kco994553-star/Investment-System1/pull/814/files), 화면 인계 문서는 #813, 결정 기록은 #640에 있다. 예약 관련 지시는 위 D-20261224-OPS로 대체한다.

## 2026-11-28 현재 상태 (이 블록이 아래 옛 블록보다 우선한다)

**기준 HEAD (2026-11-28 조회)**
- 공개 기본 가지 `claude/investment-system-top500-validation-alrugm`: `af1e45e3`(#628 병합).
- 비공개 `investment-system1-kis-private`: `main` `d644dcbf`(#56 병합), `data` `13bf8f79`(세대 `kis-view-2026-11-27-a9c510124185`), `kis-ledger` `26c070d6`.
- Worker: 11/27 배포 run 45960063224(커밋 `af1e45e3`, Worker 코드 = #629 `4c356032`). 되돌릴 기준은 run 44989709154(`d9d67a73`). Cloudflare 24시간(오너 11/28): 요청 15건(모두 익명 확인), 오류 0, 바깥 요청 0, CPU P50 1.01ms. 11/28 오너 재확인: 로그인 읽기 4회, 바깥 요청 28, 오류 0, CPU P50 1.44ms·P99 9.51ms(무료 한도 10ms에 가까움). 배포 뒤 확인 완료(오너: 웹에서 11/27까지 보임). 로그인 읽기 CPU는 넓힌 세대 첫 게시 전에 단계별로 조사한다.

**11/22 이후 병합된 PR**
- 공개: #593·#596·#597·#599~#629(#598은 Draft로 열림). 주요: #600 묶음 Range 읽기, #601·#608 V4 이력 연결과 V 표시(켜기 값 없이 꺼짐, DC-63), #603·#604·#606·#610·#612·#615·#618 공통 분류와 DC-48·DC-60, #609·#613·#620·#623~#626 매크로·공시 이어받기와 결함 수정, #617·#629 옛 경로 4개 제거(DC-64), #621 6,673종목 예산, #622 보관 기간 문구, #627 마감 규칙(DC-61), #628 종목별 산출일(새 방식은 켜지 않음).
- 비공개 `investment-system1-kis-private`: #19·#21~#24·#26·#27·#29·#33~#35·#37~#49·#51·#52·#55·#56. 주요: #41 11/23 마스터 동결, #47 Git 증가량 경고, #48 A1·B2, #49 최근 시세 실행기와 장부, #51·#56 마스터 평일 다섯 번 수령(켜짐), #52 일일 수집 장부 기록, #55 마감 규칙·호출 0회 종료.

**열린 PR (SHA)**
- 공개: #630 `bd79f9e6`(조회본 coverage 고정 오류 코드), #631 `52d0fd78`(Draft, SEC 발행사 SIC 입력 계약 v2), #632 `9ac196e8`(Draft, 하위 산업 25개·전체 시장 엄격·후보 배정), #633 `3fd28d6e`(Draft, 복수 사업 주 사업 판정).
- 비공개 `investment-system1-kis-private`: #50 `1db125ab`, #53 `bf4eb32a`, #54 `8baab121`, 은행 V #30·#31·#32·#36(**보류**), 기반 연구 #20·#25·#28, #2(모두 Draft).
- 비공개 `investment-system1-raw`(Codex 보고 기준): #1 `532df35e`(운영 504 하위 산업 배정·전체 시장 후보 대사), #2 `23ebd143`(11/04 기관 참고 상위 섹터 3건 재심사), #3 `38ab4ec0`(승인 연차보고서 7건과 비공개 수령 형식). 모두 Draft.

**11/28 실행 결과 (건수만)**
- 일일 수집 run 46105875016: 11/27분 517계열 수락, 신규 517행, 거절 0, 정정 0, 제외 행 0, 호출 525, 자산 67. 장부 예약 1,048 → 실제 525로 닫음.
- 최근 시세 3구간 run 46107383141: 2,222건 모두 응답, 빈 응답 0, 미응답 0, 호출 2,224. 그날 누계 2,749 / 6,049(UTC·한국 날짜 같음). 1~3구간 합계 6,667건 중 6,666건 보관(남은 1건은 11/26 일시 오류, 1년 채우기 때 승인 뒤 다시 받음). 1·2구간 빈 응답 3건(원인 미상)은 Codex가 11/26 마스터 수령 명부(#56 첫 예약 수령)에 남아 있는지 확인 중.
- 11/27 휴장 확인 실행 run 45937842911: 새 확정 거래일 없음, 호출 0회 성공.

**다음 할 일**
1. 1년 채우기: 12/1부터. 실행기 PR(휴장일 시작 조건, 「새 거래일 없음」 정상 종료, 일시 오류 건 승인 뒤 재요청)과 한 세대 게시 과제(승인 명부 고정 읽기, 저장본 반입 뒤 재생성, 업로드 횟수 증가)를 독립 검토 0건 뒤 PR 번호·SHA로 승인 요청.
2. SEC 발행사 SIC 수집: #631 `52d0fd78` 계약 점검, 두 수집 방법 비교, 지정 문서 7건 받기를 넣은 Draft PR.
3. 넓힌 세대 첫 게시: 1년 채우기 뒤. 그 전에 로그인 읽기 CPU 단계별 조사와 통과 기준(P99 7ms 이하 제안) 확인. 고정 공개 커밋 이동 PR(변경 목록 전부, 옛·새 고정의 QGV·조회본 바이트 동일, `kis_v4_history` 호출부 0곳 정적 검사), Git 증가량 연간 합계 확정, 되돌아가는 절차의 격리 실증.
4. 그 뒤 순서대로 승인 요청: #601 실제 적용, E14 수정 PR, 굳은 실패 정리.
5. 11/30: 비공개 저장소 Actions 사용 시간 월 누계 보고.


> **2026-11-22 공통 분류 인수:** 분류 핵심은 #603(사전·시점별 기록, 병합 `f0201b05`)·#606(이름 사전·소비 명세, 병합 `99e84fe6`)으로 옮겼고, DC-48은 #604(병합 `0fd45765`)다. #516·#525에 같은 내용의 댓글을 남겼다. #516·#525는 병합하지 않고 열어 둔다(#526·#537·#538도 닫지 않음). 아직 기본 가지에 없는 것(그룹 결합, 기술·매크로 그룹, QGV 분류 연결, 비공개 전달 경로, 분류 화면 판독기)은 [기능 현황](docs/SPEC/FUNCTION_STATUS.md) 1-4절에 「미인수」로 적었다. 공식 QGV 점수·순위·관문·TARGET은 바뀌지 않았다.

> **2026-11-19 Worker 배포 값:** `CLOUDFLARE_API_TOKEN`·`CLOUDFLARE_ACCOUNT_ID`는 **GitHub 환경 `private-worker`에만 있다**(배포 가지 = 기본 가지, 필수 검토자 = 오너). 저장소 단위 사본은 오너가 지웠다(⑨). 이를 읽는 워크플로는 `private-history-deploy.yml`의 배포 잡 하나다. 새 워크플로나 잡이 저장소 단위 Cloudflare 값을 기대하면 안 된다. 비공개 저장소 Claude 앱 접근은 매일 갱신과 5년 수집 연결이 끝난 뒤에 끈다(오너 11/19).

> **2026-11-15 Codex — 오너의 무기한 읽기 토큰 변경 작업:** [새 계약](implementation/docs/private_area/WORKER_READ_TOKEN_EXPIRY_20261115.md), DC-53(번호 확정). 산출기는 기본 가지 기반 `codex/worker-expiry-status-20261115`, Worker·화면의 NEVER 처리는 Draft #550(`codex/worker-no-expiry-20261115`, #538 위)에 있고, **Main이 비공개 구역에 필요한 부분만 기본 가지 위 통합 PR 하나로 옮긴다**(오너 2026-11-15: #536→#538→#550 묶음은 통째로 병합하지 않음). DC-53 번호는 Main이 확정했다. `NEVER`만 무기한; 누락·오류는 거부. 변수 수정 API 403, Cloudflare MCP 인증 전이므로 실제 변수·Secret·배포는 아직 미반영이다. 승인 환경 연결은 #548(미병합). 사용자에게 토큰 값을 보내 달라고 하지 않는다.


> **2026-11-14 새 세션 기준 문서 (병합 전 — 이 블록을 먼저 읽는다).** 오너 2026-11-14 통합 지시(Main·Codex 공통)가 오늘 앞선 지시를 대체한다. 기준 문서의 위치:
> - 결정 기록 정본 반영: 이 문서 PR(가지 `claude/records-1114-canon`, 기본 가지 `ab6a83c3be2276abdcf855c71c5f273926e2dcc4` 위) — `docs/SPEC/DIRECTION_CHANGES.md` DC-49 개정·DC-50·DC-51, 2절 이름표, 2-1절 Top500 전환 상태; `START_HERE.md` 2절; `implementation/docs/frontend_v2/FRONTEND_V2_PLAN.md` §1·P3.
> - DC-44~DC-48 원문과 화면 작업: Draft 묶음 #522 `f680c7192924ce4726afd7a3f59acf8517de087f` → #526 `7b4a805b081e4ceffc185b935e59ec167c0202b4` → #530 `a8ef3fb77516a06ede37cbcc915eefe47fa43a6d` → #533 `2dc1202c320b810a29197f4751286c50475ccbae` → #536 `307dddd59ddd2ecefbd84cddc58f6ad38a35d5f9` → #538 `9f1fdd584a02419db3eb34485819875c6c9268d3`(가지 `ccr-263267c9-f5ng5h`). 모두 미병합.
> - Top500·555 상세: #538의 `implementation/docs/frontend_v2/TOP500_QGV555_20261114.md`. 내 시트 V 결정 대장: #538의 `implementation/docs/pages_cockpit_owner/GOOGLE_SHEET_QUOTES_DECISION_REGISTER.md` GSQ-028. IEX 장애: #538의 `implementation/docs/qgv_scoring_standard/IEX_HIST_ACCESS_20261114.md`.
> - 새 앱 공개 미리보기: 게시 PR #540은 오너 승인으로 병합(`f06b0b1c`), 2026-11-15 02:36 UTC 정기 배포(`sec-daily-public-inputs` run 43664989866)로 게시됨 — `app.html` 200, 배포 파일 183개(지금 사이트 144 + 미리보기 39, 한도 192), 지금 화면 `index.html`·공개 중앙 V `qgv-official.json` 바이트 그대로, `implementation/docs/frontend_v2/PUBLIC_PREVIEW_20261114.md`.
> - 계산·자료 인계: #437(Codex 인계 PR 댓글). 아래 11/01 본문은 그 뒤 갱신 전이다(전체 갱신은 통합 지시 6순위).

기준 **2026-11-01 07:10 UTC GitHub 조회**, canonical **`9a4e249d`**(#447). **11/02 09:45 UTC: #463 병합으로 canonical `ddcb2925`**(아래 2절 첫 줄). **11/03 08:43 UTC: #456 병합으로 canonical `fb0ffcab`**(2절). 앞 판(`1465260e`, #446) 뒤 병합은 아래 11/01 다섯 건뿐이다(첫 부모 이력으로 확인). 10/31 저녁 오너 승인으로 병합: #448 `ef0e90cb`(Worker 배포 run 41252518944) → #438 `f8e9a4ef` → #440 `edb11b1c` → #442 `70d0e447` → #441 `37b7ddc4` → #445 `1c73cb9b` → #450 `c33ec071` → #446 `1465260e`. 11/01 병합: #436 `c86be9b9` → #449 `111f86c7` → #451 `d8fe9bc8` → #453 `428b417e` → #447 `9a4e249d`(워크플로 ① `private-boundary-push.yml` 포함). 실제 기본 브랜치는 **`claude/investment-system-top500-validation-alrugm`**.

읽기: [START_HERE](START_HERE.md) → [방향 전환 대장](docs/SPEC/DIRECTION_CHANGES.md) → [WORKING_RULES](WORKING_RULES.md) → [기능 현황](docs/SPEC/FUNCTION_STATUS.md) → [결정 원문](implementation/docs/USER_DECISIONS_PENDING.md). 11/01 이행은 오너 결정 네 묶음(DC-40 두 흐름·연구 인계 / 11/01 2차 15항목 / 보완 지시: NAV 정정·점수화 모집단 검토, DC-41 / **역할 확대·계산·자료 구현 인계, DC-42** / **2025년 실질가치 시총 문턱·점수화 기준 C2, DC-43**)이다. 원문은 결정 기록 2026-11-01 블록.

## 0. 역할·지금 관리할 흐름

역할은 **DC-42(11/01 3차, 역할 확대 — DC-40의 "Main 엔진·입력 / Codex 실행·대사" 분담을 대체)**: **Main**은 기능 계층 1~9의 모든 프론트엔드·UI/UX·차트·화면 연결(9 Lab 화면 포함), 인증·권한·Secret·워크플로·운영 인프라·공용 가드, 결정 기록·DC 번호·최종 통합, 승인 범위의 병합·배포. **Codex**는 계산·데이터·연구 구현(수집·변환 로직, PIT·증권 신원·입력 연결, 백테스트·전진검증 계산·결과 산출, 책 조사·규칙표·연구 문서, Notion. 인수한 공통 계산 모듈은 직접 수정). 역할은 오너가 확정했다(두 메시지, 재승인 대기 없음). #454 엔진·입력 어댑터 [#464](https://github.com/kco994553-star/Investment-System1/pull/464)·#459/#460의 수집·변환·진단 코드는 [#437 인계 3](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-6557255668)로 Codex에 넘겼다(11/01 11:19 UTC). 넘긴 파일은 Main이 병행 수정하지 않는다. 파일 담당표·공통 파일 규칙: [START_HERE 4절·4.1절](START_HERE.md). Codex PR이 DC 번호·결정 기록을 직접 바꾸면 Main이 번호를 다시 매겨 반영한다. Codex PR은 Main이 canonical 동기화·CI 녹색·담당 파일만 바뀜을 확인하고 오너 승인 뒤 병합한다. 이 역할 변경은 병합·배포·SEC/Alpaca 실행 승인이 아니다. 이전 분담(DC-40) 원문은 [방향 전환 대장](docs/SPEC/DIRECTION_CHANGES.md)에만 남고 현행 규칙이 아니다. **AUD-01**(레거시 플레이북 `target_v1.grades` GENERAL 4~5% ↔ 승인된 일반 6%)은 인계 3으로 Codex에 넘겼다(설정 수정 Codex, 생성 사본·가드 고정값·화면 영향 Main).

| 흐름 / 기능번호 | Main 이행 | 현재 상태 |
| --- | --- | --- |
| **1 기기 V 폐지 / 2·6** (Main 순서 1) | DC-31: 화면은 중앙 V만. PR-1a(새 앱 공식 V 판독기 + 점수 접근자 게시본 모드) → PR-1b(옛 화면 기기 V 제거, direction guard 규칙) → 11/16 TARGET 경로 PR | PR-1a #435 병합(`44cd0b43`) · PR-1b #439 병합(`5e16d3e6`). 남은 것: S06 대표 증권 후속 PR, 11/16 TARGET 경로 PR |
| **2 IEX 확장 구현 / 공통** (Main 순서 2) | 10/31 결정: PR 3개(① 파서·공개 경계 ② 워크플로 시험·월말가 채우기 ③ 공개 파일 한도), 거래대금 기준 제외, 확장분 정밀값·공개는 승격 뒤 | 기기 V PR 뒤 시작 |
| **3 V가 필요한 화면** (Main 순서 3) | 2.2, 2.4·레이더, 6 | 대기 |
| 가격 표시 | "가격은 클릭할 때만" 폐지 제안(GSQ-026·DC-33, 공개 IEX 마지막 체결가) | #433, 오너 승인 대기 |

### 작업 중

근거 표시: **(조회)** = 07:10 UTC GitHub 직접 조회, **(실행)** = Main이 이 세션에서 직접 실행, **(PR 보고)** = PR 본문·댓글의 보고(재실행 안 함).

| PR·작업 | 담당 | 시작 (UTC) | 상태·다음 |
| --- | --- | --- | --- |
| [인수 조율 #437](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-7991638057) | Codex Main | 12/23 11:56 | 환경 재현 완료, #815 문서 보완분 재검토 대기 |
| [#456](https://github.com/kco994553-star/Investment-System1/pull/456) 중앙 V 기준일: IEX 목록의 비거래일 파일 건너뛰기 | Main | 11/01 03:10 | **병합됨**(11/03 08:43 UTC, 오너 승인 머리 `a922d6eb` 한정, 병합 SHA `fb0ffcab67e44c9d681211a579aeab6a09a86f31`). 병합 직전 머리·파일 3개·변경 내용이 승인 때와 같음을 확인(조회). 병합 뒤 `private-boundary-push` [41605364088](https://github.com/kco994553-star/Investment-System1/actions/runs/41605364088) 성공, 배포 없음(조회). **실게시 검증은 별도:** 병합 뒤 첫 정기 실행에서 실행 ID·선택 IEX 파일 날짜와 기대 거래일·공개 `attempt_state`·실제 `qgv-official.json` 기준일을 함께 확인(4·6절). 11/03 08:47 UTC IEX 목록의 마지막 TOPS 1.6 파일은 `20261031`(토요일 3,178,963 bytes)이고 `20261102`는 아직 없음(조회, 목록만) |
| [#457](https://github.com/kco994553-star/Investment-System1/pull/457) 결정 기록 11/01 2차·보완, DC-41, 연구 설정 10절(이 문서도 여기서 갱신) | Main | 11/01 03:00 | CI 성공(조회). 오너 승인 뒤 병합. 결정 대기 `EXP-CALC-ALIGN`(`EXP-SCORING-POP`은 11/01 4차 C2로 결정, DC-43) **DC-42 역할 확대**(정본 4개·START_HERE 4.1절 공통 파일 규칙)와 새 결정 대기 `EXP-T-OPEN-DEF`(체결가 시가의 뜻)도 이 PR |
| [#455](https://github.com/kco994553-star/Investment-System1/pull/455) 자료층 브라우저 시험 경합 고침(시험만) | Main | 11/01 03:15 | CI 성공(조회). 오너 검토 뒤 병합(11/01 결정 12) |
| [#454](https://github.com/kco994553-star/Investment-System1/pull/454) 연구 엔진 `EXP-STOCK-INDICATOR-DECILES-v1`(Draft) | Codex(11/01 11:19 인계 3. 그 전 Main) | 11/01 01:20 | 머리 `ec1fa06c` push(08:30 UTC 무렵). 전체 시험 Python 4,661·브라우저 101 통과, 합성 묶음 두 번 바이트 동일(실행). F1~F11 상태표·새 기대 해시를 [#437 인계 2](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-6555502936)에 남김. **11/01 DC-42로 후속 구현은 Codex**([#437 인계 3](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-6557255668)). Codex 재검증 [6555833317](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-6555833317)(PR 보고: 280 passed+1 skipped, 21/21·5/5 동일, 기대값 75/0) **11/03 동기화 상태(조회):** 머리 `ec1fa06c` 그대로(원본 보존, Codex 11/02 [6574671761](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-6574671761)). #463 반영 설정 해시 고정은 #454가 아니라 그 위 #464에서 함(`SETTINGS_SHA256` `8598bd48…` → `7124044686e8…`). **#454 자체에 남은 차이:** merge-base가 `9a4e249d`라 `ddcb2925`(#463)·`fb0ffcab`(#456)를 포함하지 않고, 시험의 `SETTINGS_SHA256`은 아직 `8598bd48…`. 그래서 #454만 따로 canonical에 맞추거나 병합하려면 이 고정값을 #464와 같은 값으로 옮겨야 한다(#464를 거쳐 쓰면 차이 없음). #456은 설정 해시 입력(DCF 매개변수·플레이북·SIC 설정)에 닿지 않는다 |
| [#464](https://github.com/kco994553-star/Investment-System1/pull/464) 연구 엔진 입력 어댑터(Draft, base #454) | Codex(11/01 11:19 인계 3. 작성 Main) | 11/01 08:40 | 머리 `9fc8f7e586f39c13706cc6c41cc1f05a953c592f`(Codex 11/02, 처음 Main 판 `36d8e3f9`). `ddcb2925`(#463) 포함, `SETTINGS_SHA256` `7124044686e8…`(조회). #461 파서·정규화를 공용 오프라인 모듈로 옮겨 어댑터가 재사용(중복 파서 해소, PR 보고). CI 7 성공·2 생략(조회). 변경 경로 49 passed(PR 보고). 지금 원천(SEC·IEX·Alpaca)만으로는 모든 발행사 UNKNOWN |
| [#465](https://github.com/kco994553-star/Investment-System1/pull/465) DC-43 2025년 실질가치 시총 문턱(`cpi-2025-v1`, Draft, base #464) | Codex | 11/01 11:55 | 머리 `3b1ad9ebc151ad0eece81a40a1d51938fdb66c14`(앞 판 `466beaa2` 보존). `ddcb2925` 포함, `SETTINGS_SHA256` `7124044686e8…`(조회). CI 7 성공·2 생략(조회). **DC-43 구현 완료로 보고됨**(Codex [6574671761](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-6574671761), PR 보고): CPI 설정 해시 `f3106728…` → `cb25d80a…`, 고정 합성 입력의 점수·선정은 #463 전후 같음, 호환성 시험 65 passed·1 skipped. **CPI 입력은 두 평가일만 검증**: BLS 2025 연평균 321.943(10월은 정부 업무 중단으로 결측, 발표된 11개월 평균), S 2018-02-16 → 2018-01 247.867(2/14 발표), S 2019-02-15 → 2019-01 251.712(2/13 발표). 전 연도 CPI 발표 달력은 아직 아님. Main은 재실행하지 않음 |
| [#460](https://github.com/kco994553-star/Investment-System1/pull/460) SEC 1회용 수집 계획(실행 안 함) | Codex 코드·문서 / Main 워크플로·Secret·실행(DC-42) | 11/01 07:25 | `63d4c2b7`, CI 성공(조회), 전체 시험 Python 4,610 passed(실행). 실행은 오너 승인 뒤(열린 질문 Q1~Q7). 측정 가지 코드 이관 포함 파일별 담당은 PR 본문 표. 실행은 여전히 오너 승인 뒤 |
| [#459](https://github.com/kco994553-star/Investment-System1/pull/459) Alpaca 소표본 1회 측정 도구(Draft, 병합 안 함) | Codex 코드·문서 / Main 워크플로·Secret·실행(DC-42) | 11/01 07:20 | `7ab5cd4d` push, 전체 시험 Python 4,458 passed(실행). **실행 전**. 실행 전 오너 확인: 공개 로그에 범위·개수 줄만 남기는 것, Alpaca Secret 존재 파일별 담당은 PR 본문 표. 실행은 여전히 오너 확인 뒤 |
| [#452](https://github.com/kco994553-star/Investment-System1/pull/452) 책 규칙 인수·종목 비교 경계·동결 French 보유기간 분석(Draft) | Codex | 11/01 01:04 | 연구 경로 새 3파일, CI 성공(조회). Main 요청 4개(담당표 두 흐름 갱신 = #453 반영됨, 인계, LOSS 구분, #443 대체 범위) |
| [#437](https://github.com/kco994553-star/Investment-System1/pull/437) Lab 계약·EXP 연구 대사 창구(Draft, base #432) | Codex | 10/31 | 인계 3 수령, #464·#465·#467 갱신 회신(6574671761, 11/02). **9.Lab:** `lab-backtest-v1`을 재사용하고 필드 요청([6575853507](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-6575853507): `result_kind`, `computation_status`+`not_computed_reason`, `sample`, `diagnostics`)으로 Codex와 합의한다. Codex는 같은 날 회신했다: [6600537423](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-6600537423)(필드 합의, 09:56)·[6602595466](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-6602595466)(보드는 평가일·그룹마다 하나, `lab-backtest-v2` 수령 확인, 11:27). 11/03의 '회신 없음·회신 대기' 기록은 Main이 회신을 놓친 것으로 틀렸다(11/04 정정 [6627839836](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-6627839836)). Codex에 남은 질문 없음. 계약은 합의 뒤에 바꾼다. 비공개 표본의 실제 값은 공개 화면에 연결하지 않음(공개 연결은 `LAB-PUBLISH` 별도 승인) |
| [#468](https://github.com/kco994553-star/Investment-System1/pull/468) 포트폴리오 5.1 공개 층(P2-6, 새 앱) | Main | 11/02 | 머리 `af318501e5a0fdb64758ccf0500596e6255c4604`, base `ddcb2925`. **개발 빌드 검증 완료, 병합·배포 전.** 전체 시험 통과(실행: Python 4,382·node·worker·저장소 가드·빌드·Pages 가드·브라우저). CI 7 성공·2 생략(deploy·replay_source는 PR에서 원래 생략), mergeable clean(조회). 이번 #456 승인은 #468에 적용되지 않음 |
| [#470](https://github.com/kco994553-star/Investment-System1/pull/470) 1.1.8 기술 조건 필터(기능 3.5, Draft) | Main(화면) · Codex(계산) | 11/03 | 계약 기준은 Codex #469 `f1ca390a`의 `technical-leaderboard/1`(설정 `technical-leaderboard/2026-11-03.1`)과 보드 단위 회신 [6602595466](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-6602595466). Codex에 남은 질문은 없다. 남은 일은 Main이 판독기를 #469 공개 합성 fixture에 맞추는 것(11/04 오너 지시). 병합·배포·비공개 값 공개는 별도 |
| [#471](https://github.com/kco994553-star/Investment-System1/pull/471) 9.Lab `lab-backtest-v2`(Draft) | Main(화면·계약) · Codex(결과) | 11/03 | 11/04 canonical `3887c79b`(#457 병합)에 맞춤. 대조 기준 Codex 회신 [6600537423](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-6600537423)과 v2 수령 확인 [6602595466](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-6602595466): 미해결 없음. **오너 병합 승인 대기**(새 SHA 확인 뒤 별도 승인). 실결과·공개 연결·배포는 별도 |
| [#467](https://github.com/kco994553-star/Investment-System1/pull/467) 섹터 비교 기준선·6개월 거래대금 진단 | Codex | 11/02 | `3f2c8d28`(PR 보고). 리더보드용 필드 문서는 Codex 문서. 실제 값은 비공개, 공개 화면 연결 없음 |
| [#417](https://github.com/kco994553-star/Investment-System1/pull/417) QGV 장기 백테스트(Draft) | Codex | 10/26 | 11/01 `c68af2c0`로 의존성 코드 보존(PR 보고 204 passed). mergeable `unstable`(조회). calc 17.1 보존본, Main 엔진 아님 |
| [#458](https://github.com/kco994553-star/Investment-System1/pull/458) AI 탐색 범위 정리 `AGENTS.md`(Draft, 문서만) | GPT 문서 정리 세션(PR 본문 등록) | 11/01 07:18 | mergeable `unstable`(조회). Main 검토용. DC-40상 흐름은 Main·Codex 둘이라 담당 정리는 오너 확인 필요 |
| [#443](https://github.com/kco994553-star/Investment-System1/pull/443) 전진검증 v3 책 규칙표(Draft) | Codex(옛 GPT Work) | 10/31 | #452: 대체된 시행 초안은 되살리지 않고 원문 대기 부분만 Codex가 이어받음 |

## 1. 10/31 오너 결정과 처리

| 결정 | 처리 |
| --- | --- |
| #428 병합(정기 실행 전) | 00:18 병합(`61709bb7`). 10/30분 정기 #31부터 PSKY 공식 V 보류 |
| PSKY 주식수 파일 STALE | 주식수 경로 별칭 PR 없음. 지금 만들면 인수 전 주식수로 시총이 "새로 수집됨"이 되어 만들지 않음(오너에게 즉시 보고). 10/31 03:13 UTC부터 PSKY M3 시가총액 순위만 사유 있는 NA(`STALE_INPUT`). 3분기 10-Q 뒤 별칭 + 주식수 사건 규칙 PR 제안(`PSKY-SHARES-ALIAS`) |
| #429 → #431 병합 | #429 01:10(`b10b841a`), #431 02:24(`32cc3ffd`). #430은 #417 담당 확인 뒤 |
| 비공개 구역·유료 공급처 | 불필요로 기록(#431, GSQ-025 보충은 이 PR). **같은 날 뒤 결정으로 비공개 구역은 "1인 비공개 구역 신설(KIS 한정)"로 바뀜**(#436). 유료 공급처 V·유료 공급처 비교는 계속 하지 않음 |
| 확장 결정 | `IEX-EXP-ADV` 기준 제외, `IEX-EXP-BUILD` PR 3개, `IEX-EXP-FORMAT` 정밀값·승격 뒤 공개(#431) |
| 기기 V 폐지 | DC-31(#431). PR-1a [#435](https://github.com/kco994553-star/Investment-System1/pull/435) **병합**(`44cd0b43`, 새 앱 공식 V 판독기). PR-1b [#439](https://github.com/kco994553-star/Investment-System1/pull/439) **병합**(`5e16d3e6`, 10/31 오너 승인, 옛 화면은 중앙 V만). S06 같은 발행사 두 번째 주식 종류(GOOG) 표시는 후속 PR(오너 원칙 "시총은 발행사 단위, 점수는 대표 증권 하나"). TARGET 경로는 11/16 PR |
| 병렬 진행 체계 | DC-32·WORKING_RULES·START_HERE 담당표(이 PR) |
| #426 | 필요한 원칙만 #431로 옮기고 닫음 |
| 측정용 가지 | 오너가 지움(세션 삭제 권한 없음). 11/01 추가: `claude/fv3-pit-ticker-measure`(워크플로 ② 측정 끝남, [run 41255597310](https://github.com/kco994553-star/Investment-System1/actions/runs/41255597310): `dei:TradingSymbol` 48%, 파일 이름 앞부분 100%, 둘이 같음 92% — 설계 12절) |
| 사용량 | 독립 검토는 계산·워크플로 변경에만 1개, 전체 시험은 push 전 1회, 보고는 하루 1회 |
| 가격 표시 | #433 GSQ-026·DC-33 결정 기록(승인 대기) |
| KIS·1인 비공개 구역 | 인증 검증 1회([41165951277](https://github.com/kco994553-star/Investment-System1/actions/runs/41165951277))·IEX 대비 비교 1회([41169962364](https://github.com/kco994553-star/Investment-System1/actions/runs/41169962364)) 완료. 같은 날 "KIS 보류" 지시는 뒤 지시로 **취소**, **1인 비공개 구역 신설(KIS 한정)** 설계 문서 PR [#436](https://github.com/kco994553-star/Investment-System1/pull/436)(DC-34·GSQ-027 제안, 결정 대기 `PRIV-*` 7개, 구현은 승인 뒤). 결정 기록·방향 전환 줄·"비공개 구역 불필요" 기록 수정은 #436에 있다 |

## 2. 병합 (mergedAt UTC)

| PR | 내용 | UTC | merge SHA |
| --- | --- | --- | --- |
| [#457](https://github.com/kco994553-star/Investment-System1/pull/457) | 결정 기록 11/01~11/04(DC-41·DC-42·DC-43, 11/03 지시, #456 운영 복구 기록). 11/04 오너 승인(머리 `9eaa071a` 한정, 문서 9개). 배포 없음 | 11-04 | `3887c79b` |
| [#456](https://github.com/kco994553-star/Investment-System1/pull/456) | 중앙 V 기준일: IEX 목록의 비거래일(토요일·NYSE 휴장일) 파일 건너뛰기, `PUBLISHER_SOURCES`에 `forward_ledger.py`(`publisher_sha256` 값만 바뀜, 스키마 그대로). 11/03 오너 승인(머리 `a922d6eb` 한정). 병합 직전 머리·파일 3개 같음 확인. 병합 뒤 `private-boundary-push` 성공, 배포 없음. 실게시 복구는 첫 정기 실행에서 따로 확인 | 11-03 08:43 | `fb0ffcab` |
| [#463](https://github.com/kco994553-star/Investment-System1/pull/463) | AUD-01: 레거시 플레이북 `target_v1.grades` 일반 6%(Codex `b8b2378f`) + 화면 사본·Pages 가드 고정값 동기화(Main `4f8ed7de`). 11/02 오너 승인(머리 `4f8ed7de` 한정). 병합 뒤 `private-boundary-push` 성공, 배포 없음 | 11-02 09:45 | `ddcb2925` |
| [#447](https://github.com/kco994553-star/Investment-System1/pull/447) | 비공개 구역 1단계 가드·research-request/1, 워크플로 ① `private-boundary-push.yml` | 11-01 03:11:05 | `9a4e249d` |
| [#453](https://github.com/kco994553-star/Investment-System1/pull/453) | DC-40 두 흐름 + 연구 `EXP-STOCK-INDICATOR-DECILES-v1` 설정·인계 계약 | 11-01 02:21:19 | `428b417e` |
| [#451](https://github.com/kco994553-star/Investment-System1/pull/451) | 10/31 저녁 결정(FV3-TR·PIT-TICKER·FV3-SIZE·443 대조, DC-39) | 11-01 02:09:52 | `d8fe9bc8` |
| [#449](https://github.com/kco994553-star/Investment-System1/pull/449) | 마지막 체결 시각 ① 판독기·검증기(게시 쪽은 다음 PR) | 11-01 01:22:55 | `111f86c7` |
| [#436](https://github.com/kco994553-star/Investment-System1/pull/436) | 1인 비공개 구역(KIS 한정) 설계 | 11-01 00:37:41 | `c86be9b9` |
| [#446](https://github.com/kco994553-star/Investment-System1/pull/446) · [#450](https://github.com/kco994553-star/Investment-System1/pull/450) · [#445](https://github.com/kco994553-star/Investment-System1/pull/445) · [#441](https://github.com/kco994553-star/Investment-System1/pull/441) · [#442](https://github.com/kco994553-star/Investment-System1/pull/442) · [#440](https://github.com/kco994553-star/Investment-System1/pull/440) · [#438](https://github.com/kco994553-star/Investment-System1/pull/438) · [#448](https://github.com/kco994553-star/Investment-System1/pull/448) | 10/31 저녁 오너 승인 병합(머리말 순서) | 10-31 23:25~23:29 | 머리말 |
| [#439](https://github.com/kco994553-star/Investment-System1/pull/439) | 기기 V 폐지 1b | 10-31 09:11:55 | `5e16d3e6` |
| [#435](https://github.com/kco994553-star/Investment-System1/pull/435) | 기기 V 폐지 1a: 새 앱 공식 V 판독기(`qgv.js` OFFICIAL_READER)·`qgv-scores.js` 게시본 모드, 자료층 브라우저 시험의 명시적 대기(DC-31, 새 앱 미배포) | 10-31 07:56:53 | `44cd0b43` |
| [#431](https://github.com/kco994553-star/Investment-System1/pull/431) | IEX 확장 측정·설계·결정, DC-30·DC-31, 10/30·10/31 결정 기록, #426 이관 | 10-31 02:24:04 | `32cc3ffd` |
| [#429](https://github.com/kco994553-star/Investment-System1/pull/429) | GSQ-025·DC-29 결정 기록 | 10-31 01:10:59 | `b10b841a` |
| [#428](https://github.com/kco994553-star/Investment-System1/pull/428) | PSKY 주식수 사건 뒤 공식 V 보류 | 10-31 00:18:42 | `61709bb7` |
| [#427](https://github.com/kco994553-star/Investment-System1/pull/427) | 공개 JSON 오너 이메일 두 곳 `[redacted]` | 10-30 12:32:43 | `b5409cb6` |
| [#422](https://github.com/kco994553-star/Investment-System1/pull/422) | Codex 확장 카탈로그 E0/E1-A | 10-30 12:10:32 | `1377e474` |
| [#424](https://github.com/kco994553-star/Investment-System1/pull/424) | TARGET v1 숫자 검증 재기록(23.1) | 10-30 12:02:34 | `96037d1c` |
| [#425](https://github.com/kco994553-star/Investment-System1/pull/425) | 10/29 인수인계 | 10-30 11:26:57 | `f1c28bac` |
| [#423](https://github.com/kco994553-star/Investment-System1/pull/423) | 확장 모집단 계획·DC-27·DC-28 | 10-30 11:26:33 | `5578e1d9` |

10/29 병합(중앙 V 첫 게시 사슬 #393·#400·#403·#404·#405, 화면 #421·#415·#419·#420, #411)은 git 이력과 [10/29판](https://github.com/kco994553-star/Investment-System1/blob/f1c28bac/CURRENT_HANDOFF.md)에 있다.

## 3. 열린 PR·승인 (07:10 UTC 조회 17개 + 그 뒤 #458·#459)

| PR | 요지 | 상태(조회) | 오너 승인·조건 |
| --- | --- | --- | --- |
| [#457](https://github.com/kco994553-star/Investment-System1/pull/457) · [#456](https://github.com/kco994553-star/Investment-System1/pull/456) · [#455](https://github.com/kco994553-star/Investment-System1/pull/455) · [#454](https://github.com/kco994553-star/Investment-System1/pull/454) | Main 11/01 PR(위 작업 중 표) | #454 Draft, 나머지 CI 성공 | 각각 오너 승인 뒤 |
| [#433](https://github.com/kco994553-star/Investment-System1/pull/433) | GSQ-026·DC-33 가격 표시 결정 기록 | **DIRTY**(base `32cc3ffd`, 그 뒤 대장·결정 기록이 바뀜) | 결정 승인 필요. 승인 나면 Main이 canonical과 합친 뒤 병합 |
| [#458](https://github.com/kco994553-star/Investment-System1/pull/458) | AI 탐색 범위 정리(문서) | Draft·`unstable` | Main 검토 뒤 오너 승인 |
| [#459](https://github.com/kco994553-star/Investment-System1/pull/459) | Alpaca 소표본 도구(Main) | Draft | 병합 안 함. 실행은 오너 확인 뒤 1회 |
| [#452](https://github.com/kco994553-star/Investment-System1/pull/452) · [#437](https://github.com/kco994553-star/Investment-System1/pull/437) · [#432](https://github.com/kco994553-star/Investment-System1/pull/432) · [#443](https://github.com/kco994553-star/Investment-System1/pull/443) · [#418](https://github.com/kco994553-star/Investment-System1/pull/418) · [#417](https://github.com/kco994553-star/Investment-System1/pull/417) · [#416](https://github.com/kco994553-star/Investment-System1/pull/416) | Codex 연구·문서 PR | #417 `unstable`, 나머지 clean·Draft(#416 Open) | 연구 가지. 병합 전 Main 확인(담당 파일·CI·자료 권리) + 오너 승인 |
| [#430](https://github.com/kco994553-star/Investment-System1/pull/430) | #417 연구 명세 재고정(base = #417 가지) | Open | #417 담당 확인 뒤 |
| [#392](https://github.com/kco994553-star/Investment-System1/pull/392) | TARGET v0 결합 해소 | `unknown`(10/24 이후 갱신 없음) | 통합 검증·최종 승인 별도 |
| #305 · #281 · #267 | 옛 시안·스튜디오 | draft·보류 | 참고 |

닫음: #361(10-31 09:16, 병합 안 함 — TA-361), #444(#445가 대체), #434(#438이 대체), #426. 조회 범위: repo ruleset HG-02 — PR 필수, 리뷰 승인 수 0, 필수 check `repository-guard`. GitHub 리뷰 0과 오너 승인(대화·결정 기록)은 별개다.

## 4. 실제 상태·게시 검증

| 대상 / 기능번호 | 상태 |
| --- | --- |
| 중앙 V / 2·6 | **운영 복구(11/04 확인).** #456 병합 뒤 첫 정기 실행 #35 [41759732114](https://github.com/kco994553-star/Investment-System1/actions/runs/41759732114)(코드 `fb0ffcab`, run_day 11/03). 로그 `QGV_OFFICIAL attempt=OK published=NEW basis=2026-11-02 rows=523 ranked=355 supplied=356/357`(조회). 선택한 IEX 파일 날짜 2026-11-02 = 기대 거래일. 04:51 UTC 목록에는 `20261102`·`20261103`이 있음(조회, 목록만). 공개 `qgv-official-status.json` `attempt_state` OK, 정상본 기준일 2026-11-02(검증 02:35 UTC). `qgv-official.json` `price_basis_date` 2026-11-02(게시 02:35 UTC), 배포 03:10 UTC(직접 확인 04:51 UTC). 비공개 이력 `qgv-official-2026-11-02` 올림. 그 전 11/01~11/03 세 번은 `KEPT_LAST_GOOD`(공개 기준일 10/29, 원인 IEX 토요일 파일) |
| 화면의 V | 기기 V 폐지(DC-31, #435·#439 병합): 새 앱과 옛 화면( 리더보드·상세·레이더·V 산출 현황·Universe 페이지·S13 비교·플레이북)은 중앙 V(`qgv-official.json`)만 보인다. 늦으면 마지막 중앙 V + 게시 시각 + STALE. TARGET v1 빌더만 11/16 PR까지 옛 V 출처 유지. 가치(DCF) 패널 제거. S06 GOOG 표시 차이는 후속 PR |
| 새 앱(`web_app/`) | 병합됨, 배포 안 됨(P3 전환 때). `qgv.js` 공식 판독기 채움(#435 병합) |
| `sec-universe-shares.json` PSKY 행 | 10/31 03:13 UTC STALE → PSKY M3 시가총액 순위만 사유 있는 NA. `sec-qgv2.json`·`sec-universe-qg.json` PSKY 행은 LIVE |
| IEX 확장 | 측정·설계·결정 완료(#431). 구현 없음 |
| 비공개 구역 / 2층 | 설계 #436·가드 #447 병합. Worker 수정 #448 병합·배포(run 41252518944, PR 보고). 로그인 /history 실기기 확인은 오너 폰 절차 전(미확인) |
| 마지막 체결 시각 | ① 판독기 #449 병합. ③ 게시 쪽 PR 미착수 |
| 연구 `EXP-STOCK-INDICATOR-DECILES-v1` | **합성 자료만**: 엔진 `78ac5c3e` 합성 묶음은 Main 재현(실행)·Codex 재현(PR 보고). 실자료 파일럿·전체 백테스트·실환경 검증은 **없음**(SEC 수집·T 시가 원천 승인 전). 합성 통과를 실자료 결과로 쓰지 않는다 |

## 5. 다음 우선순위 (11/01, DC-42 기준)

**Main**
1. **#456 병합(11/03 `fb0ffcab`) → 11/04 #35에서 운영 복구 확인**(attempt OK, 상태 파일·게시본 기준일 모두 2026-11-02). #468(포트폴리오 5.1 공개 층)은 개발 빌드 검증 완료, 병합·배포 전.
2. 계층 1~9 승인된 프론트엔드 잔여: P3 전환 조건([정리 11/01](implementation/docs/frontend_v2/P3_SWITCH_CONDITIONS_20261101.md) — 막는 것은 아직 없는 화면 6·2.2~2.4·세부 7개, 배포 빌드·가드 고정값, 옛 모듈 61개·PWA 방침), 포트폴리오 P2-6/#392, 계산 결과 → 화면 입력 계약(Codex에 스키마·상태값·예시 데이터 요청, 인계 3의 8절). 실자료 백테스트·회원 DB 완성은 선행 조건이 아니다.
3. 실행 기반: #459 공개 로그 범위·Secret 오너 확인 뒤 1회 실행, #460 Q1~Q7 답 뒤 실행(둘 다 실행 가지 push는 Main).
4. 결정 대기: `EXP-CALC-ALIGN` ②·`EXP-T-OPEN-DEF`·`ALPACA-RUN-LOC`(#457), #433 가격 표시, #455 시험 고침. (`EXP-SCORING-POP`은 11/01 4차에 C2로 결정, DC-43. 문턱은 2025년 실질 금액 — 엔진 구현은 Codex)
5. 기기 V 폐지 남은 것: 11/16 TARGET 경로 PR. TARGET v1 확정 창 11/09~11/15(V 출처 바꾸지 않음).
6. IEX 확장 구현 PR ①②③, 마지막 체결 시각 ③ 게시 쪽 PR — 위 순서 뒤.

**Codex**(인계 3): 실자료 차단 입력(역사 상장 상태·증권 종류·대표 증권·ADR 비율·다중 종류 주식 수·기업행사·SPY 분배금) 확보 경로 조사와 입력 연결, 첫 실자료 묶음, 엔진·어댑터 후속, 화면용 스키마·예시.

## 6. 정기 실행·수동 실행

| 대상 / 관측분 | run 번호 / ID | UTC 시작→종료 | 결과 |
| --- | --- | --- | --- |
| SEC 10/22분 | [#21 / 39879258841](https://github.com/kco994553-star/Investment-System1/actions/runs/39879258841) | 10-23 00:37→01:20 | 성공 1/7 |
| SEC 10/23분 | [#22 / 40045938631](https://github.com/kco994553-star/Investment-System1/actions/runs/40045938631) | 10-24 00:38→01:17 | 성공 2/7 |
| SEC 10/24분 | [#23 / 40146210895](https://github.com/kco994553-star/Investment-System1/actions/runs/40146210895) | 10-25 00:19→01:06 | 성공 3/7 |
| ALLSHARDS-1026 | [#24 / 40186520528](https://github.com/kco994553-star/Investment-System1/actions/runs/40186520528) | 10-25 10:52→12:03 | 성공(수동, 집계 밖) |
| SEC 10/25분 | [#25 / 40248709458](https://github.com/kco994553-star/Investment-System1/actions/runs/40248709458) | 10-26 00:18→00:56 | 성공 4/7 |
| SEC 10/26분 | [#26 / 40432704648](https://github.com/kco994553-star/Investment-System1/actions/runs/40432704648) | 10-27 01:27→02:13 | 성공 5/7 |
| SEC 10/27분 | [#27 / 40614210081](https://github.com/kco994553-star/Investment-System1/actions/runs/40614210081) | 10-28 01:18→02:02 | 성공 6/7 |
| SEC 10/28분 | [#28 / 40802503489](https://github.com/kco994553-star/Investment-System1/actions/runs/40802503489) | 10-29 01:47→02:28 | 성공 **7/7** |
| **중앙 V 첫 게시 all_shards** | [#29 / 40871484448](https://github.com/kco994553-star/Investment-System1/actions/runs/40871484448) | 10-29 12:13→13:31 | **성공**(수동, `d149c91d`). collect 39분(샤드 28.7·V 단계 6), verify 35분, deploy 1분. `attempt=OK published=NEW basis=2026-10-28 rows=523 ranked=356 supplied=357/357` |
| SEC 10/29분 | [#30 / 40988690629](https://github.com/kco994553-star/Investment-System1/actions/runs/40988690629) | 10-30 01:55→02:54 | 성공(연속 8). collect 22분, verify 37분. `attempt_state OK`, 가격 기준일 2026-10-28, 새 게시본 |
| SEC 10/30분 | [#31 / 41155975780](https://github.com/kco994553-star/Investment-System1/actions/runs/41155975780) | 10-31 01:34→02:31 | 성공(연속 9). collect 20분, verify 36분, deploy 1분. `attempt_state OK`, 가격 기준일 2026-10-29, PSKY V 보류 |
| SEC 10/31분 | [#32 / 41259677591](https://github.com/kco994553-star/Investment-System1/actions/runs/41259677591) | 11-01 01:06→01:53 | 워크플로 성공(조회). 중앙 V 게시 시도 `SUPPLY_FAILED`·`KEPT_LAST_GOOD`, 공개 기준일 10/29 유지(공개 상태 파일 확인). 원인 IEX 토요일 파일 → #456 |
| SEC 11/01분 | [#33 / 41372725714](https://github.com/kco994553-star/Investment-System1/actions/runs/41372725714) | 11-02 01:29→02:12 | 워크플로 성공(조회). 중앙 V `SUPPLY_FAILED`·`KEPT_LAST_GOOD`, 공개 기준일 10/29 유지. 원인 같음(#456 병합 전) |
| SEC 11/02분 | [#34 / 41572366333](https://github.com/kco994553-star/Investment-System1/actions/runs/41572366333) | 11-03 03:28→04:12 | 워크플로·배포 성공(조회, 코드 `ddcb2925` = #456 병합 전). 로그 `QGV_OFFICIAL attempt=SUPPLY_FAILED reason=SUPPLY_BELOW_THRESHOLD published=KEPT_LAST_GOOD basis=-`, 공개 상태 파일 같음(11/03 08:45 확인). 공개 기준일 10/29 유지 |
| SEC 11/03분 | [#35 / 41759732114](https://github.com/kco994553-star/Investment-System1/actions/runs/41759732114) | 11-04 02:17→03:10 | 워크플로·배포 성공(조회, 코드 `fb0ffcab` = #456 병합 뒤 첫 정기 실행). `QGV_OFFICIAL attempt=OK published=NEW basis=2026-11-02 rows=523 ranked=355 supplied=356/357`. 공개 상태 OK·게시본 기준일 2026-11-02(04:51 확인) → **운영 복구** |

## 7. 알려진 위험·관리자 노트

| 위험 | 영향·확인 |
| --- | --- |
| 중앙 V 야간 | 11/04 #35에서 복구(기준일 2026-11-02, 새 게시본). 11/01~11/03 세 번은 `KEPT_LAST_GOOD`(IEX 토요일 파일, #456으로 고침). IEX가 T+1 파일을 늦게 올리면 그날은 이전 거래일 파일이 기준이 된다(실패 아님, 기준일이 하루 늦음) |
| 측정 가지 `claude/fv3-pit-ticker-measure` | 재현 코드는 아직 그 가지에만 있다. SEC 계획 PR(코드 이관 포함)이 올라간 뒤 오너가 지운다 |
| TARGET v1 확정 | 확정 창 11/09~11/15. V 출처는 그 기간 바꾸지 않는다(DC-31). 열린 항목: EME·CMG 새 10-Q 칸 원문 대조 |
| PSKY | ① 공식 V는 #428로 보류(새 10-K 주식수가 나오면 저절로 풀림) ② 주식수 파일 행 STALE(M3 순위만 NA) ③ Q·G는 인수 전 재무(FYE 2024-12-31) 기준 |
| 규칙 변경 PR과 라이브 게시본 | 엔진·가중치·설정 버전을 바꾸는 PR은 라이브 게시본을 무효로 만들 수 있다(점검표 7절). 버전 상수를 바꾸지 않는 PR(#428)은 해당 없음 |
| 기기 V 폐지 | #439 병합으로 라이브 옛 화면은 중앙 V만 보인다(기기 V·V 이력·가치 패널 없음). S06에서 GOOG가 QG 보기에 순서 없이 나와 QG 개수 12 · 게시본 11로 다르다 → 후속 PR |
| 측정용 가지 | `claude/iex-expansion-measure-once`·`claude/kis-verify-once`: 세션 삭제 권한 없음(403). 오너가 지운다. 두 가지의 워크플로는 그 가지에 push할 때만 돈다. KIS 가지에 push하면 KIS 토큰이 발급되어 오너에게 카카오톡 알림이 간다 |
| telecom MIN_PEERS=8 경계 | 하나 빠지면 Q가 GENERAL `UNIVERSE_FALLBACK`. 매일 8 미만이면 즉시 보고 |
| verify 시간 | 35~37/60분 |

관리자 노트: 기능 구현 %·프론트엔드 %는 미산정. 문서·리뷰만으로 제품 진행률을 올리지 않는다.

## 8. 경계

- 모집단·V
  - Universe504 고정(DC-01). 확장 모집단은 별도 연구 모집단이다(DC-27).
  - 공식 V는 IEX HIST 서버 계산·공개(DC-02, 10-29 게시).
- 넣지 않는 것: 원시 가격·EV·배율·수익률·보유·Secret 값·키·토큰 값은 문서·로그·공개 산출물에 넣지 않는다. Secret은 이름(`QGV_OFFICIAL_HMAC_KEY`·`RAW_REPO_READ_TOKEN`)만 적는다.
- 지킬 것: NA를 0으로 채우지 않는다. 가격 요청은 버튼을 누를 때만 한다. Frozen·원장·SUPERSEDED·#412 이력은 보존한다.
- 임의로 바꾸지 않는 것: 계산·가중치·T-FRESH·공개 경계·보호규칙·AUTONOMY_MODE.
