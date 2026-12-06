## 결정 105 순환매 이력

비공개 계산의 rotation은 판정 거래일(session_day), 현재 주도(current, 뚜렷하지 않으면 null), 관측된 연속 거래일 수(consecutive_sessions), 변경 목록(changes)을 돌려준다. 목록은 날짜순이며 각 항목에 변경일, 이전·이후 주도, 그 변경부터 관측된 연속 거래일 수를 담는다. 화면에서 마지막 세 건을 먼저 표시할 수 있다. 관측 시작과 자료 공백 양쪽에서는 변경이나 누락 일수를 추정하지 않는다.

생산자는 각 거래일의 마감 시점에 고정한 history.rotations를 제공한다. 각 관측의 session_day와 UTC as_of 날짜가 해당 미국 거래일과 일치해야 하며 최종일에는 이번 계산이 우선한다. 과거 시점은 그날의 달력과 고정본으로 별도 계산한다. sectors의 state와 previous_state는 해당 시점과 21거래일 전의 독립 판정이다.

시장 위치와 같은 네 가지 후보 규칙으로 확정 주도 후보를 비교한다. 최초 후보 미산출은 null, 후보가 뚜렷하지 않음을 확정하면 leader가 null인 객체다. 오너가 공통 규칙을 선택하기 전 확정 여부 confirmed는 null이고 사유는 OWNER_SELECTION_PENDING이다. 실제 가격과 운영 연결 없이 합성 입력으로 검증했다.

관측 시작이나 공백 뒤부터 이어진 일수에는 consecutive_is_lower_bound가 true이므로 “n거래일 이상”으로 표시한다. 현재일 자료가 없으면 일수와 이 표시는 모두 null이다. changes의 end_reason은 NEXT_CHANGE(다음 변경으로 종료), DATA_GAP(공백 뒤 지속 여부 미확인), ONGOING(기준일 현재 진행 중)이다. DATA_GAP의 sessions도 하한이다. 각 후보의 confirmed_day는 그 후보 규칙이 현재 주도를 처음 확정한 관측 거래일이다.
