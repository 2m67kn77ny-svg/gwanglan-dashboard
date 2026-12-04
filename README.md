# 광랜 작업현황 대시보드

IOMS 일일작업(광랜 구축·운용) 현황을 **웹에서 바로 보고, 현장 상태를 눌러 저장**하는 대시보드입니다.
서부 · 중부 · 대구(대구·경북) · 부산(부산·경남) 4계열, 3개 탭(오늘 작업 / 위험작업 / 주간·월간 그래프),
라이트·다크 모드를 지원합니다.

- 주소: https://2m67kn77ny-svg.github.io/gwanglan-dashboard/
- 저장소: https://github.com/2m67kn77ny-svg/gwanglan-dashboard

## 동작 방식

| 시점 | 동작 |
|---|---|
| 페이지 열림 | `snapshot.json`을 1회 `fetch` |
| 15초마다 | 자동 재조회 (탭이 다시 보일 때도 1회) |
| 오른쪽 위 `↻` | 즉시 재조회 |
| 상태 버튼 클릭 | `PATCH snapshot/jobs/<번호>.json` → 즉시 저장 후 화면 반영 |

- 데이터 원본: Firebase Realtime Database `https://gwanglan-9112a-default-rtdb.firebaseio.com/snapshot.json`
- 화면의 `IOMS 12/04 19:35` 표시는 스냅샷의 `updatedAt` 값입니다. 점 색: 초록=연결됨, 주황=불러오는 중, 빨강=연결 실패.
- 연결이 실패해도 `index.html`에 내장된 12/01~12/04 데이터로 화면이 뜹니다(내장 데이터는 지난 날짜 기록용).
- RTDB를 지원하면 EventSource 스트림으로 다른 사람이 바꾼 상태도 새로고침 없이 바로 반영되고, 막히면 15초 폴링만으로 동작합니다.

## 상태 변경 규칙

각 작업 카드는 `작업 전` / `작업 중` / `작업 완료` 세 버튼을 가집니다.
누르면 아래 요청이 나갑니다.

```
PATCH https://gwanglan-9112a-default-rtdb.firebaseio.com/snapshot/jobs/<인덱스>.json
Content-Type: application/json

{"status":"작업 중"}
```

- 저장에 실패하면 버튼 상태를 원래대로 되돌리고 오류 문구를 표시합니다.
- 내장 데이터(지난 날짜) 카드에는 버튼이 없습니다. 실시간 스냅샷에 있는 오늘 작업만 변경할 수 있습니다.

## 스냅샷 형식 (읽는 필드)

```json
{
  "date": "2026-12-04",
  "updatedAt": "12/04 19:35",
  "summaryNote": "…",
  "jobs": [
    { "region":"서부", "vendor":"하나넷", "status":"작업 중", "risk":"C2",
      "title":"…", "work":"…", "time":"09:00~16:30", "location":"…",
      "team":"…", "leader":"…", "phone":"…", "workers":"…",
      "ptw":"…", "approval":"…", "lineImpact":"…", "seq":"…" }
  ]
}
```

## 접속 잠금

첫 화면에 4자리 비밀번호 입력창이 뜨고, 맞게 넣어야 대시보드가 보이며 그때부터 Firebase 조회가 시작됩니다(틀리면 "비밀번호가 맞지 않습니다").
한 번 맞게 넣으면 `localStorage`(`gl_ok`)에 기억되어 같은 브라우저에서는 새로고침해도 다시 묻지 않습니다.

> 이 잠금은 **화면을 가리는 용도**입니다. 비밀번호는 페이지 안에서 비교되므로 페이지 소스를 보거나 RTDB를 직접 호출하면 우회할 수 있습니다. 실제 데이터 보호는 Firebase 보안 규칙으로 해야 합니다.

## 보안 · 주의

- 이 페이지는 **공개 저장소**에서 서빙되며, RTDB도 인증 없이 읽기·쓰기가 열려 있습니다.
  **URL을 아는 사람은 누구나 상태를 바꿀 수 있습니다.** 작업자 이름·연락처·현장 주소가 함께 보입니다.
- 검색엔진 수집은 `<meta name="robots" content="noindex,nofollow">`로 막아 두었습니다.
- 접근을 제한하려면 Firebase 보안 규칙을 인증 기반으로 바꾸고, 배포를 비공개(비공개 저장소 + 인증 프록시)로 옮기는 작업이 필요합니다.
- 모든 화면 출력은 `textContent`로만 그립니다(HTML 주입 없음).

## 파일

- `index.html` — 대시보드 전체(스타일 + 데이터 + 로직 + 잠금, 외부 라이브러리 없음)
- `README.md` — 이 문서
- `.nojekyll` — GitHub Pages의 Jekyll 처리 생략

## 내장 데이터 갱신

`index.html` 안의 `JOBS`(12/01~12/04 스냅샷)와 `SERIES`(주간 12주 · 월간 12개월 집계)를 직접 고치면 됩니다.
오늘 작업은 RTDB 스냅샷이 있으면 그것으로 대체되므로, 내장 데이터는 지난 날짜 기록과 첫 화면용입니다.
