# 결정 72 · 개인 멀티플

개인 순위에서 PER, EV/EBITDA, P/FCF의 이익·EBITDA·FCF는 양의 가격·EV·시가총액으로 나눈 부호 있는 값으로 비교한다. 음수의 표시 배수는 null과 LOSS, 영은 null과 ZERO_FUNDAMENTAL을 반환한다. EV·자본이 0 이하이거나 PEG의 EPS·성장률이 0 이하면 개인 신호가 없다. 총점은 기존 결측 가중치 규칙을 따른다.

선택 집단의 평균·중앙값은 양의 TTM EPS와 유효 표시 배수를 가진 대표 발행사로 계산한다. 적자 비율은 음의 EPS 기업 수를 EPS 부호를 판정한 기업 수로 나눈다. EPS가 0인 기업은 분모에 포함한다. 최근 연차는 latest_fy와 연속 5개 annual_eps 기록이 모두 유효할 때 적자 연수를 제공한다. 공식 칸의 이익 기준은 엔진의 REPORTED/NORMALIZED 판정을 전달한다.
