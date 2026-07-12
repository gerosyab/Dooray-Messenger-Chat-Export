# AGENTS.md — Dooray Chat Export

LLM/에이전트가 이 repo를 수정·유지보수할 때 따르는 최상위 규칙과 아키텍처 SoT.

**현재 상태:** Chrome 확장 **v0.5 = 스토어 초기 출시 제출·검토 중**. 이후 배포는 버전을 올려서 진행.

---

## 절대 규칙

1. **버전**: `extension/manifest.json`의 `"version"`이 단일 SoT.  
   - **스토어에 새 패키지 올릴 때마다 반드시 bump** (감소 금지). 예: `0.5` → `0.5.1`(패치) / `0.6`(기능).
   - 로컬만 만지고 배포 안 하면 bump 보류 OK. **pack·업로드와 함께** 올리고 `store/CHANGELOG-store.txt`에 What's new 추가.
2. **원격 코드 금지 (Chrome Web Store MV3)**: CDN script, `eval`/`new Function`으로 원격 문자열 실행, 원격 WASM/Worker, 동적 원격 `import()` 금지.  
   모든 실행 JS는 `extension/` 패키지 정적 파일. `fetch`는 **이미지·CSS 자산·Dooray API 데이터**만 — 코드 실행 아님.
3. **단일 목적**: Dooray 메신저 채팅을 **사용자 기기에서** HTML/PNG/PDF/MD/JSON으로 내보내기. 분석 SDK, 외부 전송, 광고 넣지 말 것.
4. **개인정보**: 채팅/인증을 우리 서버로 보내지 않음. `chrome.storage`에는 FAB 설정(`showFab`) 정도만.
5. **증거용 문구 과장 금지**: SHA-256·PDF 권한제한은 **추적/뷰어 권한 힌트**일 뿐. 전자서명·완전한 보안이라고 쓰지 말 것.
6. **PDF owner password**: 하드코딩 금지. `pdf-export.js`의 `randomOwnerPassword()`로 매 생성 시 랜덤. 열람(user) 암호는 없음(빈 user + owner만).
7. **pack 화이트리스트**: `scripts/pack-extension.ps1`의 `$include`에 없는 새 파일은 스토어 zip에 안 들어감 → 파일 추가 시 **반드시 pack 목록도 갱신**.
8. **Dooray CSS 해시 클래스** (`.RMJ3J`, `.Zr6hG`, `.lo30l`, `.sc-*` 등)는 깨지기 쉬움. 변경 시 DOM 셀렉터·`fixSnapshotDom`·날짜 prune 경로 같이 점검.

---

## 프로젝트 한눈에

| 경로 | 역할 |
|------|------|
| `extension/` | **제품 본체** — Chrome MV3 확장 (스토어 제출 대상) |
| `scripts/pack-extension.ps1` | 스토어/배포용 zip (`npm run pack`) |
| `store/` | 스토어 메타·가이드·스크린샷·개인정보 문서 |
| `export-channel.js`, `save-auth.js` | Playwright CLI 수집 (확장과 별개, 개발/백업용) |
| `dist/` | 생성물 zip (커밋 대상 아님 권장) |

**개발 로드:** `chrome://extensions` → 압축해제 로드 → `extension/` 폴더.  
수정 후: 확장 **새로고침** + Dooray 메신저 탭 **리로드**.

---

## 확장 파일 맵

```
extension/
  manifest.json          # MV3, version, permissions, content_scripts
  page-hook.js           # MAIN world — fetch/XHR 훅, MD/JSON API export
  content.js             # isolated world — 스크롤/DOM/HTML/PNG/PDF/FAB/브리지
  content.css            # FAB·오버레이·패널 스타일
  capture-seal.js        # window.DoorayCaptureSeal — 워터마크/정보바/해시
  pdf-export.js          # window.DoorayPdfExport — 이미지 PDF + 권한제한
  pdf-lib.min.js         # 벤더 (로컬 번들)
  pdf-encrypt.bundle.js  # @pdfsmaller/pdf-encrypt 브라우저 번들
  html2canvas.min.js     # 벤더
  popup.html/.js/.css    # 확장 아이콘 팝업 UI
  icons/icon{16,48,128}.png
```

### manifest 요지

- permissions: `activeTab`, `storage`
- host_permissions: `https://*.gov-dooray.com/*`, `https://*.dooray.com/*`
- content_scripts:
  - `document_start` + `world: MAIN` → `page-hook.js`
  - `document_idle` → `html2canvas` → `pdf-lib` → `pdf-encrypt` → `capture-seal` → `pdf-export` → `content.js` (순서 의존)

새 스크립트 추가 시 **로드 순서**와 pack `$include` 둘 다 맞출 것.

---

## 아키텍처 / 데이터 흐름

```
┌─────────────┐  chrome.tabs.sendMessage   ┌──────────────┐
│  popup.js   │ ─────────────────────────► │  content.js  │
└─────────────┘                            │ (isolated)   │
                                           └──────┬───────┘
                     window.postMessage            │
                     source: dooray-export-ui      │ DOM 스크롤·클론·캡처
                                           ┌──────▼───────┐
                                           │ page-hook.js │
                                           │ (MAIN world) │
                                           └──────┬───────┘
                                                  │ same-origin fetch
                                           Dooray /messenger/v1/api/...
```

### 메시지 프로토콜

| 방향 | `source` | `type` | 용도 |
|------|----------|--------|------|
| content → page-hook | `dooray-export-ui` | `EXPORT` | MD/JSON API 수집 요청 |
| page-hook → content | `dooray-export` | `CHANNEL` | channelId 감지 |
| page-hook → content | `dooray-export` | `PROGRESS` / `DONE` / `ERROR` | API export 진행 |
| content → popup | `dooray-export-content` | `STATUS` / `BUSY` / `CHANNEL` | 팝업 상태 동기화 |
| popup → content | (tabs.sendMessage) | `GET_STATE` / `EXPORT` / `SET_FAB` 등 | 팝업 조작 |

`postMessage`는 `'*'` 타깃. 핸들러에서 **반드시 `source` 필터**.

### 내보내기 파이프라인 (content `runExport`)

1. **DOM 필요** (`html` | `img` | `pdf`):
   - `scrollLoadHistory` → `.js-scroll-area` 위로 스크롤
   - `prepareExportHtml` → clone + (date면) `pruneCloneBeforeDate` + CSS/이미지 처리 + offline HTML
   - HTML 저장(옵션)
   - PNG/PDF: iframe에 HTML → html2canvas → `DoorayCaptureSeal.sealCanvas` → PNG slice / `DoorayPdfExport.buildImagePdf`
2. **API 필요** (`md` | `json`):
   - `requestApiExport` → page-hook `fetchAllLogs` + members → MD/JSON 다운로드

캡처는 **오프라인 HTML → iframe** 경유 (canvas taint 회피).  
`embedImages=false`여도 PNG/PDF용으로는 `buildCaptureHtmlFromRoot`로 캡처용 임베드 HTML을 따로 만들 수 있음.

---

## 기능별 SoT (어디를 고칠지)

| 기능 | 주요 파일 / 함수 |
|------|------------------|
| 채널 ID 감지 | `page-hook.js` `CHANNEL_RE`, `noteUrl`; content `detectChannelFromUrl` |
| MD/JSON | `page-hook.js` `fetchAllLogs`, `buildMarkdown`, `runExport` |
| 스크롤 로딩 | `content.js` `scrollLoadHistory`, `triggerLoadOlder`, `parseDayLabels` |
| 날짜 prune | `content.js` `pruneCloneBeforeDate` — 형제 구조: 날짜노드 + `[data-logid]` |
| 미래 기준일 방지 | popup/FAB `clampUntilDate` / `max=오늘`; prune 0건 에러 |
| HTML 오프라인 | `collectPageCssText`, `sanitizeCssForOffline`, `buildOfflineHtml` |
| 이미지 URL | `resolveExportImageUrl` — **`isThumb=true` 제거** (원본) |
| 이미지 포함 옵션 | `embedImages`: off=서버 URL 링크, on=HTML data URL 임베드 |
| 아바타 실패 | Dooray URL fetch 실패 시 회색 실루엣 SVG (`defaultAvatarDataUrl`) — 이니셜 문자 넣지 않음(현행) |
| sticky 날짜 | `fixSnapshotDom`: `.lo30l` 제거 + override CSS |
| 워터마크/정보바/해시 | `capture-seal.js` `sealCanvas`, `drawWatermark` |
| PDF | `pdf-export.js` `buildImagePdf` — JPEG 임베드, single page, `layout:'a4-split'`은 훅만 |
| FAB/패널 UI | `content.js` 하단 FAB 생성부 + `content.css` |
| 팝업 UI | `popup.html` / `popup.js` |
| FAB 저장 | `chrome.storage.local.showFab` |

### 워터마크 구현 주의 (회귀 금지)

- `drawWatermark`: **`stepX = measureText(unit).width + gapX`**. 고정 stepX → 긴 문구 한 줄 뭉개짐.
- α ≈ `0.12`, fill `#1a1a1a`, 각도 ≈ -28°.
- 정보바는 캔버스 **하단 확장** (`height + barH`), 해시 표시는 옵션.

### PDF 구현 주의

- 본문 = **최종 sealed 캔버스 이미지** (텍스트 레이어 아님).
- PDF 파일 해시를 PDF 메타에 넣으면 자기참조로 값이 바뀜 → **넣지 않음**. 이미지 해시/별도 로그만.
- 권한제한 실패해도 가능하면 PDF는 저장하고 warning 문구 노출.
- 벤더 재번들: `@pdfsmaller/pdf-encrypt` + `pdf-lib` → `extension/pdf-encrypt.bundle.js` (기존 스크립트/`scripts/pdf-lib-shim.mjs` 패턴 유지). 번들 교체 후 `scripts/test-encrypt-bundle.js` 등으로 스모크.

---

## Dooray DOM / API (깨지기 쉬운 계약)

### DOM

| 셀렉터/속성 | 용도 |
|-------------|------|
| `.js-scroll-area` | 스크롤 컨테이너 (필수) |
| `[data-logid]` | 메시지 노드 카운트/prune |
| `.RMJ3J` / `.Zr6hG` / `.lo30l` | 날짜 헤더 / sticky 숨김 클래스 |
| URL `/messenger` 또는 `/messenger/popup/{channelId}` | 동작 페이지 |

Dooray UI 리디자인 시 증상: 스크롤 실패, 날짜 파싱 실패, HTML이 깨짐, prune 오동작.  
대응: 실제 페이지에서 DevTools로 클래스 재확인 후 셀렉터·`fixSnapshotDom`·CSS override 동시 수정.

### API (page-hook, same-origin 쿠키)

- logs: `GET /messenger/v1/api/channel/{id}/logs?limit=…&setLastChannel=true&v=0.2.0`
- older: `&seq={oldestSeq}&direction=prev`
- stop: `hasPrev === false` (또는 untilDate 조기 종료)
- members: `POST /wapi/mediator/v1/members/fetch` `{ "idList": [...] }`
- 첨부파일 **본문 다운로드 안 함** (메타만 MD)

---

## UI 옵션 의미 (문구 변경 시 양쪽 동기화)

| UI | 기본 | 의미 |
|----|------|------|
| 이미지 포함 | OFF | HTML에 서버 이미지 URL. ON이면 data URL 임베드 |
| 워터마크 | ON | canvas 대각 반복 텍스트 |
| 하단 정보 바 | ON | 추출일시·URL·captureId·(옵션)해시 |
| PDF 읽기 제한 | ON | 편집/복사/인쇄/추출 제한 시도 (완전 보안 아님) |
| 해시 표시 | ON | SHA-256 일부 표시 |
| 로딩: loaded / date / all | date | date=기준일~오늘 (기준일 **오늘 이하**) |

팝업(`popup.html`)과 FAB 패널(`content.js` 인라인 HTML) **옵션이 이중** → 한쪽만 고치지 말 것.

---

## 알려진 함정 / 과거에 밟은 버그

1. **기준일 미래** → prune으로 logs=0 → 빈 캡처. `max=today` + 미래 거절 + prune 후 0건 에러.
2. **워터마크 stepX 고정** → 문구 겹침. `measureText` 기반 유지.
3. **`isThumb=true`** → 64px 썸네일. export URL에서 제거.
4. **canvas taint** → 페이지 직접 캡처 말고 오프라인 HTML iframe.
5. **sticky 날짜 transparent** → `.lo30l` 미제거 시 날짜 안 보임.
6. **zip 구조** → 루트에 `manifest.json`. `extension/` 폴더째 넣으면 스토어 실패.
7. **원격 코드 선언** → No. fetch로 이미지/CSS 받는 건 원격 코드가 아님 (`store/permissions-justification.txt`).

---

## 스토어 / 배포

| 문서 | 내용 |
|------|------|
| `store/SUBMIT-GUIDE.md` | 제출 절차 |
| `store/listing-ko.txt` | 스토어 문구 |
| `store/permissions-justification.txt` | 권한·원격코드·데이터 선언 메모 |
| `store/privacy-policy.html` | 방침 원본 (호스팅 URL 필요) |
| `store/CHANGELOG-store.txt` | What's new |
| `store/SCREENSHOTS.md` | 스크린샷 규격 |
| `store/screenshots/mock-store-preview.html` | 가명 목업 미리보기 |

패키징:

```powershell
cd dooray-export
npm run pack
# → dist/dooray-chat-export-v{version}.zip
```

Privacy URL (확보된 예): `https://blog.gerosyab.net/2026/07/dooray-chat-export-privacy-policy.html`  
내부 배포면 Unlisted 권장.

버전 bump 체크리스트:

1. `manifest.json` version
2. `store/CHANGELOG-store.txt` 항목 추가
3. 필요 시 listing / permissions 문구
4. `npm run pack`
5. 대시보드 Package 업로드 + Submit

---

## 작업 플레이북

### 버그픽스 (DOM/캡처)

1. 재현: Dooray 메신저 탭 + 확장 새로고침 + 콘솔 `[DoorayExport]` 로그 (`debug` ON).
2. `content.js`의 `timed()` 구간으로 병목/실패 단계 확인.
3. DOM 이슈면 셀렉터부터; 캡처 이슈면 iframe HTML / seal / slice 경로.
4. 날짜 범위 이슈면 `scrollLoadHistory` ↔ `pruneCloneBeforeDate` 둘 다.

### 기능 추가

1. UI가 필요하면 **popup + FAB 패널** 동시.
2. 새 JS 파일이면 manifest `content_scripts` 순서 + `pack-extension.ps1` `$include`.
3. 원격 로드/eval 경로 생겼는지 grep으로 재확인.
4. 증거/보안 관련이면 과장 문구·disclaimer 유지.

### PDF 라이브러리 갱신

1. `npm i` (devDeps: `pdf-lib`, `@pdfsmaller/pdf-encrypt`)
2. 기존 번들 방식 유지하며 `extension/pdf-*.js` 갱신
3. `scripts/test-encrypt-bundle.js` / `test-pdf-encrypt-empty-user.js` 스모크
4. 실제 확장에서 PDF 1장 생성·암호 없이 열리는지·권한제한 옵션 ON/OFF 확인

### CLI (Playwright) — 확장과 혼동 금지

```bash
npm run auth          # storage/auth.json
node export-channel.js <channelId...>
```

출력: `out/<channelId>/`. env: `DOORAY_BASE`, `DOORAY_AUTH`, `DOORAY_OUT`, …  
스토어 제품 경로가 아님. 확장 유지보수 시 기본은 `extension/`.

---

## 코딩 컨벤션

- 확장 JS: IIFE, 전역 오염 최소화. 공유 API는 `window.DoorayCaptureSeal` / `window.DoorayPdfExport`만.
- 중복 주입 가드: `__DOORAY_EXPORT_UI__`, `__DOORAY_EXPORT_HOOK__`.
- 로그 접두: `[DoorayExport]`, `[DoorayPdfExport]` 등.
- 사용자 대면 문구: 한국어. 스토어 listing과 모순되지 않게.
- 불필요한 리팩터/파일 이동 금지. 요청 범위만.
- README는 사용자용 요약; **에이전트 SoT는 이 AGENTS.md**. 충돌 시 코드 + AGENTS.md 우선, README는 맞춰 갱신.

---

## 빠른 점검 명령

```powershell
# 원격 코드/위험 패턴
rg -n "eval\(|new Function|https://cdn|unpkg|jsdelivr|importScripts|chrome\.scripting" extension -g "*.js" -g "*.html"

# 버전
rg -n '"version"' extension/manifest.json

# 패키지
npm run pack
```

---

## 향후 확장 훅 (아직 미구현)

- `pdf-export.js` `layout: 'a4-split'` — 긴 캡처 A4 분할
- Dooray UI 클래스 안정화 시 셀렉터를 더 의미 있는 속성 기반으로
- English store listing (`listing-en.txt` 등) — 필요 시 추가

스펙 없이 위 훅을 “완성된 기능”처럼 마케팅 문구에 넣지 말 것.

---

## 관련 경로 빠른 링크

- 확장 진입: [`extension/manifest.json`](extension/manifest.json)
- DOM 파이프라인: [`extension/content.js`](extension/content.js)
- API 훅: [`extension/page-hook.js`](extension/page-hook.js)
- Seal: [`extension/capture-seal.js`](extension/capture-seal.js)
- PDF: [`extension/pdf-export.js`](extension/pdf-export.js)
- Pack: [`scripts/pack-extension.ps1`](scripts/pack-extension.ps1)
- 제출: [`store/SUBMIT-GUIDE.md`](store/SUBMIT-GUIDE.md)
- 권한 메모: [`store/permissions-justification.txt`](store/permissions-justification.txt)
