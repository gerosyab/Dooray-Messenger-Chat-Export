# Dooray Messenger Export

채널 로그 API를 `direction=prev`로 끝까지 긁어서 **MD** 저장.

## Chrome 확장 (추천)

```
chrome://extensions → 개발자 모드 ON
→ "압축해제된 확장 프로그램을 로드합니다"
→ dooray-export/extension 폴더 선택
```

1. Dooray 메신저 **또는** `/messenger/popup/{channelId}` 팝업 탭 열기
2. 확장 아이콘 클릭
3. 로딩 범위 선택 후 내보내기

| 형식 | 소스 |
|------|------|
| MD / JSON | API (`/logs` 페이지네이션) |
| HTML / 이미지 | **실제 Dooray DOM** (`.js-scroll-area`) |

### 로딩 범위 (HTML/이미지)
- **지금 로딩된 것만** — 스크롤 안 함
- **특정 일자까지** — 위로 스크롤하며 날짜 헤더(`2026.06.19 …`)가 기준일 이하가 될 때까지 (기본 30일 전)
- **과거 전부** — `hasPrev` 끝날 때까지 스크롤

캡처 가로폭/품질은 이미지에만 적용.  
HTML은 **페이지 CSS 수집 + override** (요소마다 computed style 덤프 안 함).  
날짜 sticky 숨김(`.lo30l` transparent)은 스냅샷 시 강제 복구.  
이미지 캡처는 오프라인 HTML iframe 경유 → canvas taint 회피.

확장 수정 후 `chrome://extensions` **새로고침** + 탭 **리로드**.
팝업 URL 예: `https://snu.gov-dooray.com/messenger/popup/3702956120614362752`

## 흐름

```bash
cd dooray-export
npm install
npx playwright install chromium

# 1) 로그인 세션 저장 (브라우저 뜨면 로그인 후 터미널 Enter)
npm run auth

# 2) 채널 수집
node export-channel.js 3839168814954083603
# 여러 방
node export-channel.js 3839168814954083603 2952957244031948638
```

## 출력

```
out/<channelId>/
  chat.md          # 시간순 대화
  chat.html        # 스크린샷용
  screenshots/     # page-001.png ... (+ full.png 가능하면)
  raw.jsonl        # API 원본 페이지 (증거)
  members.json     # senderId → 이름/부서/메일
  meta.json        # 수집 메타 + raw SHA-256
```

## API

- logs: `GET /messenger/v1/api/channel/{id}/logs?limit=50&setLastChannel=true&v=0.2.0`
- older: `...&seq={oldestSeq}&direction=prev`
- stop: `hasPrev === false`
- members: `POST /wapi/mediator/v1/members/fetch` `{ "idList": [...] }`

첨부파일은 다운로드하지 않음 (메타만 MD에 기록).

## env

| 변수 | 기본 |
|------|------|
| `DOORAY_BASE` | `https://snu.gov-dooray.com` |
| `DOORAY_AUTH` | `storage/auth.json` |
| `DOORAY_OUT` | `out` |
| `DOORAY_LIMIT` | `50` |
| `DOORAY_DELAY_MS` | `200` |
