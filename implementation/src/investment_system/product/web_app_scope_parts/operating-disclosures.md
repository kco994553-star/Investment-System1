# 기업 사건과 운영 504 공시 목록

부품 B는 #677의 `sec-disclosures-operating/1`을 읽어 기업 홈과 뉴스·공시 탭에 같은 공시 목록을 돌려준다. 브라우저에서는 기존 SecDisclosures 판독기를 올린 뒤 `IS2ScopeParts.operatingDisclosures`로 사용한다. Node에서는 같은 폴더의 `operating-disclosures.js`를 require한다.

- 탭 첫 진입에서 `const data = await load(view)`를 한 번 호출하고 두 화면에서 공유한다. 지정 파일은 `sec-disclosures-operating.json` 하나다. transport 실패, 잘못된 UTF-8·판·형식·기간·명부·건수 및 1,800,000 B 초과는 null이다. 생산자 경고 기준인 900,000 B 초과만으로 읽기를 중단하지 않는다.
- `select(data, securityKey = null, limit = 30, confirmationByCik = new Map())`는 메모리에서만 작동한다. null 키는 전체, 증권 키는 같은 CIK로 연결된 발행사의 공시만 반환한다. 더 보기는 limit을 30씩 늘린다. 무관한 채널의 상태는 호출부에서 따로 보존한다.
- 반환 필드는 `state, reason, count, omitted, acquiredAt, events, eventCount, unresolvedAmendments`다. count는 기간 적격 공시 수, omitted는 게시 한도로 생략한 수다. eventCount는 **파일에 남은** 공시에서 확인된 고유 사건 수로, 화면 limit 적용 전 기준이다. 미해결 정정은 별도로 센다. 정상 빈 집합의 count는 0이다. 연결 미확정·범위 밖·원천 실패·미수집 및 불완전한 시장의 count는 null이다. SOURCE_FAILED에 이전 수령분이 있으면 events와 acquiredAt, 실패 사유를 함께 본다.
- 행에는 #677 열과 `eventId, underlying, amended, earningsDate`가 있다. underlying은 원 사건 ID이며 미연결 정정이면 null이다. 공시 접수일·보고서 사건일·실적 발표일은 서로 다른 필드다. 확인된 발행사로 연결한 기존 filing-window 판독 결과를 confirmationByCik에 제공할 때만 원 8-K 2.02의 accession·접수 시각·근거를 대조해 날짜를 붙인다. 확정 근거가 없는 6-K는 외국 발행사 공시로 표시한다.
- 생산자는 명부 해시와 함께 실제 증권 수인 `roster_size`를 제공한다. 이 값이 없는 #677 초안 파일은 승인 명부의 `{roster_sha256, roster_size}`를 `load(view, rosterPin)`의 둘째 인자로 전달한다. 별도 명부를 전달하면 해시와 증권 수가 모두 일치해야 한다. 명부의 읽기 상한은 파일 전체 1,800,000 B이며 발행사 표도 연결된 고유 CIK와 일치해야 한다.
- 열 배열·필드 순서는 #677의 합성 크기 측정 형식을 따른다. 작업안의 상태 코드는 LIVE·STALE·SOURCE_FAILED·NOT_COLLECTED, 정기·외국 서식 분류는 PERIODIC_FILING·FOREIGN_FILING이다. 별도 첨부 근거가 필요한 6-K 분기 실적은 생산자와 근거 계약이 확정된 뒤 확장한다.

`node operating-disclosures.test.js`로 합성 명부 504개를 읽고 두 주식 클래스의 공시·정정 합계, 성공한 빈 기간, 원천 실패와 부분 수령, 링크·날짜·한도를 검증한다. 테스트의 `sample()`은 연결 예시로 사용할 수 있다.
