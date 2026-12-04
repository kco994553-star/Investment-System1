# 금융 표시 명단과 참조 모집단

운영 504명부에서 고정된 금융 증권만 표시한다. 동일 평가일의 두 생산물은 따로 보관한다.

| 모형 | 백분위 참조 | 산출 순위 |
|---|---|---|
| sector-qgv-default/0.1.0 | 운영 명부 안의 같은 섹터·회계 유형 | 운영 모집단 |
| sector-qgv-default/0.2.0 | 전체 시장 후보의 같은 섹터·확인된 회계 유형 | 표시 금융 집단 |

전체 시장 판은 finance-cohort 작업에서 별도 reference 파일의 바이트 해시와 reference_population의 universe_id, universe_version, valuation_date, as_of, 정규 JSON sha256을 요구한다. 운영 snapshot과 cohort도 별도로 고정한다. cohort에는 정렬한 운영 증권키 배열의 display_members_sha256과 display_financial_count가 필요하다. 참조 입력을 생략하면 운영 판이다. 두 판 모두 같은 시각에 알려진 증거만 사용한다.

참조 입력에서 확인된 유형은 template_status=CONFIRMED이다. 가배정·결측은 제외한다. 중복 발행사는 증거가 있는 대표 한 건만 사용하고, 섹터·회계 유형·요인별 유효 발행사 수 valid_n이 20 미만이면 그 요인은 null이다. reference_count는 입력 모집단 전체 행 수다. 참조에 없는 표시 증권도 유효한 자체 입력을 갖추면 같은 집단 분포에서 평가한다. 참조 범위 밖 값은 백분위 0 또는 100으로 제한한다. rank_scope가 표시하는 집단 안에서만 순위를 읽는다.

12/11 대사에서는 두 판을 분리해 금융 V·종합의 유효·미산출·주 사유별 합계를 각각 표시 명단 수에 맞춘다. 참조집단 유형 수, 유효 재무 입력 수, SEC endpoint별 추가 요청 견적은 Main이 고정한 비공개 후보·보관 재고에서 중복 제거한 발행사로 센다. 공식 산식과 공통 시장 순위에는 적용하지 않는다.
