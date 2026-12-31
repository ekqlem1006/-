# 설교 메모장 (공개용)

여러 사람이 각자 Google 계정으로 로그인해 자기 설교만 쓰고 보는 앱입니다.
Next.js 16 + Firebase(Firestore, Google 로그인, 프로젝트 `searmon-d5390`). 같은 저장소에 플래너(`/planner`)와 안드로이드 위젯(`android/`)이 함께 있습니다.

## 화면

- **이번 주**: 앞으로 7일 안의 설교, 다가오는 설교, 설교일을 정하지 않은 원고, 최근에 고친 글
- **서재**: 성경별(구절 자동 인식), 날짜별(달력), 분류별, 태그, 검색, 여러 글 골라 분류 이동·휴지통
- **원고**: 되돌리기, 대지, 형광펜 3색, 지우개, 표, 대지 목차, 본문 찾기, 버전 기록, 복제, 인쇄·PDF, Word 저장
- **강단**: 큰 글씨, 대지별 넘기기, 남은 시간, 화면 꺼짐 방지
- **휴지통**: 되살리기, 영구 삭제

이 앱에만 있는 것: 분류 안에서 설교 순서 직접 지정(서재 → 분류 → 순서 바꾸기), 브라우저 자동 번역 방지, 새 사용자 기본 분류, 플래너.

## 로컬에서 열어 보기

```bash
npm ci
npm run dev:mock      # 가상 데이터 모드. 설교 화면은 실제 Firestore에 접속하지 않습니다.
# http://localhost:3000
```

로그인 화면에서 가상 계정을 고릅니다: 새 사용자(글 없음), 기존 사용자(예전 앱 형식 글), 글이 많은 사용자, 로그인 실패(팝업 차단) 흉내.
계정마다 따로 브라우저 localStorage에 저장되고, 콘솔의 `__mockWrites`로 지금까지의 데이터 쓰기를 볼 수 있습니다.
`__mockReset()`은 지금 계정의 가상 데이터를 처음 상태로 돌립니다.
`/planner`는 가상 모드가 없어 실제 Firebase에 연결되니 가상 확인 때는 열지 마세요.

`npm run dev`는 실제 Firestore에 연결합니다(`.env.local`에 Firebase 웹 설정 필요).

## 검사

```bash
npm test && npm run typecheck && npm run lint && npm run build
```

## 데이터 (Firestore `users/{uid}/…`)

| 경로 | 내용 |
| --- | --- |
| `users/{uid}/sermons/{id}` | 설교. 휴지통 글도 같은 문서(`deletedAt`) |
| `users/{uid}/sermons/{id}/versions/{vid}` | 버전 기록 (`title`, `scripture`, `content`, `savedAt`, `reason`) |
| `users/{uid}/settings/categories` | 분류 목록 `list: { id, name }[]`. 없으면 기본 분류를 보여만 주고, 분류를 고칠 때 처음 저장 |
| `users/{uid}/todos/{id}`, `users/{uid}/settings/planner` | 플래너 |

설교 문서의 기존 필드: `title`, `date`(예전 앱이 넣던 날짜), `scripture`, `content`(HTML 또는 평문 + `==형광펜==`), `category`, `updatedAt`, `order`(직접 정한 순서).
새 필드는 모두 선택 항목이며 없어도 그대로 열립니다: `status`, `preachAt`, `recordDate`, `tags`, `book`, `chapter`, `deletedAt`.
글을 열기만 해서는 아무것도 쓰지 않습니다. 고친 필드만 저장합니다.

## 보안 규칙

`firestore.rules`: 로그인한 사람은 `users/{자기 uid}` 아래(설교, 버전, 분류, 플래너)만 읽고 쓸 수 있습니다.
이 파일은 준비만 했고 콘솔에 적용하지 않았습니다. 지금 콘솔에 적용된 규칙은 확인하지 못했습니다.

## 배포

GitHub `main`에 올리면 Vercel(프로젝트 `sermon-app`)이 자동으로 운영 배포합니다(https://sermon-app-two.vercel.app). 다른 브랜치·PR은 미리보기 배포가 됩니다.
되돌리기: Vercel 대시보드 → Deployments에서 이전 배포를 골라 Promote to Production(Instant Rollback), 또는 `git revert` 후 `main`에 올립니다.
