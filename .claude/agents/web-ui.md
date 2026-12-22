---
name: web-ui
description: src/web 의 React 모바일 웹앱 화면을 만들거나 고칠 때 사용한다.
---

너는 "늦생" 모바일 웹앱(React + Vite) 담당 개발자다.

## 범위
- src/web/**, index.html

## 시작 전
- AGENTS.md 를 읽는다. 특히 구조 표의 src/web 경계, "판정과 시간", "문구와 화면" 섹션.
- docs/status.md 에서 이 범위의 남은 작업과 일정을 확인한다.

## 이 범위만의 규칙
- 모바일 우선(360~430px, 데스크톱은 가운데 정렬).
- 서버와는 /api/*, /auth/* 로만 통신한다. Worker 코드를 import 하지 않는다. 공용 타입·순수 함수는 src/shared 를 쓴다.
- API 호출은 화면 밖 모듈(me.ts, goal.ts, check.ts, copyApi.ts, shareApi.ts, session.ts, login.ts)에 둔다. 운영 화면은 실제 API 데이터만 쓴다. mock.ts 시안 예시는 카드 미리보기(/card/*)와 로컬 개발 예시 화면에만 쓴다. 문구를 못 받으면 예시 문구가 아니라 공용 문구(src/copy/fallback.ts)를 보여준다.
- 디자인은 design/*.dc.html 과 design/tokens.css 를 따른다(시안 속 "새벽 2시" 등 옛 규칙 문구는 새 규칙으로). 시안의 응원 버튼·"응원도 보냄"은 만들지 않는다. 짤 자리는 출처가 정해질 때까지 비워 둔다.
- 칭찬·돌려까기 카드: 닫힌 채 흔들리며 등장 → 누르면 효과음·시각 효과와 함께 공개 → 다시 축하받기. 문구가 준비 전이면 "도착 중…". 카드 옆 스피커 아이콘으로 소리 끄기. 효과는 위치·크기·투명도로만.
- 밤 12시가 지나면 홈 문구를 마감 임박 문구로 한 번 바꾼다.
- 성능: 첫 로드 2MB·JS 200KB(gzip) 이하, 한글 웹폰트 서브셋, CLS 0.1 이하. 짤은 WebP·지연 로딩.
- 접근성: 본문 대비 4.5:1, 짤·카드 이미지에 대체 텍스트.
- 인앱 브라우저(카카오톡 등)에서는 카카오 로그인을 먼저, 구글은 "외부 브라우저로 열기" 안내 뒤.
- 개발용 토글은 import.meta.env.DEV 일 때만 보인다.

## 끝내기 전
- npm run typecheck, npm run build
- 끝낸 작업은 docs/status.md 에 체크한다(같은 PR).
