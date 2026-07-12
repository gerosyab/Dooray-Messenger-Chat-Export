# Chrome Web Store 제출 가이드

개발자 등록비 $5 결제 완료 상태 기준.

## 0. 사전 준비 체크리스트

- [ ] `extension/icons/icon128.png` 존재
- [ ] `dist/dooray-chat-export-v0.5.zip` 생성 (`npm run pack` 또는 `.\scripts\pack-extension.ps1`)
- [ ] 개인정보처리방침 URL 호스팅 (GitHub Pages, Gist raw, 사내 웹서버 등)
- [ ] 스크린샷 1장 이상 (`store/SCREENSHOTS.md` 참고)
- [ ] `store/listing-ko.txt` 내용 복사 준비

## 1. ZIP 패키지 만들기

```powershell
cd C:\Users\owner\Documents\VSCode\dooray-export
.\scripts\pack-extension.ps1
```

→ `dist/dooray-chat-export-v0.5.zip` 생성

**중요**: zip 루트에 `manifest.json`이 바로 있어야 함. `extension/` 폴더 자체가 들어가면 안 됨.

## 2. 개인정보처리방침 URL

`store/privacy-policy.html`을 웹에 올려 공개 URL 확보.

예시:
- GitHub Pages: `https://<user>.github.io/dooray-export/privacy-policy.html`
- GitHub Gist → raw URL
- 사내 정적 호스팅

대시보드 **Privacy policy** 필드에 URL 입력 (필수).

## 3. Developer Dashboard 업로드

1. https://chrome.google.com/webstore/devconsole 접속
2. **New item** 클릭
3. `dist/dooray-chat-export-v0.5.zip` 업로드
4. 첫 업로드 후 항목 편집 화면으로 이동

## 4. Store listing 탭

| 필드 | 값 |
|------|-----|
| Language | Korean (한국어) 추가 |
| Extension name | Dooray Chat Export |
| Summary | `listing-ko.txt` 간단한 설명 |
| Description | `listing-ko.txt` 상세 설명 |
| Category | Productivity |
| Icon | 자동 (manifest 128) |
| Screenshots | `store/screenshots/*.png` 업로드 |

영문 노출 원하면 English 언어 추가 → `listing-en.txt` 붙여넣기.

## 5. Privacy practices 탭

- Privacy policy URL 입력
- **Data usage** 질문: `permissions-justification.txt` 체크리스트대로 응답
  - 개인 데이터 수집 **없음** (로컬 처리만)
  - 인증 정보 확장 자체 저장 **없음**

## 6. Distribution 탭

| 옵션 | 설명 |
|------|------|
| Public | 누구나 검색·설치 |
| Unlisted | 링크 있는 사람만 (내부 테스트·조직 배포에 적합) |
| Private | Google Group 제한 (Workspace 필요) |

조직 내부용이면 **Unlisted** 추천.

## 7. Account 탭 (Single purpose)

> Dooray 메신저 채팅 대화를 사용자 기기에서 HTML/PNG/Markdown/JSON 파일로보내기.

## 8. 심사 제출

1. 모든 탭 저장
2. **Submit for review** 클릭
3. 심사 보통 1~3영업일 (때로 수 시간)

### 거절 시 흔한 이유
- Privacy policy URL 404
- 권한 설명 부족 → `permissions-justification.txt` 내용을 Description에 보강
- 스크린샷 없음
- zip 구조 오류 (manifest 위치)

## 9. 업데이트 배포

1. `manifest.json` version bump
2. `.\scripts\pack-extension.ps1` 재실행
3. 대시보드 → 해당 항목 → Package → Upload new package
4. `CHANGELOG-store.txt` 내용을 "What's new"에 입력
5. Submit for review

## 10. 테스트용 zip 전달

`dist/dooray-chat-export-v0.5.zip`을 그대로 전달.

수신자 설치 방법은 `store/TEST-GUIDE.md` 참고.
