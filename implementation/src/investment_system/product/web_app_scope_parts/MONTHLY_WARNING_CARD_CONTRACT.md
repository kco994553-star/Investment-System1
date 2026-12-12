# 월별 매크로 경고등 카드 B · 생산자와 화면 사이 계약 초안

#437 댓글 7636768053의 카드 B를 합성 자료로 연결하기 위한 제안이다. Main은 당시 공개 가능했던 월말 보관판을 판독하고, 자문 화면은 받은 상태와 근거 월을 표시한다. 실측 가용 기간, 운영 경고 임계값 및 게시 시점은 미확정이다.

## 자료 형식

루트 필드는 `schema="monthly-warning-card/1"`, `as_of_month`(YYYY-MM), `rule_version`, `persistence_months`, `months`, `indicators`이다. months는 as_of_month로 끝나는 연속된 달 12~24개를 오래된 순으로 담는다. 연구 비교에서는 1·2·3개월 후보마다 별개 팩을 만든다. 운영용 임계값은 Main의 확정 규칙판에 묶는다.

각 지표는 id, name, importance, history, current_run_months, run_is_lower_bound를 갖는다. history는 months와 위치와 길이가 같다. 각 칸에는 phase, reason, cutoff, source_hash가 있다. cutoff는 해당 월말의 UTC 기준시각이다. source_hash는 판독한 보관판의 SHA-256이며 미수령이면 null이다. 수신 뒤의 정정은 별도의 보관판 해시와 판으로 재현한다.

#715의 지표 순서는 E09·E13·E14·E16·E17·E21·E22·E25·E26·E36이다. 중요도는 문헌 임시값인 높음(E09·E13), 보통(E14·E17·E21·E26·E36), 낮음(E16·E22·E25)으로 표시한다. 배경은 별도 역할이며 이 열 개 중 해당 지표는 없다. importance는 경고 계산의 가중치로 쓰지 않는다.

## 상태와 기간

phase는 #715의 GOOD, NORMAL, CAUTION, WARNING, null을 보존한다. 네 가지 색상의 범례에서 GOOD과 NORMAL은 모두 정상 색을 쓰고 상세 문구는 양호와 정상으로 구별한다. 지속 개월은 같은 원래 phase가 연속 확인된 기간이다. 미판정 월에는 reason을 표시하고 두 기간 필드는 모두 null이다. 구간 시작 전월이 결측이거나 더 이른 자료가 없으면 run_is_lower_bound는 true이며 화면은 ‘최소 N개월’로 표시한다. 생산자는 보유한 전체 과거 구간에서 기간을 구한 뒤 표시 창을 자른다.

| 합성 월말 이력 (오래된 순) | 마지막 표시 | 연속 확인 |
| --- | --- | --- |
| NORMAL, CAUTION, WARNING, WARNING | 경고 | 2개월 |
| CAUTION, null, GOOD, GOOD | 양호(정상 색) | 최소 2개월 |
| GOOD, NORMAL | 정상 | 1개월 |
| CAUTION, null | 판정 없음 | null |

월말 보관판 누락, 권리 미확인 또는 오래된 관측치는 #703·#715 판독 사유를 그대로 전달한다. 미래 보관판으로 이전 달 공백을 메우지 않는다. 이 형식은 공개 가능한 부호·상태만 담는다. 기기 전용 시장·신용 값, 가격 및 보유 자료는 입력에 포함하지 않는다. 기존 MacroLights의 현재 공개 3종과는 지표 목록과 판정 주기가 다르므로 화면에서 현재 스냅샷을 과거 월에 복사하지 않는다.

근거: [카드 B 요청](https://github.com/kco994553-star/Investment-System1/pull/437#issuecomment-7636768053), [월말 후보 규칙과 당시 자료 계약](https://github.com/kco994553-star/Investment-System1/pull/715).

## 자문 화면 연결

공개 부품 `IS2ScopeParts.monthlyWarningCard.parse(payload)`는 검사한 입력의 독립된 동결 사본 또는 null을 반환한다. 지표 순서와 중요도 문자열은 위 목록 순으로 high, high, normal, low, normal, normal, low, low, normal, normal이다. background는 배경 역할의 예약값이다. 판정 가능 칸은 reason=null과 64자리 소문자 원문 해시를 가진다.

미판정 사유는 #703·#715의 NO_PUBLIC_VINTAGE, CONFLICTING_VINTAGES, DIGEST_MISMATCH, PUBLICATION_TIME_INVALID, STALE_SNAPSHOT, INVALID_SNAPSHOT, RIGHTS_UNVERIFIED, CONTEXT_ONLY, NO_OBSERVATIONS, ACQUISITION_TIME_INVALID, STALE, INSUFFICIENT_HISTORY와 evidence_sources.REASONS의 SOURCE_NOT_COLLECTED, SOURCE_NOT_AVAILABLE, SOURCE_TEMPORARILY_UNAVAILABLE, SOURCE_KEY_NOT_CONFIGURED, SCHEMA_MISMATCH, SERIES_NOT_FOUND, MISSING_SOURCE, CONFLICTING_DUPLICATE, PROVIDER_ERROR, UNSAFE_XML, TERMS_UNVERIFIED를 사용한다. 새 대문자 코드는 그대로 보존하여 「판정 없음 · 코드」로 표시한다.

Main 읽기 경로 제안은 `IS2Scope.live.loadMonthlyWarnings({Part,fetch})`이다. 성공은 `{ok:true,doc}`, 실패는 `{ok:false,reason}`이다. 실패·미게시 시 기존 공개 3종 카드를 표시한다. 성공 시 월말 카드 하나와 기준월을 표시한다. 저장소의 합성 입력은 `implementation/src/investment_system/product/web_app_scope_parts/fixtures/monthly_warning_card_synthetic.json`이며 10개 지표와 연속된 24개월을 담았다.
