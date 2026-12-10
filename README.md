# HoJin Choi — Portfolio Website

AI 연구원 최호진의 개인 연구·포트폴리오 웹사이트입니다.
별도 서버 없이 **GitHub Pages + GitHub API**만으로 로그인·글쓰기·수정·삭제가 동작합니다.

**🌐 Live**: [gansaw.github.io/website](https://gansaw.github.io/website)

---

## 📁 파일 구조

```
website/
├── index.html          # About — 프로필, 연구 관심 분야, News, Selected Research, Recent Writing, Contact
├── research.html       # 연구·프로젝트 목록 + 상세(?id=)  ← PROJECTS 블록 (Abstract/Problem/Approach/Results/Limitations)
├── publications.html   # 논문·발표 (연도별, 인용 복사)     ← PUBS 블록
├── writing.html        # 논문 리뷰 · 인사이트 · 공부 노트   ← WRITING 블록
├── cv.html             # 이력서 (인쇄/PDF 저장, CV PDF 업로드) + 수료증 ← CERTS 블록
├── login.html · write.html
├── project.html · article.html · study.html · certificate.html   # 이전 주소 → 새 페이지로 자동 이동 (?id= 유지)
├── style.css
└── assets/ (js · img · certificates · uploads · files)
```

✏️ 손으로 고치는 곳: `index.html`의 소개·관심 분야·News, `cv.html`의 학력·경력·기술 (주석으로 표시)
🖊 관리자 화면에서 쓰는 곳: Research · Publications · Writing · 수료증 · CV PDF

---

## 🔑 로그인

1. 우측 상단 **로그인** → [토큰 발급](https://github.com/settings/tokens/new?scopes=repo&description=portfolio-write) (`repo` 권한, 또는 Fine-grained 토큰의 `Contents: Read and write`)
2. 토큰을 붙여넣고 **GitHub 토큰으로 로그인**
   - GitHub API로 **사용자 확인 + 저장소 쓰기 권한**을 검증한 뒤에만 로그인됩니다.
   - "로그인 상태 유지" 체크 시 브라우저에 보관, 해제 시 탭을 닫으면 로그아웃됩니다.
   - 이전 버전에서 페이지별로 저장해 둔 토큰이 있으면 원클릭으로 이전됩니다.
3. 로그인하면 헤더에 프로필 메뉴, **글쓰기** 버튼, 카드의 **⋯ (수정/삭제)** 메뉴가 나타납니다. 방문자에게는 보이지 않습니다.

## ✍️ 글쓰기

- **전체 화면 에디터** (Quill): 제목 / 요약 / 본문 + 사이드바(카테고리, 태그·기술 스택, 아이콘, 첨부파일)
  - Research: 기간·역할, Problem / Approach / Results / Limitations, Code·Paper 링크, ★ 대표 연구 표시
  - Writing: Paper Review를 고르면 리뷰할 논문 정보(제목·저자·학회·연도·링크) 입력란이 나타남
  - Publications: 저자·학회/저널·연도·유형·상태(게재/게재 확정/심사 중/준비 중)·초록·PDF/DOI/Code/Slides 링크
- **자동 임시저장**: 입력 1초 후 브라우저에 저장, 다시 열면 이어쓰기 제안. `Ctrl/⌘ + S` 수동 저장
- **미리보기**: 실제 게시 화면과 동일하게 표시 (목차 포함)
- **이미지**: 툴바 버튼·붙여넣기·드래그로 삽입 → 큰 이미지는 자동 압축 → 발행 시 `assets/uploads/`에 업로드하고 본문 경로를 치환 (HTML에 base64가 쌓이지 않음)
- **첨부파일**: 발행 시 `assets/files/`에 업로드, 상세 페이지에 다운로드 목록 표시
- **발행**: 진행 단계(이미지 → 첨부 → 커밋)를 보여주고 완료 후 게시물로 이동
- **수정**: 저장소의 최신 파일을 기준으로 해당 항목만 갱신 (동시 수정 충돌 시 자동 재시도)

## ⏱ 배포 대기 표시

GitHub Pages는 커밋 후 반영까지 1~2분이 걸립니다. 그동안 방금 작성·수정·삭제한 내용을
이 브라우저에서 먼저 보여주고(`배포 중` 배지 + 상단 배너), 실제 반영이 확인되면 자동으로 사라집니다.

---

## 🔁 커밋 메시지 규칙

| 동작 | 커밋 메시지 |
|---|---|
| 새 항목 등록 | `✍️ Add research/publication/writing/certificate: <제목>` |
| 항목 수정 | `✏️ Edit …: <제목>` |
| 항목 삭제 | `🗑 Delete …: <제목>` |
| 파일 업로드 | `📎 Upload image / file / certificate image: <파일명>`, `📎 Upload CV PDF` |

## 📌 데이터 저장 방식

각 HTML 파일의 주석 블록에 JSON으로 저장합니다 (기존 데이터와 호환).

```html
<!--__WRITING_DATA_START__
[{ "id": "...", "title": "...", "category": "review", "excerpt": "...", "body": "<h2>…", "tags": [], "paper": { "title": "...", "venue": "...", "year": "..." }, "attachments": [], ... }]
__WRITING_DATA_END__-->
```

JSON 안의 `<` `>`는 `\u003c` `\u003e`로 이스케이프되어 본문 내용 때문에 주석이 깨지지 않습니다.

## 🛠️ 기술 스택

HTML5 · CSS3 (Custom Properties, Grid) · Vanilla JS (ES2020) · Quill 1.3.7 · Pretendard · GitHub REST API · GitHub Pages
