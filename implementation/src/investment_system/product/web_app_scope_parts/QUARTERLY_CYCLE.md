# 카드 C · 섹터·하위 산업의 실적 국면 기간

`IS2ScopeParts.quarterlyCycle.summarize(rows)`는 공개 SEC 실적에서 생산한 단일 섹터 또는 단일 하위 산업의 분기 국면 이력을 받는다. Main은 #711과 같은 평가 마감, 당시 유효 분류·명부 해시와 규칙판을 고정한 후 범위별로 행을 나눈다. 원천 근거와 대상·유효 발행사 분모는 생산자가 해당 분기 영수증에 보관한다. 기업을 산업에 연결할 때도 같은 분기의 유효 배정이 필요하다.

입력 행은 `{quarter: "2026-Q1", phase: "RECOVERY"}` 꼴이며 시간순이다. 허용 국면은 RECOVERY, EXPANSION, SLOWDOWN, CONTRACTION과 null이다. 마지막 행은 카드 기준 분기에 해당해야 한다. 생산자는 그 분기가 미산출이면 null 행을 보낸다. 행이 하나도 없으면 모든 기간과 국면이 미산출이다.

반환값의 observed_current_length 단위는 분기다. current_is_lower_bound가 참이면 “최소 n분기째”로 표시한다. phases의 count와 median은 시작과 끝의 전환을 모두 관측한 구간만 센다. 첫 구간·진행 구간·결측에 닿은 구간을 제외한다. 생략된 분기도 명시적 null처럼 연속성을 끊는다. typical_cycle은 네 국면 중앙값이 모두 있을 때만 그 합으로 한 바퀴 참고 길이를 표시한다. 국면이 없는 기업에 산업의 실적 국면을 기업 자체 판정으로 붙이지 않는다.

Main 로더 제안은 `IS2Scope.live.loadQuarterlyCycles({Part,fetch})`이다. 성공이면 `{ok:true,doc}`에 `Part.parse`가 돌려준 동결 사본을 담고, 읽기 또는 검증 실패면 `{ok:false,reason}`을 반환한다. 문서 필드는 schema(quarterly-scope-cycle/1-draft), as_of_quarter, rule_version, scopes다. 각 범위는 kind(sector 또는 industry), 공개 분류 id, 표시 name, rows를 갖는다. kind와 id 쌍은 고유해야 한다. 빈 rows는 해당 범위 이력 없음이다. 비어 있지 않으면 마지막 행이 기준 분기여야 한다. 범위 안의 이전 생략 분기는 달력상 빈 칸으로 표시한다.
