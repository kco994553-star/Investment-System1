F 카드의 sectorPairs(doc, sectorByCompany)는 relationshipView.load가 검증한 공개 자료와 같은 기준일에 유효한 공개 회사 ID → 섹터 ID Map을 받는다. 화면 연결자는 두 자료의 기준일을 확인한다.

pairs의 각 행은 {fromSector, toSector, count}다. 공급자에서 고객 방향으로 공개 허용된 supplier_customer FACT 선 ID 하나를 1건으로 센다. 같은 섹터 안의 공급도 포함한다. 행 순서는 공급 섹터 ID, 고객 섹터 ID 순이다. 전체 공개 그래프를 사용하므로 기업 상세의 40점 제한과 무관하다.

unclassified는 한쪽 이상이 확인된 운영 발행사와 유효 섹터로 연결되지 않는 공개 공급 선의 수다. 양쪽 모두 미확인이어도 한 번 센다. 빈 pairs는 해당 파일에서 집계된 쌍이 없다는 뜻이다. 자료를 읽지 못했거나 Map을 받지 못하면 null이다. 결과에 기업 행이나 가격을 담지 않는다.
