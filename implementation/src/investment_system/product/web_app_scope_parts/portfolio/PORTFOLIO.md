# 계정 장부의 포트폴리오 표시 값 (부품 E)

일반 스크립트 portfolio.js는 `IS2ScopeParts.portfolio`에 등록되고 CommonJS에서는 같은 API를 `module.exports`로 제공한다. 자문 화면은 포트폴리오 탭에서 인증 뒤 고른 계정 장부 본문과 이미 읽은 자료를 메모리로 전달해 `await load(view)`를 호출한다. 이 부품의 입출력은 비공개 화면 안에서만 쓴다. 합성 예시는 `synthetic-example.mjs`의 `example()`이며 `node portfolio.test.mjs`로 시험한다.

| view 입력 | 의미 |
| --- | --- |
| account | `holdings` 응답의 선택된 `account-actual-holdings/1` 본문. 계정에 장부가 없으면 null. 인증·계정 선택 및 더 최근 Holdings 탭 사본과의 선택은 호출자가 먼저 마친다. |
| catalog, market, now | 기존 기기 카탈로그(종목 ticker 포함), RAM에서 준비한 시세·환율, 선택적 고정 검증 시각. |
| deviceActual, deviceMarket | 기존 `DeviceActual.validate`, `DeviceMarket.canonical`·`valuation`을 제공하는 모듈. |
| pack, identityCompanies, evaluationDay, generationId | 기존 판독기로 검증한 운영 팩 /2, 기존 티커 연결 배열, 기대 평가일과 세대. |
| devicePortfolioWeights | 선택 입력. 생략하면 부품에 포함된 RAM 계산 함수가 동작한다. 단독 호출은 `IS2ScopeParts.portfolio.devicePortfolioWeights(input)`을 쓴다. /2 회사표의 기존 열과 세대 정보만 /1 함수 인자로 옮긴다. |
| comparisons | 선택 입력. 가격을 읽지 않고 전달받은 `{evaluation_day, generation_id, type_version, companies}`. 각 회사의 `{confirmed_type, axes}`에서 종합(total)·q·g·v별 `{value,n,reason}`을 읽는다. 생산자는 대상 발행사를 제외한 운영 504의 고유 발행사별 유효값으로 같은 확정 대표 유형 평균을 준다. |

반환은 `{state,reason,effective_at,available_at,stale,currency,denominator,holdings,analysis}`다. `denominator`는 KRW 환산 평가액 합계, holdings는 기기 카탈로그에서 찾은 ticker와 weight다. 요약이 가능한 경우 analysis는 #658의 종합·축별 가중점수와 섹터·하위 산업·보유별 결과를 담고, 보유별 same_type에 축별 비교값·분모·사유를 붙인다. 이를 그리는 작업은 자문 세션이 맡는다.

원래 두 시각·네 계보·행을 보존해 기기 검증기에 대입하고, themes를 기존 정규 JSON 함수로 직렬화해 UTF-8 SHA-256을 대조한다. 유효 사본이 없으면 state와 사유만 준다. 시세·환율 부족은 해당 기기 평가 사유와 null 비중으로 표시한다. 운영 팩을 확인할 수 없어도 유효한 보유 비중은 표시할 수 있다. 운영 범위 밖 보유는 가중점수 분모에 남고, 미산출 축은 해당 비중만큼 missing_weight가 생긴다. 비교 자료가 준비되기 전에는 COMPARISON_PENDING, 유형 미확정은 TYPE_UNCONFIRMED, 유효 동료 0~4곳은 PEER_COUNT_LT_5다. 로그인·계정 전송과 저장, 기기 시세 확인, 공개 파일 요청 및 게시에는 각 기존 경로를 사용한다.

분모(환산 평가액 합계)는 비공개 메모리에서 비중의 유효 범위를 검증할 때 사용한다. 기본 화면에는 비중만 표시한다. 보유 장부 계정 쓰기 계약이 준비된 뒤 자문 세션이 연결한다.

**범위별 비교(12/6 결정).** 각 보유의 `market`, `sector`, `industry`, `same_type`은 모두 total·q·g·v별 `{value,n,reason}`을 반환한다. 입력은 같은 회사 항목에 `market:{population_id:'operating',axes}`, `sector:{sector_id,axes}`, `industry:{industry_id,axes}`를 추가한다. axes는 각 점수에 대한 산술평균과 유효 동료 발행사 수다. 발행사당 한 표, 대상 발행사와 결측을 제외한 집계는 생산자가 한다. 시장은 운영 504, 섹터·하위 산업은 같은 평가일의 보유 분류와 일치해야 한다. 제공 전은 COMPARISON_PENDING, 분류 없음은 CLASSIFICATION_UNAVAILABLE, 실제 분모 0~4는 PEER_COUNT_LT_5와 해당 n이다. 한 범위의 기준 불일치는 다른 범위의 값을 숨기지 않는다.
