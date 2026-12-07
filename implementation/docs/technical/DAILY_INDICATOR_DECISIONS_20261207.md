# 12월 7일 기술 계약 · 결정 109·110

비공개 연구 지표에 10일 효율비를 추가한다. 완성 종가 11개의 순이동 절댓값을 10개 일간 이동 절댓값의 합으로 나눈다. 단위는 비율이며 평탄 구간은 ZERO_DENOMINATOR다. 필터 문턱은 사용자가 선택한다.

패턴 출력은 인사이드 바 상향 확인과 NR7 수축 두 가지다. 두 패턴과 효율비에 ‘투자 유용성 미검증’을 표시한다. 종가 위치는 후보에서 제외했다. 다이버전스의 두 피벗 간격은 최대 63거래일, 확정 뒤 유효 기간은 21거래일이며 둘 다 끝날을 포함한다. 표기는 ‘연구 기본값 · 검증 전’이다.

## 비공개 운영 팩 초안 · technical_indicators

생산자가 같은 평가일·입력 판·설정으로 15종 지표(indicator_id)의 성분을 계산하고, 운영 504의 대표 증권으로 발행사별 순위와 분포를 만든다. 브라우저는 선택 기업의 값을 읽는다. 기존 기업 차트의 이동평균선 계산은 계속 한 기업의 봉을 쓴다. 이 초안은 기존 비공개 팩 안의 논리 구역을 제안한다. Main과 자문이 합성 입력을 맞춘 뒤 연결한다.

아래는 효율비 성분 한 개와 시장 범위 한 개의 합성 예시다. 실제 구역의 records 키는 운영 증권 식별자다. 판독자는 선택한 키가 없으면 NOT_PUBLISHED로 처리한다.

```json
{
  "version": "technical-indicators/1",
  "evaluation_day": "2026-12-04",
  "edition": "synthetic-v1",
  "records": {
    "TEST:AAA": [
      {"indicator_id":"efficiency10","component_id":"ratio","settings_id":"standard","comparison_basis":null,"unit":"RATIO","value":0.5,"reason":null,"filter_state":null,"label":"투자 유용성 미검증","comparisons":{"market":{"rank":3,"valid_n":5,"top_pct_numerator":300,"top_pct_denominator":5,"reason":null,"distribution_id":"m1"},"sector":{"rank":null,"valid_n":3,"top_pct_numerator":null,"top_pct_denominator":null,"reason":"FEWER_THAN_5_VALID","distribution_id":null},"industry":{"rank":null,"valid_n":null,"top_pct_numerator":null,"top_pct_denominator":null,"reason":"CLASSIFICATION_MISSING","distribution_id":null}}}
    ]
  },
  "distributions":{"m1":{"edges":[0,0.5,1],"bins":[2,3],"median":0.5,"valid_n":5}}
}
```

- 성분 키는 지표·성분·설정·비교 기준의 조합이다. 베타와 상대강도는 시장·섹터·산업별 기준 지수를 구분하고 그 기준의 순위만 연결한다. 가격 단위 ATR의 비교는 제외한다. 지표 결측은 value=null과 기존 계산 사유를 전달한다. 이번에 계산된 설정은 standard다. 다른 설정을 요청하면 미생산으로 표시한다.
- 구역의 Result.asOf는 evaluation_day이다. 값 내림차순으로 1위부터 매기고 동점은 증권 ID 오름차순으로 정한다. 상위 %는 순위 × 100 / 유효 수이며 비교 불가이면 분자와 분모 모두 null이다. 반올림은 표시할 때만 한다.
- 비교 분모는 해당 평가일과 모집단에서 유효한 고유 발행사 수다. 유효 5곳 미만이면 순위·백분율·분포는 null이다. 분포 ID는 같은 판·평가일·성분·설정·기준·집단에서만 재사용한다. 범위별 차트의 구간 경계는 공유하고 마지막 구간은 상단을 포함한다. bins 합은 valid_n이다.
- label은 지표·패턴의 투자 유용성 검증 상태다. settings_label은 다이버전스에 사용한 63·21거래일 설정의 검증 상태다. 다이버전스 성분은 기존 first_pivot_day·last_pivot_day·confirmed_day도 전달한다.
- 기존 private-hookup의 청중·잠금·로그아웃·RAM 수명과 평가일 검사를 따른다. 공개 파일에는 이 구역을 담지 않는다. 합성 판독과 생산자 검증은 D4와 병행 가능하고, 실자료 생산은 승인된 자료와 실행 조건을 따른다.
