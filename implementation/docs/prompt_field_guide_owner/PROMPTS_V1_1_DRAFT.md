# 프롬프트 내용 검토본 v1.1

내용판 후보 PLV1_CONTENT_V1.1. 고정·묶음 생성 전 자문 검토용. v1.0의 stable ID를 유지한다.

기업·코드·기준일 또는 범위·기업 수만 자동으로 채운다. 나머지 자료는 공개 시점과 출처를 확인한 입력만 쓴다. 기술·매크로 입력의 기존 결측 처리를 따른다.

## plv1.idea.005 — 실적 개선이 시작되는 Research Candidate 찾기

```text
목적: 실적 개선이 시작되는 Research Candidate 찾기

정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
탐색 범위는 {{universe}}, 최대 후보 수는 {{candidate_count}}다. 기준일에 확인 가능한 사업 근거를 갖춘 조사 후보와 선정 이유를 제시해.

조사 초점: 최근 실적의 절대 수준보다 매출·수주·Backlog·Guidance·Estimate Revision의 방향 전환과 일회성 요인을 분리해 초기 개선 신호를 찾는다.

출력:
1. 후보와 초기 변곡점
2. 선행·후행 Evidence
3. 개선 지속 조건
4. 반대 Evidence/Value Trap
5. 다음 펀더멘털 조사 항목

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.idea.006 — Margin 개선 Research Candidate 찾기

```text
목적: Margin 개선 Research Candidate 찾기

정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
탐색 범위는 {{universe}}, 최대 후보 수는 {{candidate_count}}다. 기준일에 확인 가능한 사업 근거를 갖춘 조사 후보와 선정 이유를 제시해.

조사 초점: 가격·Mix·원가·가동률·공급망·회계 분류를 분해하고 구조적 Margin 개선과 일시적 정상화를 구분한다.

출력:
1. 후보와 Margin 종류
2. 개선 원인 분해
3. 지속 가능 기간
4. 정상화/역전 위험
5. 추가 확인 자료

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.idea.007 — FCF 개선 Research Candidate 찾기

```text
목적: FCF 개선 Research Candidate 찾기

정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
탐색 범위는 {{universe}}, 최대 후보 수는 {{candidate_count}}다. 기준일에 확인 가능한 사업 근거를 갖춘 조사 후보와 선정 이유를 제시해.

조사 초점: 영업현금흐름, 운전자본, CAPEX, 세금, SBC와 일회성 현금흐름을 분리해 현금전환의 질이 좋아지는 후보를 찾는다.

출력:
1. 후보와 FCF 변곡점
2. 현금전환 원인
3. 회계이익과 차이
4. 지속성/역전 조건
5. 추가 확인 자료

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.idea.008 — 시장점유율 상승 Research Candidate 찾기

```text
목적: 시장점유율 상승 Research Candidate 찾기

정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
탐색 범위는 {{universe}}, 최대 후보 수는 {{candidate_count}}다. 기준일에 확인 가능한 사업 근거를 갖춘 조사 후보와 선정 이유를 제시해.

조사 초점: 가격 인상에 따른 명목 성장과 실제 Unit/Customer Share 상승을 구분하고 경쟁사·채널·지역별 교차 Evidence로 점유율 개선을 검증한다.

출력:
1. 후보와 세부시장
2. 점유율 방향/격차
3. Share Gain 원인
4. 경쟁사 반증
5. 추가 사업 조사

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.idea.009 — 유망 산업의 핵심 Research Candidate 찾기

```text
목적: 유망 산업의 핵심 Research Candidate 찾기

정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
탐색 범위는 {{universe}}, 최대 후보 수는 {{candidate_count}}다. 기준일에 확인 가능한 사업 근거를 갖춘 조사 후보와 선정 이유를 제시해.

조사 초점: {{industry}}의 성장률 자체보다 Profit Pool, Bottleneck, Switching Cost, 표준 지배력과 공급 제약을 확인해 핵심 후보를 찾는다.

출력:
1. 산업 구조
2. 후보의 Value Capture 위치
3. 핵심 Evidence
4. 산업 과열/반대 Evidence
5. 후속 조사 순서와 이유

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.idea.010 — Value Chain 전 구간에서 후보 찾기

```text
목적: Value Chain 전 구간에서 후보 찾기

정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
탐색 범위는 {{universe}}, 최대 후보 수는 {{candidate_count}}다. 기준일에 확인 가능한 사업 근거를 갖춘 조사 후보와 선정 이유를 제시해.

조사 초점: {{industry_or_theme}}의 Upstream→Downstream 단계를 그리고 직접 수혜·병목·Enabler·Aftermarket 후보를 빠짐없이 비교한다.

출력:
1. Value Chain 단계
2. 단계별 후보
3. 가치/협상력 흐름
4. 중복·누락 구간
5. 추가 분석 후보

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.idea.011 — 테마의 2·3차 수혜 Research Candidate 찾기

```text
목적: 테마의 2·3차 수혜 Research Candidate 찾기

정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
탐색 범위는 {{universe}}, 최대 후보 수는 {{candidate_count}}다. 기준일에 확인 가능한 사업 근거를 갖춘 조사 후보와 선정 이유를 제시해.

조사 초점: {{theme}}에서 유명한 1차 수혜주를 반복하지 말고 필수 부품·인프라·서비스·대체 공급자까지 인과경로가 검증되는 후보를 찾는다.

출력:
1. 테마 인과경로
2. 2·3차 후보
3. 필수성/수익화 Evidence
4. 테마 과장 위험
5. 후보 제외 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.idea.012 — 특정 기업의 경쟁 생태계에서 후보 찾기

```text
목적: 특정 기업의 경쟁 생태계에서 후보 찾기

정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
탐색 범위는 {{universe}}, 최대 후보 수는 {{candidate_count}}다. 기준일에 확인 가능한 사업 근거를 갖춘 조사 후보와 선정 이유를 제시해.

조사 초점: {{seed_company}}({{seed_ticker}})의 직접 경쟁사·간접 대체재·지역 강자 중 시장이 과소평가할 수 있는 후보를 비교한다.

출력:
1. 경쟁 지도
2. 후보별 차별점
3. 고객 전환 Evidence
4. Seed 기업 대비 위험
5. 후속 펀더멘털 질문

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.idea.013 — 공급업체·고객사 관계에서 후보 찾기

```text
목적: 공급업체·고객사 관계에서 후보 찾기

정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
탐색 범위는 {{universe}}, 최대 후보 수는 {{candidate_count}}다. 기준일에 확인 가능한 사업 근거를 갖춘 조사 후보와 선정 이유를 제시해.

조사 초점: {{seed_company}}({{seed_ticker}})의 실제 공급·고객 관계를 확인하고 매출 민감도, 대체 가능성, 협상력 변화가 있는 후보를 찾는다.

출력:
1. 확인된 관계
2. 후보와 관계 유형
3. 경제적 중요도
4. 의존성/집중 위험
5. 추가 Relationship Evidence

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.idea.014 — Technical 변화 기반 Research Candidate 찾기

```text
목적: Technical 변화 기반 Research Candidate 찾기

정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
탐색 범위는 {{universe}}, 최대 후보 수는 {{candidate_count}}다. 기준일에 확인 가능한 사업 근거를 갖춘 조사 후보와 선정 이유를 제시해.

조사 초점: {{technical_screen_summary}}를 재계산하지 않고 Trend·Relative Strength·Base/Breakout 준비 상태가 동시에 개선되는 후보와 False Signal 조건을 찾는다.

출력:
1. 후보와 Technical 변화
2. 동시 확인 Evidence
3. Breakout/Pullback 상태
4. Invalidation
5. 기업 실적과 거시 환경 추가 확인

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.idea.018 — Macro 변화의 직접·2차 수혜 Candidate 찾기

```text
목적: Macro 변화의 직접·2차 수혜 Candidate 찾기

정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
탐색 범위는 {{universe}}, 최대 후보 수는 {{candidate_count}}다. 기준일에 확인 가능한 사업 근거를 갖춘 조사 후보와 선정 이유를 제시해.

조사 초점: {{macro_driver}}와 {{macro_snapshot_summary}}에서 기업 실적으로 이어지는 Transmission, Lag, Duration을 추적해 직접·2차 수혜를 구분한다.

출력:
1. Macro Driver
2. Transmission Path
3. 직접/2차 후보
4. Lag·Duration
5. 반대 Scenario/제외 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.idea.019 — 시장은 싫어하지만 사업이 개선되는 후보 찾기

```text
목적: 시장은 싫어하지만 사업이 개선되는 후보 찾기

정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
탐색 범위는 {{universe}}, 최대 후보 수는 {{candidate_count}}다. 기준일에 확인 가능한 사업 근거를 갖춘 조사 후보와 선정 이유를 제시해.

조사 초점: 기준일까지의 공개 자료에서 약한 시장평가와 개선되는 운영 Evidence가 동시에 존재하는지 확인하고 Turnaround와 Value Trap을 구분한다.

출력:
1. 후보와 부정적 시장판단
2. 사업 개선 Evidence
3. Catalyst/시간축
4. Value Trap Evidence
5. 후보 유지 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.idea.020 — 기존 조사와 시장 예상에서 빠진 후보 찾기

```text
목적: 기존 조사와 시장 예상에서 빠진 후보 찾기

정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
탐색 범위는 {{universe}}, 최대 후보 수는 {{candidate_count}}다. 기준일에 확인 가능한 사업 근거를 갖춘 조사 후보와 선정 이유를 제시해.

조사 초점: {{system_coverage_summary}}의 Coverage Gap, 작은 세부시장, 비정형 Evidence와 Consensus 부재를 이용하되 단순 저유동성·데이터 부족을 강점으로 오인하지 않는다.

출력:
1. 미포착 후보
2. 어떤 조사 범위에서 빠졌는지
3. 새 Evidence
4. 데이터 공백/유동성 위험
5. Research Candidate 등록 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.002 — 사업모델과 경제적 엔진 이해하기

```text
목적: 사업모델과 경제적 엔진 이해하기

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 고객, 지불 주체, 가격결정, 비용구조, 반복성, 단위경제와 Value Chain 위치를 설명하되 출처와 관측 기간을 명시한다.

출력:
1. 수익 창출 구조
2. 고객/지불 주체
3. Unit Economics
4. 확장 제약
5. 검증할 원자료

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.003 — 경쟁사·대체재 Evidence 비교

```text
목적: 경쟁사·대체재 Evidence 비교

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})와 직접 경쟁사·간접 대체재를 동일 세부시장 기준으로 비교하고 시장점유율·기술·가격·채널의 출처 차이를 확인한다.

출력:
1. 동일 기준 Peer Set
2. 직접 비교표
3. 우위/열위 Evidence
4. 비교 불가능 항목
5. 새로 확인된 사실과 공개일

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.004 — 최근 실적의 질과 변화 분석

```text
목적: 최근 실적의 질과 변화 분석

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 {{earnings_period}} 실적을 기대치·전년·전분기와 비교하고 가격/물량/Mix, 일회성, 현금흐름, Guidance 변화를 분해한다.

출력:
1. 핵심 Surprise
2. 성장·Margin Bridge
3. 현금흐름 품질
4. Guidance 변화
5. 지속/반전 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.006 — 핵심 기업위험과 전염경로 파악

```text
목적: 핵심 기업위험과 전염경로 파악

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 운영·재무·고객·공급·규제·기술 위험을 발생가능성만이 아니라 전달경로와 조기경보로 정리한다.

출력:
1. 위험 Event
2. 전달경로
3. 노출/민감도
4. 조기경보
5. 완화 Evidence와 잔여위험

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.007 — 매출 성장 Driver 분해

```text
목적: 매출 성장 Driver 분해

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 매출 변화를 가격·물량·Mix·환율·인수·신규고객·Churn으로 분해하고 Reported와 Organic Growth를 구분한다.

출력:
1. Growth Bridge
2. 반복/일회성 Driver
3. 세그먼트 기여
4. 반대 Evidence
5. 다음 분기 확인치

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.008 — Margin 변화와 정상화 위험 분석

```text
목적: Margin 변화와 정상화 위험 분석

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 Gross/Operating/FCF Margin 변화를 가격·Mix·원가·가동률·SBC·일회성으로 분해하고 정상화/역전 Scenario를 함께 검증한다.

출력:
1. Margin Bridge
2. 구조적/순환적 요인
3. 정상화 범위
4. 역전 Trigger
5. 검증 Evidence

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.009 — FCF 변화와 현금전환 품질 분석

```text
목적: FCF 변화와 현금전환 품질 분석

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 FCF를 영업현금흐름·운전자본·CAPEX·SBC·세금·인수 관련 현금흐름으로 분해해 질과 지속성을 검증한다.

출력:
1. FCF Bridge
2. 현금전환율
3. 운전자본 효과
4. SBC/희석 연결
5. 지속 가능성

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.010 — 시장점유율 변화 원인 검증

```text
목적: 시장점유율 변화 원인 검증

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 Share 변화가 가격, 제품력, 공급능력, 유통, 경쟁사 문제 중 무엇에서 왔는지 세부시장과 기간을 맞춰 검증한다.

출력:
1. 세부시장 정의
2. 점유율 추세
3. 변화 원인
4. 경쟁사 교차검증
5. 측정 한계

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.011 — 경쟁우위·신규 경쟁·대체기술 심층검증

```text
목적: 경쟁우위·신규 경쟁·대체기술 심층검증

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 Moat를 고객 행동과 경제적 Evidence로 검증하고 과대평가 가능성, 신규 경쟁자, 대체기술과 침식 경로까지 함께 조사한다.

출력:
1. Moat별 Evidence
2. 지속 조건
3. 침식/대체 경로
4. 신규 경쟁 Signal
5. 판단 변경 Trigger

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.012 — 경영진 자본배분 Track Record 검증

```text
목적: 경영진 자본배분 Track Record 검증

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 R&D, CAPEX, M&A, 배당, 자사주, 부채 의사결정을 당시 선택지와 이후 결과로 평가한다.

출력:
1. 자본배분 Timeline
2. 당시 근거
3. 실제 결과
4. 주당가치 영향
5. 반복되는 오류/강점

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.013 — Guidance 신뢰도와 편향 검증

```text
목적: Guidance 신뢰도와 편향 검증

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 과거 Guidance, 중간 수정, 실제 결과와 경영진 표현을 비교해 보수성·낙관성·가시성 변화를 확인한다.

출력:
1. Guidance Track Record
2. 오차 방향/크기
3. 표현 변화
4. 현재 Guidance 취약점
5. 다음 검증 시점

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.014 — 성장 가정과 지속 가능성 Red Team

```text
목적: 성장 가정과 지속 가능성 Red Team

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 TAM, 침투율, 가격, 고객획득, 공급능력 가정을 분리하고 성장률이 지속되지 못할 조건과 Base Rate를 검증한다.

출력:
1. 핵심 성장 가정
2. 근거와 Base Rate
3. 용량/수요 제약
4. 실패 Scenario
5. 가정별 Invalidation

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.015 — Reverse DCF·Valuation Scenario 검증

```text
목적: Reverse DCF·Valuation Scenario 검증

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 {{reverse_dcf_assumptions}}가 요구하는 성장·Margin·재투자·할인율을 현실 Evidence와 비교하고 Valuation을 정당화하지 못하는 Scenario를 찾는다.

출력:
1. 내재 가정
2. 역사/Peer 비교
3. 달성 난이도
4. 실패 Scenario
5. 확인할 선행지표

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.016 — 신규사업 경제성 검증

```text
목적: 신규사업 경제성 검증

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}}) 신규사업의 고객문제, 수익모델, Unit Economics, Cannibalization, 초기투자, Scale 조건을 기존사업과 분리해 평가한다.

출력:
1. 신규사업 범위
2. Unit Economics
3. Scale/투자 조건
4. Cannibalization
5. 중단/성공 기준

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.017 — Bull Case의 가장 약한 전제 찾기

```text
목적: Bull Case의 가장 약한 전제 찾기

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 긍정 Thesis를 구성하는 전제를 나열하고 결과 민감도와 Evidence 강도를 기준으로 가장 취약한 전제를 검증한다.

출력:
1. Bull Case 전제
2. 민감도
3. 반대 Evidence
4. 붕괴 순서
5. Thesis Invalidation

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.022 — 경영진 주장과 반대 Evidence 검증

```text
목적: 경영진 주장과 반대 Evidence 검증

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}}) 경영진의 핵심 주장을 원문으로 특정하고 고객·경쟁사·직원·공급망·규제 자료에서 반대되는 Evidence를 찾는다.

출력:
1. 경영진 주장
2. 지지 Evidence
3. 반대 Evidence
4. 출처 신뢰도
5. 판단 영향

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.023 — 고객·제품·가격 반응 통합 조사

```text
목적: 고객·제품·가격 반응 통합 조사

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 {{customer_evidence_scope}}에서 불만, 실제 제품반응, 가격 인상 수용도, Churn·대체 행동을 표본 편향과 함께 조사한다.

출력:
1. 고객 Segment
2. 반응 유형
3. 가격/제품 Evidence
4. 표본·선택 편향
5. 사업지표 연결

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.026 — 고객·공급업체 의존성 변화 조사

```text
목적: 고객·공급업체 의존성 변화 조사

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 핵심 고객·공급업체 집중도, 계약 변화, Dual Sourcing, 내재화와 협상력 변화를 확인한다.

출력:
1. 의존 관계
2. 집중도 변화
3. 계약/대체 Evidence
4. 실적 민감도
5. 조기경보

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.028 — 핵심 인력·조직 변화 조사

```text
목적: 핵심 인력·조직 변화 조사

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 경영진·기술·영업 핵심 인력 이동, 조직개편, 채용·이탈 패턴이 전략 실행에 주는 신호를 검증한다.

출력:
1. 인력/조직 Event
2. 역할 중요도
3. 반복 패턴
4. 실행 영향
5. 확인 불가 영역

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.029 — 규제·소송의 새로운 변화 조사

```text
목적: 규제·소송의 새로운 변화 조사

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}}) 관련 법안·규칙·집행·소송의 절차단계와 새 Evidence를 구분하고 최종 결과를 단정하지 않는다.

출력:
1. 사건/절차단계
2. 새로운 변화
3. 가능한 경로
4. 재무·사업 노출
5. 다음 확인일

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.fund.030 — 회계·공시·숫자 밖 사업 변화 찾기

```text
목적: 회계·공시·숫자 밖 사업 변화 찾기

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
공시·실적 발표·산업 자료에서 사업 가설을 지지하거나 반박하는 근거를 찾아.

조사 초점: {{company}}({{ticker}})의 Footnote, 회계정책, Accrual, SBC, 희석, Convertible, Off-balance-sheet 항목과 숫자에 아직 반영되지 않은 사업 변화를 함께 조사한다.

출력:
1. 새 비정형 Evidence
2. 회계/자본구조 항목
3. SBC·희석 Bridge
4. 사업 변화와 시차
5. 감사·추가 확인 질문

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.tech.001 — TechnicalSnapshot 해석과 데이터 품질 점검

```text
목적: TechnicalSnapshot 해석과 데이터 품질 점검

분석 대상 Ticker는 `{{ticker}}`, 기간은 `{{period}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{technical_input}}`의 기존 TechnicalSnapshot/계산 결과를 사실로 받아들이고 지표를 다시 계산하거나 새 점수를 만들지 마. STANDALONE이면 `{{technical_input}}`에 {{period}}의 PIT OHLCV, 조정/비조정 기준, 거래소 시간대, Corporate Action과 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{technical_input}}의 Trend·Momentum·Volume/Flow·Relative Strength·Structure·Volatility·Support/Resistance를 함께 해석하고 Corporate Action·결측·시간대·조정가격 오류를 먼저 점검한다.

출력:
1. Input/Data Quality
2. Technical State
3. 상충 Signal
4. Scenario/Confirmation
5. Invalidation/추가 데이터

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.tech.006 — Multi-timeframe 정합성 분석

```text
목적: Multi-timeframe 정합성 분석

분석 대상 Ticker는 `{{ticker}}`, 기간은 `{{period}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{technical_input}}`의 기존 TechnicalSnapshot/계산 결과를 사실로 받아들이고 지표를 다시 계산하거나 새 점수를 만들지 마. STANDALONE이면 `{{technical_input}}`에 {{period}}의 PIT OHLCV, 조정/비조정 기준, 거래소 시간대, Corporate Action과 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{technical_input}}에서 장·중·단기 Trend와 Structure가 일치하는지, 짧은 신호가 긴 Timeframe 구조를 실제로 변경했는지 구분한다.

출력:
1. Timeframe별 State
2. 정합/충돌
3. 지배 Timeframe
4. 전환 조건
5. Invalidation

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.tech.007 — Breakout·Pullback 구조 무결성 검증

```text
목적: Breakout·Pullback 구조 무결성 검증

분석 대상 Ticker는 `{{ticker}}`, 기간은 `{{period}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{technical_input}}`의 기존 TechnicalSnapshot/계산 결과를 사실로 받아들이고 지표를 다시 계산하거나 새 점수를 만들지 마. STANDALONE이면 `{{technical_input}}`에 {{period}}의 PIT OHLCV, 조정/비조정 기준, 거래소 시간대, Corporate Action과 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{technical_input}}에서 Base, Breakout, Retest/Pullback, 거래량, 공급 Overhang을 연결하고 False Breakout 가능성까지 하나의 구조로 검증한다.

출력:
1. 구조 단계
2. Breakout/Pullback 품질
3. Volume 확인
4. False Breakout Evidence
5. Trigger/Invalidation

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.tech.009 — Relative Strength 변화 검증

```text
목적: Relative Strength 변화 검증

분석 대상 Ticker는 `{{ticker}}`, 기간은 `{{period}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{technical_input}}`의 기존 TechnicalSnapshot/계산 결과를 사실로 받아들이고 지표를 다시 계산하거나 새 점수를 만들지 마. STANDALONE이면 `{{technical_input}}`에 {{period}}의 PIT OHLCV, 조정/비조정 기준, 거래소 시간대, Corporate Action과 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{technical_input}}와 {{benchmark_or_peers}}를 동일 기간·통화·Corporate Action 기준으로 맞춰 절대수익률과 상대강도의 개선을 구분한다.

출력:
1. 비교 기준
2. RS 추세
3. Peer/Market 분해
4. Divergence
5. 지속/무효화 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.tech.010 — 거래량·Flow 변화의 의미 검증

```text
목적: 거래량·Flow 변화의 의미 검증

분석 대상 Ticker는 `{{ticker}}`, 기간은 `{{period}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{technical_input}}`의 기존 TechnicalSnapshot/계산 결과를 사실로 받아들이고 지표를 다시 계산하거나 새 점수를 만들지 마. STANDALONE이면 `{{technical_input}}`에 {{period}}의 PIT OHLCV, 조정/비조정 기준, 거래소 시간대, Corporate Action과 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{technical_input}}의 거래량을 가격 위치, Gap, Event, 평균 대비, 누적/분배 맥락에서 해석하고 단순 거래량 급증을 매수신호로 취급하지 않는다.

출력:
1. Volume 이상
2. 가격과 결합 의미
3. Event 연결
4. 반대 해석
5. 확인 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.tech.011 — Volatility Regime 변화 분석

```text
목적: Volatility Regime 변화 분석

분석 대상 Ticker는 `{{ticker}}`, 기간은 `{{period}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{technical_input}}`의 기존 TechnicalSnapshot/계산 결과를 사실로 받아들이고 지표를 다시 계산하거나 새 점수를 만들지 마. STANDALONE이면 `{{technical_input}}`에 {{period}}의 PIT OHLCV, 조정/비조정 기준, 거래소 시간대, Corporate Action과 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{technical_input}}에서 실현변동성, ATR, Gap, Tail, Range 변화가 Trend 강화인지 불안정성 확대인지 구분하고 Regime 전환을 검증한다.

출력:
1. Volatility State
2. Regime 변화 Evidence
3. Trend와 관계
4. Risk Range
5. 전환 Invalidation

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.tech.012 — 추세전환 구조와 False Reversal 검증

```text
목적: 추세전환 구조와 False Reversal 검증

분석 대상 Ticker는 `{{ticker}}`, 기간은 `{{period}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{technical_input}}`의 기존 TechnicalSnapshot/계산 결과를 사실로 받아들이고 지표를 다시 계산하거나 새 점수를 만들지 마. STANDALONE이면 `{{technical_input}}`에 {{period}}의 PIT OHLCV, 조정/비조정 기준, 거래소 시간대, Corporate Action과 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{technical_input}}에서 저점/고점 구조, Momentum, Volume, RS, 변동성 수축·확장을 결합해 실제 추세전환과 일시적 반등을 구분한다.

출력:
1. 기존/후보 추세
2. 전환 Evidence
3. False Reversal Evidence
4. Confirmation
5. Invalidation

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.tech.013 — 상승추세·Momentum Signal Red Team

```text
목적: 상승추세·Momentum Signal Red Team

분석 대상 Ticker는 `{{ticker}}`, 기간은 `{{period}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{technical_input}}`의 기존 TechnicalSnapshot/계산 결과를 사실로 받아들이고 지표를 다시 계산하거나 새 점수를 만들지 마. STANDALONE이면 `{{technical_input}}`에 {{period}}의 PIT OHLCV, 조정/비조정 기준, 거래소 시간대, Corporate Action과 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{technical_input}}의 강세 해석에 반대되는 Momentum Divergence, 약한 Participation, RS 둔화, Volume/Structure 손상을 찾아 억지 반론과 구분한다.

출력:
1. 현재 Bullish 해석
2. 반대 Signal
3. Evidence 강도
4. 추세 유지 조건
5. 판단 변경 Trigger

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.tech.017 — Scenario·Support Invalidation 검증

```text
목적: Scenario·Support Invalidation 검증

분석 대상 Ticker는 `{{ticker}}`, 기간은 `{{period}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{technical_input}}`의 기존 TechnicalSnapshot/계산 결과를 사실로 받아들이고 지표를 다시 계산하거나 새 점수를 만들지 마. STANDALONE이면 `{{technical_input}}`에 {{period}}의 PIT OHLCV, 조정/비조정 기준, 거래소 시간대, Corporate Action과 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{technical_input}}의 Bullish Scenario와 주요 Support가 실패하는 가격·기간·거래량 조건을 사전에 정의하고 단일 장중 이탈과 구조적 실패를 구분한다.

출력:
1. Scenario 전제
2. Support 근거
3. Confirmation
4. Invalidation
5. 실패 후 대안 Scenario

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.tech.019 — 최근 가격 움직임의 실제 Catalyst 찾기

```text
목적: 최근 가격 움직임의 실제 Catalyst 찾기

분석 대상 Ticker는 `{{ticker}}`, 기간은 `{{period}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{technical_input}}`의 기존 TechnicalSnapshot/계산 결과를 사실로 받아들이고 지표를 다시 계산하거나 새 점수를 만들지 마. STANDALONE이면 `{{technical_input}}`에 {{period}}의 PIT OHLCV, 조정/비조정 기준, 거래소 시간대, Corporate Action과 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{technical_input}}과 {{news_event_evidence}}의 시간순서를 맞춰 실적·정책·Peer·Positioning 중 실제 Catalyst와 사후 설명을 구분한다.

출력:
1. 가격 Event
2. 후보 Catalyst
3. 시간 선후관계
4. 설명되지 않은 잔차
5. 추가 확인 Source

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.tech.020 — 기업·산업·Macro 가격 움직임 분해

```text
목적: 기업·산업·Macro 가격 움직임 분해

분석 대상 Ticker는 `{{ticker}}`, 기간은 `{{period}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{technical_input}}`의 기존 TechnicalSnapshot/계산 결과를 사실로 받아들이고 지표를 다시 계산하거나 새 점수를 만들지 마. STANDALONE이면 `{{technical_input}}`에 {{period}}의 PIT OHLCV, 조정/비조정 기준, 거래소 시간대, Corporate Action과 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{technical_input}}과 {{benchmark_or_peers}}를 이용해 기업 고유, 산업 공통, 시장/Macro 요인을 분리하되 회귀계수를 임의 생성하지 않는다.

출력:
1. 가격 움직임 구간
2. 기업/산업/시장 Evidence
3. 설명 비중의 한계
4. 고유 잔차
5. 추가 데이터

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.tech.021 — Peer 가격행동 Divergence 조사

```text
목적: Peer 가격행동 Divergence 조사

분석 대상 Ticker는 `{{ticker}}`, 기간은 `{{period}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{technical_input}}`의 기존 TechnicalSnapshot/계산 결과를 사실로 받아들이고 지표를 다시 계산하거나 새 점수를 만들지 마. STANDALONE이면 `{{technical_input}}`에 {{period}}의 PIT OHLCV, 조정/비조정 기준, 거래소 시간대, Corporate Action과 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{technical_input}}과 {{benchmark_or_peers}}에서 동일 Event·기간의 Peer 반응을 비교해 기업 고유 Divergence와 데이터 차이를 찾는다.

출력:
1. Peer Set
2. 공통 움직임
3. Divergence
4. 가능한 원인
5. 확인/무효화 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.tech.022 — 뉴스와 가격반응 불일치 조사

```text
목적: 뉴스와 가격반응 불일치 조사

분석 대상 Ticker는 `{{ticker}}`, 기간은 `{{period}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{technical_input}}`의 기존 TechnicalSnapshot/계산 결과를 사실로 받아들이고 지표를 다시 계산하거나 새 점수를 만들지 마. STANDALONE이면 `{{technical_input}}`에 {{period}}의 PIT OHLCV, 조정/비조정 기준, 거래소 시간대, Corporate Action과 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{technical_input}}과 {{news_event_evidence}}에서 뉴스의 방향·기대 대비 새로움·공개시점과 가격반응을 비교해 Buy-the-rumor/Sell-the-news 가능성을 검증한다.

출력:
1. News Claim
2. 기대 대비 Surprise
3. 가격/Volume 반응
4. 불일치 설명
5. 후속 확인 Event

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.tech.023 — Options·Positioning 보조신호 조사

```text
목적: Options·Positioning 보조신호 조사

분석 대상 Ticker는 `{{ticker}}`, 기간은 `{{period}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{technical_input}}`의 기존 TechnicalSnapshot/계산 결과를 사실로 받아들이고 지표를 다시 계산하거나 새 점수를 만들지 마. STANDALONE이면 `{{technical_input}}`에 {{period}}의 PIT OHLCV, 조정/비조정 기준, 거래소 시간대, Corporate Action과 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{options_positioning_data}}를 {{technical_input}}과 함께 보되 IV, Skew, Open Interest, Dealer/Flow 추정을 사실과 분리하고 데이터가 없으면 결론내리지 않는다.

출력:
1. 데이터 Provenance
2. Options/Positioning Signal
3. 현물과 일치/충돌
4. 추정 한계
5. 확인할 후속 데이터

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.macro.001 — MacroSnapshot 해석과 누락 Evidence 점검

```text
목적: MacroSnapshot 해석과 누락 Evidence 점검

분석 시장은 `{{market}}`, Horizon은 `{{horizon}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{macro_input}}`의 기존 MacroSnapshot, State/Regime을 재계산하거나 덮어쓰지 말고 Delta Evidence와 Divergence만 조사해. STANDALONE이면 `{{macro_input}}`에 {{market}}·{{horizon}}에 필요한 PIT release/vintage/market-implied data와 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{macro_input}}을 Growth / Inflation / Liquidity / Monetary Policy / Credit / Labor / Fiscal / FX 축으로 해석한다. Rates/Risk 5축 표시는 Summary View일 뿐 새 Schema가 아니다.

출력:
1. 축별 State/Direction
2. 축간 충돌
3. Regime/Confidence
4. 누락·지연 Evidence
5. Scenario/Invalidation

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.macro.007 — Growth 변화 Driver 분석

```text
목적: Growth 변화 Driver 분석

분석 시장은 `{{market}}`, Horizon은 `{{horizon}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{macro_input}}`의 기존 MacroSnapshot, State/Regime을 재계산하거나 덮어쓰지 말고 Delta Evidence와 Divergence만 조사해. STANDALONE이면 `{{macro_input}}`에 {{market}}·{{horizon}}에 필요한 PIT release/vintage/market-implied data와 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{macro_input}}에서 소비·고용·소득·생산·주문·주택·재정의 Level, Direction, Momentum, Surprise를 분리해 Growth 변화 원인을 찾는다.

출력:
1. Growth State
2. Driver별 Evidence
3. 선행/후행 관계
4. 시장 기대 차이
5. 반대 Scenario

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.macro.008 — Inflation 구성요소와 지속성 분석

```text
목적: Inflation 구성요소와 지속성 분석

분석 시장은 `{{market}}`, Horizon은 `{{horizon}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{macro_input}}`의 기존 MacroSnapshot, State/Regime을 재계산하거나 덮어쓰지 말고 Delta Evidence와 Divergence만 조사해. STANDALONE이면 `{{macro_input}}`에 {{market}}·{{horizon}}에 필요한 PIT release/vintage/market-implied data와 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{macro_input}}에서 Goods/Services/Housing/Wage/Commodity/Supply 요소와 Base Effect를 분리해 Inflation의 Breadth와 Persistence를 검증한다.

출력:
1. Inflation 구성
2. Momentum/Breadth
3. 지속/일시 요인
4. 정책 경로 영향
5. 재상승/둔화 Trigger

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.macro.009 — 시장 금리경로와 오류 가능성 검증

```text
목적: 시장 금리경로와 오류 가능성 검증

분석 시장은 `{{market}}`, Horizon은 `{{horizon}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{macro_input}}`의 기존 MacroSnapshot, State/Regime을 재계산하거나 덮어쓰지 말고 Delta Evidence와 Divergence만 조사해. STANDALONE이면 `{{macro_input}}`에 {{market}}·{{horizon}}에 필요한 PIT release/vintage/market-implied data와 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{macro_input}}의 정책금리·국채곡선·Real Yield·Inflation Expectation을 비교해 시장의 {{rate_path_assumption}}과 이를 틀리게 만들 Evidence를 함께 조사한다.

출력:
1. 시장 내재 경로
2. 정책/데이터 Evidence
3. 기대 불일치
4. 오류 Scenario
5. 재평가 Trigger

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.macro.010 — Liquidity 변화 Driver 조사

```text
목적: Liquidity 변화 Driver 조사

분석 시장은 `{{market}}`, Horizon은 `{{horizon}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{macro_input}}`의 기존 MacroSnapshot, State/Regime을 재계산하거나 덮어쓰지 말고 Delta Evidence와 Divergence만 조사해. STANDALONE이면 `{{macro_input}}`에 {{market}}·{{horizon}}에 필요한 PIT release/vintage/market-implied data와 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{macro_input}}에서 중앙은행 Balance Sheet, Treasury Cash, Bank Credit, Funding, Dollar, Cross-border Flow를 구분해 Liquidity 변화와 위험자산 전달경로를 조사한다.

출력:
1. Liquidity 구성요소
2. 순방향/역방향 Driver
3. 전달경로
4. 시차
5. 반대 Evidence

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.macro.011 — Macro→산업 Transmission 분석

```text
목적: Macro→산업 Transmission 분석

분석 시장은 `{{market}}`, Horizon은 `{{horizon}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{macro_input}}`의 기존 MacroSnapshot, State/Regime을 재계산하거나 덮어쓰지 말고 Delta Evidence와 Divergence만 조사해. STANDALONE이면 `{{macro_input}}`에 {{market}}·{{horizon}}에 필요한 PIT release/vintage/market-implied data와 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{macro_input}}의 Shock이 {{industry}}의 수요·가격·원가·자금조달·재고·CAPEX로 전달되는 경로와 Lag/Duration을 분석한다.

출력:
1. Macro Shock
2. 산업 Transmission
3. Exposure/Sensitivity
4. Lag·Duration
5. 수혜/피해 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.macro.012 — Macro→기업 Earnings Transmission 분석

```text
목적: Macro→기업 Earnings Transmission 분석

분석 시장은 `{{market}}`, Horizon은 `{{horizon}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{macro_input}}`의 기존 MacroSnapshot, State/Regime을 재계산하거나 덮어쓰지 말고 Delta Evidence와 Divergence만 조사해. STANDALONE이면 `{{macro_input}}`에 {{market}}·{{horizon}}에 필요한 PIT release/vintage/market-implied data와 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{macro_input}}의 Shock이 {{company}}({{ticker}})의 Revenue, Margin, FCF, Discount Rate에 전달되는 경로를 기업 고유 요인과 구분해 분석한다.

출력:
1. Shock와 기업 노출
2. Earnings Bridge
3. Exposure vs Sensitivity
4. Lag·Duration
5. 반대/완충 Evidence

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.macro.013 — 현재 Regime·Soft Landing·Recession Red Team

```text
목적: 현재 Regime·Soft Landing·Recession Red Team

분석 시장은 `{{market}}`, Horizon은 `{{horizon}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{macro_input}}`의 기존 MacroSnapshot, State/Regime을 재계산하거나 덮어쓰지 말고 Delta Evidence와 Divergence만 조사해. STANDALONE이면 `{{macro_input}}`에 {{market}}·{{horizon}}에 필요한 PIT release/vintage/market-implied data와 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{macro_input}}과 {{scenario_assumptions}}에서 현재 Regime 및 Soft Landing/Recession 가정을 반박할 가장 강한 Evidence를 양방향으로 검증한다.

출력:
1. 기준 Scenario
2. 지지 Evidence
3. 반대 Evidence
4. 확률을 바꿀 Data
5. Invalidation

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.macro.016 — Inflation 재상승 위험 조사

```text
목적: Inflation 재상승 위험 조사

분석 시장은 `{{market}}`, Horizon은 `{{horizon}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{macro_input}}`의 기존 MacroSnapshot, State/Regime을 재계산하거나 덮어쓰지 말고 Delta Evidence와 Divergence만 조사해. STANDALONE이면 `{{macro_input}}`에 {{market}}·{{horizon}}에 필요한 PIT release/vintage/market-implied data와 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{macro_input}}에서 Wage, Shelter, Commodity, Fiscal, Supply, FX의 재가속 경로와 시장 기대에 아직 반영되지 않은 Trigger를 찾는다.

출력:
1. 재상승 경로
2. 선행 Evidence
3. 시장 기대 차이
4. Rates/기업 영향
5. 무효화 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.macro.018 — 공식지표 이전의 현장·Delta Evidence 찾기

```text
목적: 공식지표 이전의 현장·Delta Evidence 찾기

분석 시장은 `{{market}}`, Horizon은 `{{horizon}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{macro_input}}`의 기존 MacroSnapshot, State/Regime을 재계산하거나 덮어쓰지 말고 Delta Evidence와 Divergence만 조사해. STANDALONE이면 `{{macro_input}}`에 {{market}}·{{horizon}}에 필요한 PIT release/vintage/market-implied data와 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{macro_input}} 이후 {{prior_cutoff}}부터 새로 나온 기업 Commentary, 가격·수요, 물류, 채용, Survey 등 고빈도 Evidence를 찾되 대표성 한계를 표시한다.

출력:
1. Delta Evidence
2. 공식지표와 차이
3. 대표성/편향
4. Macro 축 영향
5. 확인할 공식 Release

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.macro.020 — 해외발 미국시장 위험 조사

```text
목적: 해외발 미국시장 위험 조사

분석 시장은 `{{market}}`, Horizon은 `{{horizon}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{macro_input}}`의 기존 MacroSnapshot, State/Regime을 재계산하거나 덮어쓰지 말고 Delta Evidence와 Divergence만 조사해. STANDALONE이면 `{{macro_input}}`에 {{market}}·{{horizon}}에 필요한 PIT release/vintage/market-implied data와 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{macro_input}}에 없는 해외 Growth, FX, Commodity, Geopolitics, Trade, Funding Shock이 미국 산업·시장으로 전염되는 경로를 조사한다.

출력:
1. 해외 Shock
2. 미국 전달경로
3. 노출 산업/기업
4. 시차/완충
5. Tail 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.macro.021 — 정책 변화의 2차 효과 조사

```text
목적: 정책 변화의 2차 효과 조사

분석 시장은 `{{market}}`, Horizon은 `{{horizon}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{macro_input}}`의 기존 MacroSnapshot, State/Regime을 재계산하거나 덮어쓰지 말고 Delta Evidence와 Divergence만 조사해. STANDALONE이면 `{{macro_input}}`에 {{market}}·{{horizon}}에 필요한 PIT release/vintage/market-implied data와 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{macro_input}}과 {{policy_change}}에서 1차 수혜·피해를 넘어 행동 변화, 대체, 재정비용, 공급반응, 규제 Arbitrage 같은 2차 효과를 추적한다.

출력:
1. 정책 변화
2. 1차 효과
3. 2차 Feedback
4. 의도치 않은 결과
5. 확인 지표

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.macro.022 — 시장이 무시하는 Tail Risk 찾기

```text
목적: 시장이 무시하는 Tail Risk 찾기

분석 시장은 `{{market}}`, Horizon은 `{{horizon}}`다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
입력 모드 `{{input_mode}}`를 먼저 확인해. SYSTEM_CONTEXT이면 `{{macro_input}}`의 기존 MacroSnapshot, State/Regime을 재계산하거나 덮어쓰지 말고 Delta Evidence와 Divergence만 조사해. STANDALONE이면 `{{macro_input}}`에 {{market}}·{{horizon}}에 필요한 PIT release/vintage/market-implied data와 출처가 있어야 한다. 필요한 데이터가 없으면 `INSUFFICIENT_DATA`로 종료해.

조사 초점: {{macro_input}}의 Base Scenario 밖에서 발생가능성은 낮지만 손실경로가 큰 Credit, Liquidity, Policy, Geopolitical, Correlation Breakdown 위험을 찾는다.

출력:
1. Tail Event
2. 전염경로
3. 취약 Exposure
4. 조기경보
5. 확률 미부여/한계

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.cross.001 — Fundamental↔가격 Divergence 통합 검증

```text
목적: Fundamental↔가격 Divergence 통합 검증

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
기준일까지 공개된 기업·산업 자료에서 서로 충돌하는 주장, 빠진 근거와 새로 확인된 사실을 찾아.

조사 초점: {{company}}({{ticker}})의 기준일까지의 공개 자료에서 Fundamental과 가격 방향이 다른 이유, 가격의 선반영, 좋은 기업의 약한 가격·약한 기업의 강한 가격을 하나의 방향 변수로 검증한다.

출력:
1. Divergence 방향
2. 시간순 Evidence
3. 가능한 Catalyst
4. 선반영/오판 구분
5. 해소·Invalidation 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.cross.004 — Fundamental↔Macro Divergence·Transmission 검증

```text
목적: Fundamental↔Macro Divergence·Transmission 검증

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
기준일까지 공개된 기업·산업 자료에서 서로 충돌하는 주장, 빠진 근거와 새로 확인된 사실을 찾아.

조사 초점: {{company}}({{ticker}})의 기준일까지의 공개 자료에서 좋은 기업-위험 Macro, Macro 수혜-약한 기업, Macro→Earnings 전달 실패를 구분한다.

출력:
1. Fundamental/Macro State
2. Transmission Path
3. Exposure/Sensitivity
4. Lag/누락 연결
5. 판단 변경 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.cross.007 — Technical↔Macro Divergence·선반영 검증

```text
목적: Technical↔Macro Divergence·선반영 검증

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
기준일까지 공개된 기업·산업 자료에서 서로 충돌하는 주장, 빠진 근거와 새로 확인된 사실을 찾아.

조사 초점: {{company}}({{ticker}})의 기준일까지의 공개 자료에서 Macro와 가격 방향 불일치, 시장의 Macro 전환 선반영, 기업 고유 가격요인을 구분한다.

출력:
1. Technical/Macro State
2. Divergence 기간
3. 선반영 Evidence
4. 기업 고유 잔차
5. 해소 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.cross.010 — 세 분석 Consensus의 숨은 위험·과도한 비관 검증

```text
목적: 세 분석 Consensus의 숨은 위험·과도한 비관 검증

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
기준일까지 공개된 기업·산업 자료에서 서로 충돌하는 주장, 빠진 근거와 새로 확인된 사실을 찾아.

조사 초점: {{company}}({{ticker}})의 기준일까지의 공개 자료에서 기업 실적·기술·거시 자료가 모두 같은 방향일 때 Groupthink, 공통 데이터 오류, 누락 변수와 과도한 비관을 양방향 검증한다.

출력:
1. Consensus 방향
2. 공통 전제
3. 숨은 위험/기회
4. 독립 Evidence
5. Consensus 붕괴 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.cross.012 — 가장 약한 Evidence와 Horizon 충돌 찾기

```text
목적: 가장 약한 Evidence와 Horizon 충돌 찾기

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
기준일까지 공개된 기업·산업 자료에서 서로 충돌하는 주장, 빠진 근거와 새로 확인된 사실을 찾아.

조사 초점: {{company}}({{ticker}})의 기준일까지의 공개 자료에서 가장 약한 Evidence와 Fundamental·Technical·Macro의 서로 다른 Horizon이 만든 가짜 충돌을 구분한다.

출력:
1. 레이어별 Horizon
2. Evidence 강도
3. 실제/가짜 충돌
4. 가장 취약한 연결
5. 재검증 우선순위

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.cross.013 — 투자 가설과 출처 반박

```text
목적: 투자 가설과 출처 반박

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
기준일까지 공개된 기업·산업 자료에서 서로 충돌하는 주장, 빠진 근거와 새로 확인된 사실을 찾아.

조사 초점: {{company}}({{ticker}})의 공개된 주장을 원문과 대조하여 결론을 바꿀 Evidence와 Source/Citation 무결성을 감사한다. 1차/2차 출처, 날짜, 원문 일치 여부를 확인한다.

출력:
1. 검증 대상 Claim
2. Source Integrity
3. 반대 Evidence
4. Thesis 취약점
5. 결론 변경 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.cross.014 — 빠진 변수와 다음 Research 질문 찾기

```text
목적: 빠진 변수와 다음 Research 질문 찾기

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
기준일까지 공개된 기업·산업 자료에서 서로 충돌하는 주장, 빠진 근거와 새로 확인된 사실을 찾아.

조사 초점: {{company}}({{ticker}})의 {{snapshot_refs}}의 공개 근거 문서에서 Coverage Gap, 확인되지 않은 가정, 비정형 Evidence를 찾아 가장 가치 높은 다음 질문으로 우선순위화한다.

출력:
1. 누락 변수
2. 왜 중요한지
3. 필요 Evidence
4. 우선순위
5. 다음 Research 질문

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.cross.015 — 이전 cutoff 이후 Delta Evidence 찾기

```text
목적: 이전 cutoff 이후 Delta Evidence 찾기

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
기준일까지 공개된 기업·산업 자료에서 서로 충돌하는 주장, 빠진 근거와 새로 확인된 사실을 찾아.

조사 초점: {{company}}({{ticker}})의 {{prior_cutoff}} 이후 {{as_of}}까지 새로 공개된 정보만 조사하고 기존 정보의 반복을 제외한다.

출력:
1. 새 Event/Claim
2. 이전 분석 대비 Delta
3. 영향받는 사업·기술·거시 가설
4. Evidence 강도
5. Snapshot 재검토 필요 여부

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## plv1.cross.016 — 시장 예상과 사업 근거 차이의 원인 찾기

```text
목적: 시장 예상과 사업 근거 차이의 원인 찾기

분석 대상은 `{{company}}`(`{{ticker}}`)다. 정보 cutoff는 `{{as_of}}`다. `{{as_of}}` 시점에 공개·이용 가능했던 정보만 사용해.
기준일까지 공개된 기업·산업 자료에서 서로 충돌하는 주장, 빠진 근거와 새로 확인된 사실을 찾아.

조사 초점: {{company}}({{ticker}})의 공개 사업 근거와 시장가격·Consensus가 다른 이유를 정보차이, Horizon, Positioning, Liquidity, Risk Premium, 모델 누락으로 분해한다.

출력:
1. 공개 자료가 뒷받침하는 사업 가설
2. 시장 내재 판단
3. 차이의 원인
4. 누가 틀렸는지 확인할 Evidence
5. 수렴/확대 조건

점수나 등급을 전제로 삼거나 새로 매기지 마.
Evidence 규칙:
- 핵심 Claim마다 Source, 공개일/시간, 해당 정보가 이용 가능해진 시점, 원문 근거를 표시해.
- Fact / Interpretation / Estimate / Scenario를 분리하고 Source 간 충돌은 양쪽을 보존해.
- 확인할 수 없는 수치·관계·가격·지표·확률은 만들지 말고 `UNKNOWN` 또는 `INSUFFICIENT_DATA`로 표시해.
- 기존 Investment System의 정형 분석을 외부 AI가 그대로 다시 계산하지 마.
- BUY/SELL/HOLD나 최종 투자결정을 대신하지 말고 다음 Research 조건과 판단 변경 조건만 제시해.
```

## EXT-001 — 한 줄 사업 설명과 회사가 밝힌 장기 목표

```text
대상은 {{company}}({{ticker}})다. {{as_of}}까지 공개된 자료만 사용해.
사업이 누구에게 무엇을 팔아 매출을 내는지 한 문장으로 쓰고 회사가 직접 밝힌 장기 목표를 찾아.
항목마다 다음 순서로 한 행을 반환해.
사업 설명, 목표, 목표 시점, 문서 URL, 원문 SHA-256, 문서 내 위치, 원문 발췌, 판정.
빠진 값은 null로 적어. 문서 해시는 제공된 원문의 검증값만 써. 발췌가 해당 위치의 원문과 글자 그대로 일치하고 근거가 충분할 때만 판정을 ‘게시 가능’으로 적어. 그 밖에는 ‘판단 유보’로 두고 게시하지 마. 점수나 등급을 전제로 삼거나 새로 매기지 마.
```

## EXT-002 — 공시·뉴스 다섯 줄 요약

```text
대상은 {{company}}({{ticker}})다. {{as_of}}까지 공개된 자료만 사용해.
같은 사건의 반복 보도를 묶고 새로 확인된 사실을 공개 시각 순으로 최대 다섯 줄로 써. 정정이 있으면 어느 사실이 바뀌었는지 밝혀.
항목마다 다음 순서로 한 행을 반환해.
사건 ID, 공개 시각, 사실 한 줄, 정정 대상, 문서 URL, 원문 SHA-256, 문서 내 위치, 원문 발췌, 판정.
빠진 값은 null로 적어. 문서 해시는 제공된 원문의 검증값만 써. 발췌가 해당 위치의 원문과 글자 그대로 일치하고 근거가 충분할 때만 판정을 ‘게시 가능’으로 적어. 그 밖에는 ‘판단 유보’로 두고 게시하지 마. 점수나 등급을 전제로 삼거나 새로 매기지 마.
```

## EXT-003 — 사건 분류

```text
대상은 {{company}}({{ticker}})다. {{as_of}}까지 공개된 자료만 사용해.
각 사건을 실적·전망·제품·인수·규제 중 하나로 분류해. 사건 발생일과 발표일을 구분해.
항목마다 다음 순서로 한 행을 반환해.
사건 ID, 사건일, 발표일, 사건 분류, 분류 근거, 문서 URL, 원문 SHA-256, 문서 내 위치, 원문 발췌, 판정.
빠진 값은 null로 적어. 문서 해시는 제공된 원문의 검증값만 써. 발췌가 해당 위치의 원문과 글자 그대로 일치하고 근거가 충분할 때만 판정을 ‘게시 가능’으로 적어. 그 밖에는 ‘판단 유보’로 두고 게시하지 마. 점수나 등급을 전제로 삼거나 새로 매기지 마.
```

## EXT-004 — 경쟁사 목록

```text
대상은 {{company}}({{ticker}})다. {{as_of}}까지 공개된 자료만 사용해.
회사가 공시에서 경쟁사로 명시한 기업을 찾아. 어느 사업에서 경쟁하는지 공시가 밝힌 범위까지 적어.
항목마다 다음 순서로 한 행을 반환해.
경쟁사명, 경쟁 사업, 비교 기간, 문서 URL, 원문 SHA-256, 문서 내 위치, 원문 발췌, 판정.
빠진 값은 null로 적어. 문서 해시는 제공된 원문의 검증값만 써. 발췌가 해당 위치의 원문과 글자 그대로 일치하고 근거가 충분할 때만 판정을 ‘게시 가능’으로 적어. 그 밖에는 ‘판단 유보’로 두고 게시하지 마. 점수나 등급을 전제로 삼거나 새로 매기지 마.
```

## EXT-005 — 회사 전망 수치

```text
대상은 {{company}}({{ticker}})다. {{as_of}}까지 공개된 자료만 사용해.
경영진이 발표한 전망을 실제 실적과 구분해. 범위로 발표했으면 양 끝값을 보존하고 수정 전망이면 이전 발표를 연결해.
항목마다 다음 순서로 한 행을 반환해.
전망 항목, 하한, 상한, 단일값, 단위, 대상 기간, 수정 대상, 문서 URL, 원문 SHA-256, 문서 내 위치, 원문 발췌, 판정.
빠진 값은 null로 적어. 문서 해시는 제공된 원문의 검증값만 써. 발췌가 해당 위치의 원문과 글자 그대로 일치하고 근거가 충분할 때만 판정을 ‘게시 가능’으로 적어. 그 밖에는 ‘판단 유보’로 두고 게시하지 마. 점수나 등급을 전제로 삼거나 새로 매기지 마.
```

## EXT-006 — 매출 지역 비중

```text
대상은 {{company}}({{ticker}})다. {{as_of}}까지 공개된 자료만 사용해.
공시의 지역 구분에 따라 매출 비중을 옮겨. 지역이 묶여 있으면 공시 명칭을 유지하고 개별 지역에 나눠 배정하지 마.
항목마다 다음 순서로 한 행을 반환해.
회계 기간, 지역, 비중, 분모, 미공개 범위, 문서 URL, 원문 SHA-256, 문서 내 위치, 원문 발췌, 판정.
빠진 값은 null로 적어. 문서 해시는 제공된 원문의 검증값만 써. 발췌가 해당 위치의 원문과 글자 그대로 일치하고 근거가 충분할 때만 판정을 ‘게시 가능’으로 적어. 그 밖에는 ‘판단 유보’로 두고 게시하지 마. 점수나 등급을 전제로 삼거나 새로 매기지 마.
```

## NEWS-001 — 공시와 후속 보도 대조

```text
대상은 {{company}}({{ticker}})다. {{as_of}}까지 공개된 자료만 사용해.
같은 사건의 보도를 하나로 묶어. 최초 공시와 후속 기사를 시간순으로 놓고 후속 보도에서 처음 확인된 사실을 표시해.
출력 순서: 사건, 최초 공시, 후속 기사, 새 사실, 남은 의문. 각 주장에 출처 링크·공개 시각·원문 발췌를 붙여. 근거가 없는 항목은 미확인으로 적어. 점수나 등급을 전제로 삼거나 새로 매기지 마.
```

## NEWS-002 — 정정 공시 추적

```text
대상은 {{company}}({{ticker}})다. {{as_of}}까지 공개된 자료만 사용해.
최초 공시와 정정 공시의 해당 문장을 나란히 인용해. 어떤 주장이 어느 시각부터 달라졌는지 설명해.
출력 순서: 사건, 원문, 정정문, 정정 공개 시각, 영향받는 주장. 각 주장에 출처 링크·공개 시각·원문 발췌를 붙여. 근거가 없는 항목은 미확인으로 적어. 점수나 등급을 전제로 삼거나 새로 매기지 마.
```

## NEWS-003 — 뉴스 출처와 시점 확인

```text
대상은 {{company}}({{ticker}})다. {{as_of}}까지 공개된 자료만 사용해.
기사에서 시작해 직접 인용한 1차 자료까지 거슬러 올라가. 서로를 인용한 기사는 같은 근거로 세어.
출력 순서: 주장, 최초 출처, 보도 시각, 인용 관계, 미확인 사항. 각 주장에 출처 링크·공개 시각·원문 발췌를 붙여. 근거가 없는 항목은 미확인으로 적어. 점수나 등급을 전제로 삼거나 새로 매기지 마.
```

## PORT-001 — 집중도 점검

```text
기준일은 {{as_of}}다. 사용자가 공유하기로 한 집계만 사용해. 계좌·종목별 보유 행을 요구하거나 추정하지 마.
집계가 포괄하는 범위를 확인한 뒤 상위 범주의 비중과 분류되지 않은 비중을 적어.
출력 순서: 기준일, 범위, 분모, 범주별 비중, 결측 사유. 제공받지 않은 값은 미확인으로 적어. 점수나 등급을 전제로 삼거나 새로 매기지 마.
```

## PORT-002 — 섹터 노출 변화

```text
기준일은 {{as_of}}다. 사용자가 공유하기로 한 집계만 사용해. 계좌·종목별 보유 행을 요구하거나 추정하지 마.
두 기준일의 분류와 분모를 대조해. 비교 가능한 범주의 비중 차이는 퍼센트포인트로 표시해.
출력 순서: 두 기준일, 공통 범위, 각 분모, 비중 변화, 비교 불가 사유. 제공받지 않은 값은 미확인으로 적어. 점수나 등급을 전제로 삼거나 새로 매기지 마.
```

## PORT-003 — 포트폴리오 가설 점검

```text
기준일은 {{as_of}}다. 사용자가 공유하기로 한 집계만 사용해. 계좌·종목별 보유 행을 요구하거나 추정하지 마.
사용자가 지정한 가설을 집계가 어느 범위까지 뒷받침하는지 검토해. 반대 근거와 가설을 다시 검토할 조건을 적어.
출력 순서: 기준일·범위·분모, 가설, 지지 근거, 반대 근거, 재검토 조건. 제공받지 않은 값은 미확인으로 적어. 점수나 등급을 전제로 삼거나 새로 매기지 마.
```
