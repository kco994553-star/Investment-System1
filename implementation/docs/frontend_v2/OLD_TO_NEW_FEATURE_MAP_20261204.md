# 옛 화면 → 새 화면 기능 대체 표 (2026-12-04)

근거: 오너 12/4 지시(기록 #640 56번). 일곱 기능(리더보드, 기업 검색, QGV, 기술적 분석, 매크로, 포트폴리오, 뉴스·공시)에 없는 기존 기능은 옛 화면에 그대로 둔다. 옮길지 없앨지는 오너가 나중에 정한다. 이 표는 그 결정을 위한 자료이며, 이 표로 바뀌는 동작은 없다.

옛 화면: `index.html`(게시본 원본 `web_assets/index.html`, 콕핏)과 `app.html`(원본 `web_app/index.html`).

| 옛 기능 | 옛 화면 | 새 화면에서 가까운 것 | 새 화면 명세 v4의 근거 | 이 기능을 지키는 기존 시험 (CI 목록에 들어 있음) | 오너 결정 |
|---|---|---|---|---|---|
| 플레이북·TARGET | index.html | 없음. 리더보드·기업 화면은 TARGET 목록 기업을 계속 열 수 있음 | 명세 90행(열리는 기업), 202·255행(내 설정·비공개 순위는 TARGET에 쓰지 않음) | playbook_node, playbook_screen_browser·node, target_v1_builder_browser·node | 나중 |
| 가상매매 | index.html | 없음 | — | virtual_trading_* (runner·rehearsal·signals·compare·v_history), virtual_ledger_sheets_*, private_trades_* | 나중 |
| 전진검증 | index.html | 없음 | — | forward_validation_browser·node | 나중 |
| 프롬프트 라이브러리 | app.html | 없음 | — | web_app_prompts_browser·node, prompt_field_guide_browser, prompt_selected_context_* | 나중 |
| 내용구성 트리 | app.html | 없음 | — | web_app_tree_browser | 나중 |
| 내 시트 V | index.html (구글 시트 설정) | 없음. 새 화면에서 새로 만들지 않음 | 명세 257행(DC-50·DC-54), 332행 질문 7 | google_sheet_* (auth·core·quotes·setup·storage), sheet_example_tabs_node | 나중 (명세 질문 7과 함께) |
| Lab | app.html | 없음. 범위 밖 | 오너 12/4(백테스트·Lab 범위 밖) | web_app_lab_browser·node | 나중 |

## 깨지지 않는지 확인하는 방법

- 위 시험은 `implementation/tools/ci_browser_tests.txt`·`ci_node_tests.txt`에 들어 있어, 새 화면 PR마다 `cockpit-pages` 검사에서 함께 돈다. 새 화면 PR은 이 검사가 통과해야 병합한다(오너 12/4 47번의 「자동 검사 전부 통과」).
- 새 화면 작업은 `index.html`·`app.html`과 그 스크립트를 바꾸지 않는 것을 기본으로 한다. 바꿔야 하면 그 PR은 오너 승인 묶음으로 올린다(48번: 옛 화면과 기존 기능을 바꾸는 게시).
- 새 화면이 기존 저장 계층(보유 장부, 내 설정, 내 판단, 백업·복원)을 함께 쓰게 되면, 옛 화면의 저장 시험(google_sheet_storage_browser, 백업·복원 시험)이 같은 PR에서 통과해야 한다.
