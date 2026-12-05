# 기업 재무 추세와 회사 전망 부품 A

`IS2ScopeParts.companyFinancialCharts`의 `await load(view)`는 탭 진입 때 후보 통합 파일 `company-financial-charts.json` 하나를 읽는다. `view.fetch`는 표준 Fetch Response를 반환한다. 첫 생산·게시 전에는 합성 Response로 연결 시험을 한다. 요청 실패·형식 오류·압축 전 UTF-8 1,800,000 B 초과는 null이다. 한 번 읽은 결과를 보관한 호출자가 `company(doc, issuerId)`로 화면 값을 꺼낸다.

- `UNAVAILABLE`은 파일 확인 실패 또는 CIK 미확정이다. `OUT_OF_SCOPE`는 유효한 명부에 발행사가 없는 경우다. 성공은 `{status:'READY', as_of, trends, guidance}`다. 각 구역은 `{status,reason,rows}`다. 수집 전은 NOT_COLLECTED, 원천 확인 실패는 UNAVAILABLE, 확인된 구역은 READY다. 표의 행 순서는 생산자가 정한다.
- 통합 파일은 schema=company-financial-charts/1, as_of(UTC), population_id, population_version, roster_day, roster_sha256, issuers를 갖는다. issuers에는 **해당 명부의 모든 연결된 발행사**를 10자리 issuer_id당 한 번 넣는다. 첫 모집단은 운영 504다. 명부에 있는 발행사의 모든 자료가 수집 전이어도 두 구역의 상태를 적는다.
- trends.rows는 FY·단독 FQ의 revenue, diluted_eps, operating_margin, fcf, fcf_margin, roic 관측값을 담는다. 각 행에 frequency, period_basis, fiscal_period(start/end), scope, unit, currency, value, reason과 evidence_refs(accession, sha256, published_at)가 있다. 정정 판과 주식·분할 기준은 생산자의 행 메타데이터로 그대로 전달한다. 누적값 차감·환산은 생산 단계다. FQ ROIC의 period_basis는 TTM이며 해당 기간의 평균 투하자본 근거를 확보해야 한다. 결측은 null과 사유를 표시하고 실제 0은 0으로 둔다.
- guidance.rows는 #677의 발행 당시 전망 형식을 사용한다. 같은 기준으로 짝지어진 실제치만 BELOW/WITHIN/ABOVE로 전달한다. 양 끝은 WITHIN이다. 발표 전 또는 비교 기준 불일치는 actual=null, actual_published_at=null, 실제 근거 참조 null과 생산자 사유를 보존한다. 발행사 동일성, 근거 참조·시각과 범위 분류를 판독 시 대조한다. 인용문·원문 해시, 수정 이력과 회계 기준 일치 여부의 실증은 생산 단계에서 확인한다. 실제 전망 자료는 AI 예약 단계 이후다.

합성 입력 예와 실행 명령은 `node --test company-financial-charts.test.js`에 있다. 화면 연결·게시 전 Main과 파일명 및 공개 생산 입력을 확정한다.

[기업 계약 #669](https://github.com/kco994553-star/Investment-System1/pull/669) · [전망 형식 #677](https://github.com/kco994553-star/Investment-System1/pull/677)
