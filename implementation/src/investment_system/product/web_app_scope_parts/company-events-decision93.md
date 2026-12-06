# 기업 홈 사건 목록 · 결정 93

부품 B의 companyEvents(data, securityKey, expanded, confirmationByCik)는 이미 읽은 운영판에서 해당 기업의 최근 고유 사건 5개를 반환한다. expanded가 true이면 보관된 사건 전체를 돌려준다. 각 사건의 filings에는 원공시와 연결이 확인된 정정이 들어간다. 가장 최근 접수 시각으로 사건을 정렬하고 동시는 기존 판독기의 accession·CIK 내림차순을 따른다. 원공시의 사건일·접수일·실적 발표일은 각 행에 보존한다. 증권이 여러 종류여도 같은 발행사의 목록은 같다.

- 더 보기 숫자는 hiddenRetained다. 펼치기만으로 표시할 수 있는 사건만 센다.
- totalEvents는 기간 내 공시가 모두 게시됐고 미해결 정정도 없을 때의 고유 사건 수다. 지연된 정상 수령분은 state 및 acquiredAt을 함께 표시한다. 정상 빈 목록은 0, 불완전한 목록은 null이다.
- retainedEvents는 보관 행에서 확인된 사건 수다. omittedFilings는 생산자가 생략한 공시 수다. 미연결 정정은 unlinked에서 근거를 볼 수 있으며 고유 사건 수에는 넣지 않는다.
- 기업 홈과 뉴스·공시 목록은 같은 데이터를 공유한다. 생산 파일 수령·게시와 화면 연결은 Main 및 자문 세션의 후속 단계다.
