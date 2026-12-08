## 비공개 일일 패턴 스냅숏

생산 실행기는 같은 고정 판의 대표 발행사 명부와 발행사별 입력 Map으로 patternRows('PRIVATE', evaluation_day, roster, inputs)를 호출한다. 출력의 asOf는 technical_indicators와 공유하는 평가일이다. pattern_rows는 명부 순서대로 발행사당 한 행이다.

입력 day는 평가일, sessions와 bars는 그 판에서 알려진 완성 거래일과 일봉, geometry와 profile은 pattern-followup.replay가 받는 고정 도형과 규칙이다. evaluatedKinds에는 해당일 충분한 이력으로 실제 평가한 종류만 넣는다. activeZones는 같은 증권·평가일·자료 판에서 **완전히 확인한 활성 구간만** low, high, role로 전달한다. 활성 0개는 빈 배열, 조회 불가이면 null이다. 가격 기준이나 연속성이 불명확하면 입력 reason에 사유를 준다. 실행기가 고정한 판과 구간의 완전성은 이 함수의 입력 전제다.

합성 왕복 시험은 이 디렉터리에서 node pattern-rows-producer.test.js로 실행한다. 생산자 결과는 화면의 기존 pattern-filter.js에서 직접 읽는다. 실제 운영 명부와의 대사와 Worker 연결은 후속 검증이다.
