# 테스트 가이드 (zip 전달용)

## 전달 방법

1. 패키징:
   ```powershell
   cd C:\Users\owner\Documents\VSCode\dooray-export
   .\scripts\pack-extension.ps1
   ```
2. `dist/dooray-chat-export-v0.5.zip`을 메일/슬랙/공유폴더로 전송
3. `store/TEST-GUIDE.md` 링크 또는 아래 요약 함께 전달

> **주의**: `.crx` 파일은 스토어 외 배포가 제한됨. **zip + 개발자 모드 로드** 방식 사용.

---

## 수신자 설치 (Windows / Mac / Linux 공통)

### A. zip 그대로 로드 (가장 간단)

1. zip 압축 해제 → 폴더 하나 (안에 `manifest.json`이 바로 보여야 함)
2. Chrome 주소창: `chrome://extensions`
3. 우상단 **개발자 모드** ON
4. **압축해제된 확장 프로그램을 로드합니다** 클릭
5. 압축 푼 폴더 선택

### B. 폴더를 직접 공유 (개발용)

압축 없이 `extension/` 폴더 통째로 공유해도 동일하게 로드 가능.

---

## 빠른 테스트 체크리스트 (5분)

| # | 테스트 | 기대 결과 |
|---|--------|-----------|
| 1 | Dooray 메신저 채팅방 열기 | 우하단 FAB(⬇) 표시 |
| 2 | FAB 클릭 |보내기 패널 (HTML+PNG 기본 체크) |
| 3 | "지금 로딩된 것만" +보내기 | HTML + PNG 다운로드 |
| 4 | HTML 파일 브라우저로 열기 | 전체 스크롤, 흰 배경, 이미지 표시 |
| 5 | PNG 열기 | 글자 선명, 가로폭 정상 |
| 6 | "특정 일자까지" + 7일 전 | 스크롤 후 해당 날짜 이전 메시지 제외 |
| 7 | MD 체크 후보내기 | `.md`, `.json` 추가 다운로드 |
| 8 | 확장 팝업 → FAB 숨김 체크 | FAB 사라짐, 설정 유지 |
| 9 | `chrome://extensions`에서 확장 새로고침 후 탭 리로드 | 정상 동작 |

---

## 문제 해결

| 증상 | 조치 |
|------|------|
| FAB 안 보임 | 팝업에서 "FAB 표시" 체크 / 채팅방 URL이 `/messenger` 인지 확인 |
| manifest 로드 실패 | zip 안에 `extension` 하위폴더가 아닌 **manifest가 루트**인지 확인 |
| HTML 윗부분만 | v0.5 이상인지 확인 |
| PNG 흐림 | v0.5 (2x DPR) 확인 |
| API 느림 | "특정 일자까지" 모드 사용 (전체 과거는 시간 소요) |

---

## 업데이트 받는 법

1. 새 zip 받기
2. `chrome://extensions` → 해당 확장 **제거** (또는 폴더 덮어쓰기)
3. 새 폴더로 다시 로드
4. Dooray 탭 **새로고침**
