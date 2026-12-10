/* ================================================================
   write.js — 글쓰기 / 수정 에디터
   · 유형: project | article | study | certificate   (write.html?type=article&id=…)
   · 자동 임시저장(브라우저), 미리보기, 이미지·첨부파일 업로드, GitHub 커밋 발행
   ================================================================ */
(function () {
'use strict';
const { SITE, COLLECTIONS, Auth, GH, Data, Pending, $, $$, esc, icon, toast, flash, confirmDialog,
        openOverlay, closeOverlay, debounce, fmtBytes, fmtDate, readingMinutes, stripHtml, getParam,
        safeFileName, fileToBase64, fileToDataURL, compressImage, legacyDateFields, storageGet, storageSet, storageDel } = App;

if (!Auth.require()) return;

const TYPE = COLLECTIONS[getParam('type')] ? getParam('type') : 'writing';
const col = COLLECTIONS[TYPE];
const EDIT_ID = getParam('id');
const DRAFT_KEY = `site:draft:${TYPE}:${EDIT_ID || 'new'}`;
const HAS_EDITOR = TYPE === 'research' || TYPE === 'writing';
const FORM_ONLY = !HAS_EDITOR;
const EMOJIS = ['📊', '🤖', '🧠', '📈', '🔬', '⚙️', '🧪', '🗂️', '📉', '🧹', '🎯', '💡'];

let original = null;     // 수정 중인 원본 항목
let quill = null;
let state = { cat: col.defaultCat || null, tags: [], icon: '📁' };
let attachments = [];    // { name, path, size } (기존) | { name, size, file, isNew: true }
let certFile = null;     // { dataURL?, file?, name, mime, isNew } | { url, isPdf } (기존)
let dirty = false, lastSaved = null, publishing = false;

/* ── 레이아웃 ── */
document.title = `${EDIT_ID ? '수정' : '새 ' + col.labelKo} | HoJin Choi`;
$('#crumbType').textContent = col.label;
$('#crumbMode').textContent = EDIT_ID ? '수정' : `새 ${col.labelKo} 작성`;
$('#exitBtn').innerHTML = icon('arrowLeft');
$('#exitBtn').href = EDIT_ID && HAS_EDITOR ? `${col.file}?id=${encodeURIComponent(EDIT_ID)}` : col.file;
$('#draftIc').innerHTML = icon('save');
$('#previewIc').innerHTML = icon('eye');
$('#previewClose').innerHTML = icon('close');
$('[data-theme-icon]').innerHTML = icon(App.Theme.get() === 'dark' ? 'sun' : 'moon');
$('[data-theme-toggle]').addEventListener('click', App.Theme.toggle);
const setPublishLabel = () => { $('#publishBtn').innerHTML = `${icon('send')}<span>${EDIT_ID ? '수정 완료' : '발행하기'}</span>`; };
setPublishLabel();

function buildMain() {
    const titlePh = { research: '연구 · 프로젝트 제목을 입력하세요', writing: '제목을 입력하세요', publication: '논문 · 발표 제목을 입력하세요', certificate: '수료증 이름을 입력하세요' }[TYPE];
    let h = `<textarea id="fTitle" class="title-input" rows="1" maxlength="200" placeholder="${titlePh}"></textarea><div class="title-underline"></div>`;
    if (TYPE === 'certificate') {
        h += `
          <div class="field-row">
            <div class="field"><label class="label" for="fPlatform">플랫폼</label><input id="fPlatform" class="input" placeholder="Coursera, Udemy, Google …" list="platforms"></div>
            <div class="field"><label class="label" for="fIssuer">발급기관</label><input id="fIssuer" class="input" placeholder="IBM, DeepLearning.AI …"></div>
          </div>
          <datalist id="platforms"><option>Coursera</option><option>Udemy</option><option>Google</option><option>Microsoft</option><option>AWS</option><option>edX</option><option>Inflearn</option><option>UTS</option></datalist>
          <div class="field-row">
            <div class="field"><label class="label" for="fIssued">발급일 <span class="req">*</span></label><input id="fIssued" class="input" type="date"></div>
            <div class="field"><label class="label" for="fUrl">검증 URL <span class="opt">(선택)</span></label><input id="fUrl" class="input" type="url" placeholder="https://coursera.org/verify/…"></div>
          </div>
          <div class="field"><label class="label" for="fDesc">설명 <span class="opt">(선택)</span></label><textarea id="fDesc" class="textarea" rows="3" placeholder="어떤 내용을 배웠는지 간단히 적어주세요"></textarea></div>
          <div class="field">
            <span class="label">수료증 이미지 <span class="opt">JPG · PNG · PDF</span></span>
            <div class="dropzone" id="certDrop" tabindex="0" role="button">${icon('image')}<strong>이미지를 끌어다 놓거나 클릭해서 선택</strong>큰 이미지는 자동으로 최적화됩니다</div>
            <input type="file" id="certInput" accept="image/*,application/pdf" hidden>
            <div id="certPreview"></div>
          </div>`;
        return h;
    }
    if (TYPE === 'publication') {
        h += `
          <div class="field"><label class="label" for="fAuthors">저자 <span class="req">*</span> <span class="opt">쉼표로 구분 · 본인 이름은 자동 강조</span></label><input id="fAuthors" class="input" placeholder="HoJin Choi, Gildong Hong, Junho Kwon"></div>
          <div class="field-row">
            <div class="field"><label class="label" for="fVenue">학회 · 저널</label><input id="fVenue" class="input" placeholder="한국정보과학회 학술대회"></div>
            <div class="field"><label class="label" for="fYear">연도 <span class="req">*</span></label><input id="fYear" class="input" type="number" min="2000" max="2100" placeholder="${new Date().getFullYear()}"></div>
          </div>
          <div class="field"><label class="label" for="fAbstract">초록 <span class="opt">(선택)</span></label><textarea id="fAbstract" class="textarea" rows="6" placeholder="Abstract"></textarea></div>
          <div class="section-label">링크 <span style="text-transform:none;letter-spacing:0;font-weight:500">(선택)</span></div>
          <div class="field-row">
            <div class="field"><label class="label" for="fLinkPdf">PDF</label><input id="fLinkPdf" class="input" type="url" placeholder="https://…"></div>
            <div class="field"><label class="label" for="fLinkDoi">DOI</label><input id="fLinkDoi" class="input" type="url" placeholder="https://doi.org/…"></div>
          </div>
          <div class="field-row">
            <div class="field"><label class="label" for="fLinkCode">Code</label><input id="fLinkCode" class="input" type="url" placeholder="https://github.com/…"></div>
            <div class="field"><label class="label" for="fLinkSlides">Slides · Poster</label><input id="fLinkSlides" class="input" type="url" placeholder="https://…"></div>
          </div>`;
        return h;
    }
    h += `<textarea id="fSummary" class="excerpt-input" rows="2" maxlength="600" placeholder="${TYPE === 'research' ? 'Abstract — 무엇을, 왜, 어떻게 했고 무엇을 얻었는지 2~3문장으로 요약하세요' : '이 글을 한두 문장으로 요약해주세요 (목록 카드에 표시됩니다)'}"></textarea>`;
    if (TYPE === 'research') {
        h += `
          <div class="field-row" style="margin-bottom:1.4rem">
            <div class="field"><label class="label" for="fPeriod">기간</label><input id="fPeriod" class="input" placeholder="2025.03 – 2025.09"></div>
            <div class="field"><label class="label" for="fRole">역할</label><input id="fRole" class="input" placeholder="단독 수행 · 데이터 전처리와 모델링"></div>
          </div>
          <div class="psr-editor" style="grid-template-columns:repeat(2,1fr)">
            ${[['fProblem', 'Problem', 'red', 'alert', '어떤 문제였고 왜 중요한가요?'], ['fSolution', 'Approach', 'blue', 'sparkle', '어떤 방법으로 접근했나요? (데이터, 모델, 검증 방식)'],
               ['fResult', 'Results', 'green', 'check', '정량적 결과와 성과는? (지표, 비교 대상)'], ['fLimit', 'Limitations & Future Work', 'slate', 'arrowRight', '한계는 무엇이고, 다음에 무엇을 해보고 싶나요?']]
              .map(([id, t, tone, ic, ph]) => `<div class="psr-card"><h4><span class="badge tone-${tone}" style="height:24px;width:24px;padding:0;justify-content:center">${icon(ic)}</span>${t}</h4><textarea id="${id}" placeholder="${ph}"></textarea></div>`).join('')}
          </div>
          <div class="field-row" style="margin-bottom:1.8rem">
            <div class="field"><label class="label" for="fLinkCode">Code <span class="opt">(선택)</span></label><input id="fLinkCode" class="input" type="url" placeholder="https://github.com/…"></div>
            <div class="field"><label class="label" for="fLinkPaper">Paper · Report <span class="opt">(선택)</span></label><input id="fLinkPaper" class="input" type="url" placeholder="https://…"></div>
          </div>
          <div class="section-label" style="margin-top:0">Details <span style="text-transform:none;letter-spacing:0;font-weight:500">(선택)</span></div>`;
    }
    if (TYPE === 'writing') {
        h += `
          <div class="paper-box" id="paperBox" style="margin-bottom:1.6rem">
            <div class="pb-label">${icon('file')} 리뷰할 논문</div>
            <div class="field"><input id="fPaperTitle" class="input" placeholder="논문 제목 (예: SAITS: Self-Attention-based Imputation for Time Series)"></div>
            <div class="field-row">
              <div class="field"><input id="fPaperAuthors" class="input" placeholder="저자 (예: Du, Côté, Liu)"></div>
              <div class="field" style="display:grid;grid-template-columns:1fr 90px;gap:.5rem"><input id="fPaperVenue" class="input" placeholder="학회·저널"><input id="fPaperYear" class="input" placeholder="연도"></div>
            </div>
            <div class="field"><input id="fPaperUrl" class="input" type="url" placeholder="원문 링크 (arXiv, DOI …)"></div>
          </div>`;
    }
    h += `<div id="editor"></div><div class="editor-stats" id="stats"></div>`;
    return h;
}

function buildSide() {
    const s = Auth.session();
    let h = `<div class="side-section"><div class="side-title">발행 설정</div>`;
    if (col.categories) {
        h += `<div class="field"><span class="label">카테고리</span><div class="chips" id="catChips">
            ${Object.entries(col.categories).map(([k, v]) => `<button type="button" class="chip" data-cat="${k}">${esc(v.label)}</button>`).join('')}</div></div>`;
    }
    if (TYPE === 'publication') {
        h += `<div class="field"><label class="label" for="fStatus">상태</label><select id="fStatus" class="select" style="width:100%;height:44px">
              ${Object.entries(col.statuses).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>`;
    }
    if (TYPE === 'research') {
        h += `<div class="field"><label class="check"><input type="checkbox" id="fFeatured"> ★ 대표 연구로 표시 <span class="hint">(홈·목록 상단)</span></label></div>`;
        h += `<div class="field"><label class="label" for="fIcon">대표 아이콘</label>
              <div style="display:flex;gap:.5rem;align-items:center"><input id="fIcon" class="input" maxlength="4" style="width:70px;text-align:center;font-size:1.3rem"><span class="hint">카드 커버에 표시됩니다</span></div>
              <div class="emoji-row" id="emojiRow">${EMOJIS.map(e => `<button type="button" data-emoji="${e}">${e}</button>`).join('')}</div></div>`;
    }
    if (HAS_EDITOR) {
        h += `<div class="field"><span class="label">${TYPE === 'research' ? '기술 스택' : '태그'} <span class="opt">Enter로 추가</span></span>
              <div class="tag-input" id="tagBox"><input id="tagInput" placeholder="${TYPE === 'research' ? 'Python, PyTorch …' : 'Imputation, 시계열 …'}" aria-label="태그 입력"></div></div>`;
    }
    h += `</div>`;
    if (TYPE === 'writing') {
        h += `<div class="side-section"><div class="side-title">첨부파일</div>
              <div class="dropzone" id="fileDrop" tabindex="0" role="button" style="padding:1.1rem">${icon('paperclip')}<strong>파일 첨부</strong>클릭 또는 드래그 · 파일당 최대 20MB</div>
              <input type="file" id="fileInput" multiple hidden>
              <div class="file-list" id="fileList"></div></div>`;
    }
    h += `<div class="side-section"><div class="side-title">게시 정보</div>
          <div style="display:flex;gap:.7rem;align-items:center;margin-bottom:1rem">
            <img class="avatar" style="width:36px;height:36px" src="${esc(s.avatar || SITE.avatar)}" alt="" onerror="this.src='${SITE.avatar}'">
            <div style="line-height:1.35"><strong style="font-size:.92rem">${esc(s.name)}</strong><div class="hint">@${esc(s.login)}</div></div>
          </div>
          <div class="hint" style="display:grid;grid-template-columns:auto 1fr;gap:.35rem .8rem">
            <span>상태</span><span id="metaStatus" style="color:var(--text-2)">${EDIT_ID ? '게시된 글 수정' : '새 글'}</span>
            <span>저장 위치</span><span style="color:var(--text-2)">${SITE.owner}/${SITE.repo} › ${col.file}</span>
            <span>커밋</span><span id="metaCommit" style="color:var(--text-2)"></span>
          </div></div>
          <div class="side-section hint">${icon('info')} <b>Ctrl/⌘ + S</b> 임시저장 · 작성 중인 내용은 이 브라우저에 자동 저장됩니다.</div>`;
    return h;
}

$('#editorMain').innerHTML = buildMain();
$('#editorSide').innerHTML = buildSide();

/* ── 공통 입력 요소 ── */
const autoGrow = el => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; };
$$('.title-input, .excerpt-input').forEach(el => el.addEventListener('input', () => autoGrow(el)));
$('#fTitle').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); ($('#fSummary') || (quill && quill.root) || $('#fPlatform') || $('#fAuthors')).focus(); }
});

/* 카테고리 */
function renderCats() {
    $$('#catChips .chip').forEach(b => b.classList.toggle('active', b.dataset.cat === state.cat));
    if ($('#paperBox')) $('#paperBox').hidden = state.cat !== 'review';
}
if ($('#catChips')) $('#catChips').addEventListener('click', e => {
    const b = e.target.closest('[data-cat]'); if (!b) return;
    state.cat = b.dataset.cat; renderCats(); changed();
});

/* 아이콘 */
function renderIcon() {
    if (!$('#fIcon')) return;
    $('#fIcon').value = state.icon;
    $$('#emojiRow button').forEach(b => b.classList.toggle('active', b.dataset.emoji === state.icon));
}
if ($('#fIcon')) {
    $('#fIcon').addEventListener('input', e => { state.icon = e.target.value.trim(); renderIcon(); changed(); });
    $('#emojiRow').addEventListener('click', e => { const b = e.target.closest('[data-emoji]'); if (!b) return; state.icon = b.dataset.emoji; renderIcon(); changed(); });
}

/* 태그 */
function renderTags() {
    const box = $('#tagBox'); if (!box) return;
    $$('.tag-chip', box).forEach(n => n.remove());
    const input = $('#tagInput');
    state.tags.forEach((t, i) => {
        const chip = document.createElement('span');
        chip.className = 'tag-chip';
        chip.innerHTML = `${esc(t)}<button type="button" aria-label="${esc(t)} 삭제" data-rm="${i}">${icon('close')}</button>`;
        box.insertBefore(chip, input);
    });
}
if ($('#tagBox')) {
    const input = $('#tagInput');
    const add = () => {
        const vals = input.value.split(',').map(v => v.trim().replace(/^#/, '')).filter(Boolean);
        vals.forEach(v => { if (!state.tags.some(t => t.toLowerCase() === v.toLowerCase()) && state.tags.length < 12) state.tags.push(v.slice(0, 30)); });
        input.value = ''; renderTags(); changed();
    };
    input.addEventListener('keydown', e => {
        if (e.isComposing) return;
        if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); }
        if (e.key === 'Backspace' && !input.value && state.tags.length) { state.tags.pop(); renderTags(); changed(); }
    });
    input.addEventListener('blur', () => { if (input.value.trim()) add(); });
    $('#tagBox').addEventListener('click', e => {
        const rm = e.target.closest('[data-rm]');
        if (rm) { state.tags.splice(+rm.dataset.rm, 1); renderTags(); changed(); return; }
        input.focus();
    });
}

/* 드롭존 공통 */
function wireDrop(zone, input, onFiles) {
    zone.addEventListener('click', () => input.click());
    zone.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
    ['dragenter', 'dragover'].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.add('drag'); }));
    ['dragleave', 'drop'].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.remove('drag'); }));
    zone.addEventListener('drop', e => onFiles(Array.from(e.dataTransfer.files || [])));
    input.addEventListener('change', () => { onFiles(Array.from(input.files || [])); input.value = ''; });
}

/* 첨부파일 */
function renderFiles() {
    const list = $('#fileList'); if (!list) return;
    list.innerHTML = attachments.map((a, i) => `
        <div class="file-item">${icon('file')}<span class="name" title="${esc(a.name)}">${esc(a.name)}</span>
          ${a.isNew ? '<span class="new">NEW</span>' : ''}<span class="size">${fmtBytes(a.size)}</span>
          <button type="button" class="icon-btn" style="width:26px;height:26px" data-rmfile="${i}" aria-label="첨부 삭제">${icon('close')}</button></div>`).join('');
}
if ($('#fileDrop')) {
    wireDrop($('#fileDrop'), $('#fileInput'), files => {
        for (const f of files) {
            if (f.size > 20 * 1024 * 1024) { toast(`${f.name}: 20MB를 초과하는 파일은 첨부할 수 없습니다.`, 'error'); continue; }
            attachments.push({ name: f.name, size: f.size, file: f, isNew: true });
        }
        renderFiles(); changed();
    });
    $('#fileList').addEventListener('click', e => {
        const b = e.target.closest('[data-rmfile]'); if (!b) return;
        attachments.splice(+b.dataset.rmfile, 1); renderFiles(); changed();
    });
}

/* 수료증 이미지 */
function renderCert() {
    const box = $('#certPreview'); if (!box) return;
    if (!certFile) { box.innerHTML = ''; return; }
    const src = certFile.dataURL || (certFile.url ? Pending.rawPath(certFile.url) : '');
    const isPdf = certFile.isPdf || certFile.mime === 'application/pdf';
    box.innerHTML = `
      <div class="cert-preview">${isPdf ? `<div style="padding:2rem;text-align:center;font-size:2.5rem">📄</div>` : `<img src="${esc(src)}" alt="수료증 미리보기">`}</div>
      <div class="file-item" style="margin-top:.5rem">${icon(isPdf ? 'file' : 'image')}<span class="name">${esc(certFile.name || '현재 이미지')}</span>
        ${certFile.isNew ? '<span class="new">NEW</span>' : '<span class="size">업로드됨</span>'}
        <button type="button" class="icon-btn" style="width:26px;height:26px" id="certRemove" aria-label="이미지 제거">${icon('close')}</button></div>`;
    $('#certRemove').addEventListener('click', () => { certFile = null; renderCert(); changed(); });
}
if ($('#certDrop')) {
    wireDrop($('#certDrop'), $('#certInput'), async files => {
        const f = files[0]; if (!f) return;
        if (f.type === 'application/pdf') {
            if (f.size > 20 * 1024 * 1024) return toast('PDF는 20MB 이하만 업로드할 수 있습니다.', 'error');
            certFile = { file: f, name: f.name, mime: f.type, isNew: true };
        } else if (/^image\//.test(f.type)) {
            const dataURL = await compressImage(await fileToDataURL(f), 2000, 0.9);
            certFile = { dataURL, name: f.name, mime: dataURL.slice(5, dataURL.indexOf(';')), isNew: true };
        } else return toast('이미지(JPG·PNG) 또는 PDF 파일만 올릴 수 있습니다.', 'error');
        renderCert(); changed();
    });
}

/* ── Quill 에디터 ── */
function initQuill() {
    if (!HAS_EDITOR) return;
    if (!window.Quill) { $('#editor').innerHTML = `<div class="alert alert-error">${icon('alert')} 에디터를 불러오지 못했습니다. 네트워크를 확인한 뒤 새로고침해주세요.</div>`; return; }
    quill = new Quill('#editor', {
        theme: 'snow',
        placeholder: TYPE === 'research' ? '데이터셋, 모델 구조, 실험 설정, 결과 그림 등을 자세히 기록하세요…' : '본문을 작성하세요. 이미지는 붙여넣기·드래그·툴바 버튼으로 넣을 수 있습니다.',
        modules: {
            toolbar: {
                container: [
                    [{ header: [2, 3, false] }],
                    ['bold', 'italic', 'underline', 'strike'],
                    [{ color: [] }, { background: [] }],
                    [{ list: 'ordered' }, { list: 'bullet' }, { indent: '-1' }, { indent: '+1' }],
                    ['blockquote', 'code-block'],
                    [{ align: [] }],
                    ['link', 'image'],
                    ['clean'],
                ],
                handlers: { image: pickImage },
            },
        },
    });
    // 툴바 툴팁(한국어)
    const tips = { 'ql-bold': '굵게', 'ql-italic': '기울임', 'ql-underline': '밑줄', 'ql-strike': '취소선', 'ql-blockquote': '인용', 'ql-code-block': '코드 블록', 'ql-link': '링크', 'ql-image': '이미지', 'ql-clean': '서식 지우기' };
    Object.entries(tips).forEach(([c, t]) => $$(`.ql-toolbar .${c}`).forEach(b => b.title = t));
    quill.on('text-change', () => { changed(); updateStats(); });
    // 이미지 파일 붙여넣기 / 드래그
    quill.root.addEventListener('paste', e => {
        const files = Array.from((e.clipboardData && e.clipboardData.files) || []).filter(f => /^image\//.test(f.type));
        if (files.length) { e.preventDefault(); e.stopPropagation(); files.forEach(insertImageFile); }
    }, true);
    quill.root.addEventListener('drop', e => {
        const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []).filter(f => /^image\//.test(f.type));
        if (files.length) { e.preventDefault(); e.stopPropagation(); files.forEach(insertImageFile); }
    }, true);
}
function pickImage() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true;
    inp.onchange = () => Array.from(inp.files).forEach(insertImageFile);
    inp.click();
}
async function insertImageFile(file) {
    if (file.size > 15 * 1024 * 1024) return toast('15MB 이하 이미지만 넣을 수 있습니다.', 'error');
    const dataURL = await compressImage(await fileToDataURL(file));
    const range = quill.getSelection(true);
    quill.insertEmbed(range ? range.index : quill.getLength(), 'image', dataURL, 'user');
    quill.setSelection((range ? range.index : quill.getLength()) + 1, 0, 'silent');
    toast('이미지가 추가되었습니다. 발행 시 저장소에 업로드됩니다.', 'info');
}
function editorHTML() {
    if (!quill) return '';
    const h = quill.root.innerHTML;
    return quill.getText().trim() === '' && !/<img/i.test(h) ? '' : h;
}
function setEditorHTML(h) {
    if (!quill) return;
    quill.setContents(quill.clipboard.convert(Pending.rawify(h || '')), 'silent');
    quill.history.clear();
}
function updateStats() {
    if (!$('#stats')) return;
    const h = editorHTML();
    const chars = stripHtml(h).replace(/\s/g, '').length;
    const imgs = (h.match(/<img/g) || []).length;
    $('#stats').innerHTML = `<span>${chars.toLocaleString()}자 (공백 제외)</span><span>약 ${readingMinutes(h)}분 분량</span>${imgs ? `<span>이미지 ${imgs}개</span>` : ''}`;
}

/* ── 상태 스냅샷 / 임시저장 ── */
const val = id => ($('#' + id) ? $('#' + id).value : '');
const FIELDS = ["fTitle", "fSummary", "fProblem", "fSolution", "fResult", "fLimit", "fPeriod", "fRole", "fLinkCode", "fLinkPaper", "fLinkPdf", "fLinkDoi", "fLinkSlides", "fPaperTitle", "fPaperAuthors", "fPaperVenue", "fPaperYear", "fPaperUrl", "fAuthors", "fVenue", "fYear", "fAbstract", "fStatus", "fPlatform", "fIssuer", "fIssued", "fUrl", "fDesc"];
function snapshot() {
    const o = {};
    FIELDS.forEach(id => { o[id] = id === 'fIssued' || id === 'fStatus' ? val(id) : val(id).trim(); });
    return { ...o, title: o.fTitle, summary: o.fSummary, featured: !!($('#fFeatured') && $('#fFeatured').checked),
             cat: state.cat, tags: state.tags.slice(), icon: state.icon, html: editorHTML() };
}
function applySnapshot(s) {
    FIELDS.forEach(id => { if ($('#' + id) && s[id] !== undefined) $('#' + id).value = s[id] || ''; });
    if ($('#fFeatured')) $('#fFeatured').checked = !!s.featured;
    if (s.cat) state.cat = s.cat;
    state.tags = s.tags || [];
    if (s.icon) state.icon = s.icon;
    setEditorHTML(s.html);
    renderCats(); renderTags(); renderIcon(); updateStats();
    $$('.title-input, .excerpt-input').forEach(autoGrow);
}
const nowHM = () => new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
function setSaveState(kind) {
    const el = $('#saveState');
    el.classList.toggle('dirty', kind === 'dirty');
    $('#saveText').textContent = kind === 'dirty' ? '저장되지 않은 변경사항' : kind === 'saved' ? `임시저장됨 · ${lastSaved}` : kind === 'loaded' ? '게시된 내용을 불러왔습니다' : '작성 시작 전';
}
function saveDraft(manual) {
    const s = snapshot();
    if (!s.title && !s.summary && !stripHtml(s.html) && !s.fDesc && !s.fAbstract) { if (manual) toast('저장할 내용이 없습니다.', 'info'); return; }
    s.savedAt = Date.now();
    if (certFile && certFile.dataURL && certFile.dataURL.length < 1.5e6) s.cert = { dataURL: certFile.dataURL, name: certFile.name, mime: certFile.mime, isNew: true };
    if (!storageSet(localStorage, DRAFT_KEY, JSON.stringify(s))) {
        // 용량 초과 시 이미지 제외하고 저장
        s.html = s.html.replace(/src="data:image[^"]+"/g, 'src=""'); delete s.cert;
        storageSet(localStorage, DRAFT_KEY, JSON.stringify(s));
    }
    lastSaved = nowHM(); dirty = false; setSaveState('saved');
    if (manual) toast('임시저장되었습니다.');
}
const autoSave = debounce(() => { if (!publishing) saveDraft(false); }, 1200);
function changed() { if (publishing) return; dirty = true; setSaveState('dirty'); updateCommitPreview(); autoSave(); }
FIELDS.forEach(id => { const el = $('#' + id); if (el) { el.addEventListener('input', changed); el.addEventListener('change', changed); } });
if ($('#fFeatured')) $('#fFeatured').addEventListener('change', changed);

function updateCommitPreview() {
    const t = val('fTitle').trim() || '제목';
    $('#metaCommit').textContent = `${EDIT_ID ? '✏️ Edit' : '✍️ Add'} ${TYPE}: ${t}`;
}

$('#draftBtn').addEventListener('click', () => saveDraft(true));
document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveDraft(true); }
    if (e.key === 'Escape') { closeOverlay($('#previewOverlay')); }
});
window.addEventListener('beforeunload', e => { if (dirty && !publishing) { saveDraft(false); e.preventDefault(); e.returnValue = ''; } });

/* ── 유효성 검사 ── */
function validate() {
    $$('.invalid').forEach(el => el.classList.remove('invalid'));
    const s = snapshot();
    const errs = [];
    const urlOk = v => !v || /^https?:\/\//.test(v);
    if (!s.title) errs.push(['fTitle', '제목을 입력해주세요.']);
    if (HAS_EDITOR && !s.summary) errs.push(['fSummary', TYPE === 'research' ? 'Abstract(요약)를 입력해주세요.' : '요약(카드 미리보기 문구)을 입력해주세요.']);
    if (TYPE === 'writing' && !stripHtml(s.html) && !/<img/.test(s.html)) errs.push(['editor', '본문을 작성해주세요.']);
    if (TYPE === 'publication' && !s.fAuthors) errs.push(['fAuthors', '저자를 입력해주세요.']);
    if (TYPE === 'publication' && !/^\d{4}$/.test(s.fYear)) errs.push(['fYear', '연도를 4자리로 입력해주세요.']);
    if (TYPE === 'certificate' && !s.fIssued) errs.push(['fIssued', '발급일을 선택해주세요.']);
    ['fUrl', 'fLinkCode', 'fLinkPaper', 'fLinkPdf', 'fLinkDoi', 'fLinkSlides', 'fPaperUrl'].forEach(id => { if (!urlOk(s[id])) errs.push([id, '링크는 http(s)://로 시작해야 합니다.']); });
    if (!errs.length) return true;
    errs.forEach(([id]) => { const el = id === 'editor' ? $('.ql-container') : $('#' + id); if (el) el.classList.add('invalid'); });
    const first = errs[0][0] === 'editor' ? $('.ql-container') : $('#' + errs[0][0]);
    if (first) { first.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => (errs[0][0] === 'editor' ? quill.focus() : first.focus()), 300); }
    toast(errs[0][1], 'error');
    return false;
}

/* ── 항목 객체 생성 ── */
function buildItem(s, htmlOverride) {
    const base = original ? { ...original } : {};
    delete base._pending;
    const now = new Date();
    if (!original) Object.assign(base, { id: (TYPE === 'certificate' ? 'cert_' : TYPE === 'publication' ? 'pub_' : 'c') + Date.now(), ...legacyDateFields(now), createdAt: now.toISOString() });
    base.updatedAt = now.toISOString();
    const html = htmlOverride !== undefined ? htmlOverride : s.html;
    const links = obj => Object.fromEntries(Object.entries(obj).filter(([, v]) => v));
    if (TYPE === 'research') Object.assign(base, {
        title: s.title, desc: s.summary, type: s.cat, icon: s.icon || '📁', tech: s.tags, featured: s.featured,
        period: s.fPeriod, role: s.fRole, problem: s.fProblem, solution: s.fSolution, result: s.fResult, limitations: s.fLimit,
        links: links({ code: s.fLinkCode, paper: s.fLinkPaper }), detail: html });
    if (TYPE === 'writing') {
        Object.assign(base, { title: s.title, excerpt: s.summary, category: s.cat, tags: s.tags, body: html });
        base.paper = s.cat === 'review' && s.fPaperTitle ? { title: s.fPaperTitle, authors: s.fPaperAuthors, venue: s.fPaperVenue, year: s.fPaperYear, url: s.fPaperUrl } : undefined;
        if (!base.paper) delete base.paper;
    }
    if (TYPE === 'publication') Object.assign(base, {
        title: s.title, authors: s.fAuthors, venue: s.fVenue, year: s.fYear, type: s.cat, status: s.fStatus || 'published', abstract: s.fAbstract,
        links: links({ pdf: s.fLinkPdf, doi: s.fLinkDoi, code: s.fLinkCode, slides: s.fLinkSlides }) });
    if (TYPE === 'certificate') Object.assign(base, { title: s.title, platform: s.fPlatform, issuer: s.fIssuer, issuedDate: s.fIssued, url: s.fUrl, desc: s.fDesc });
    return base;
}

/* ── 미리보기 ── */
$('#previewBtn').addEventListener('click', () => {
    const s = snapshot();
    const item = buildItem(s);
    if (TYPE === 'writing') item.attachments = attachments.map(a => ({ name: a.name, size: a.size, path: a.path || '#' }));
    if (TYPE === 'publication') {
        $('#previewBody').innerHTML = `<div class="pub-list">${Render.pubItem(item)}</div>`;
    } else if (TYPE === 'certificate') {
        if (certFile && certFile.dataURL) item.imgUrl = certFile.dataURL;
        else if (certFile && certFile.url && !certFile.isPdf) item.imgUrl = certFile.url;
        $('#previewBody').innerHTML = `<div class="cert-list">${Render.certCard(item)}</div>`;
    } else {
        $('#previewBody').innerHTML = `<article class="post" style="padding-top:0">${Render.detail(TYPE, item, { preview: true })}</article>`;
        Render.buildToc($('#previewBody'));
    }
    $$('#previewBody .reveal').forEach(e => e.classList.add('in'));
    $$('#previewBody [data-abstract]').forEach(e => e.hidden = false);
    openOverlay($('#previewOverlay'));
});
$('#previewClose').addEventListener('click', () => closeOverlay($('#previewOverlay')));
$('#previewOverlay').addEventListener('click', e => { if (e.target.id === 'previewOverlay') closeOverlay($('#previewOverlay')); });

/* ── 발행 ── */
const progress = {
    steps: [],
    open(steps) {
        progress.steps = steps.map(t => ({ t, s: 'wait' }));
        $('#progressIcon').className = 'ring'; $('#progressIcon').innerHTML = '';
        $('#progressTitle').textContent = EDIT_ID ? '변경사항 저장 중…' : '발행 중…';
        $('#progressText').textContent = 'GitHub 저장소에 커밋하고 있습니다. 창을 닫지 마세요.';
        progress.render(); openOverlay($('#progressOverlay'));
    },
    set(i, sub) {
        progress.steps.forEach((st, j) => { st.s = j < i ? 'done' : j === i ? 'active' : 'wait'; });
        if (sub) progress.steps[i].sub = sub;
        progress.render();
    },
    render() {
        $('#progressSteps').innerHTML = progress.steps.map(st => `
            <div class="step ${st.s}"><span class="s-ic">${st.s === 'done' ? icon('check') : st.s === 'active' ? '<span class="spinner"></span>' : '<span style="width:8px;height:8px;border-radius:50%;background:currentColor;opacity:.5"></span>'}</span>
            <span>${esc(st.t)}${st.sub ? ` <span class="hint">${esc(st.sub)}</span>` : ''}</span></div>`).join('');
    },
    done(title, text) {
        progress.steps.forEach(st => st.s = 'done'); progress.render();
        $('#progressIcon').className = 'done-ring'; $('#progressIcon').innerHTML = icon('check').replace('class="icon ', 'style="width:28px;height:28px" class="icon ');
        $('#progressTitle').textContent = title; $('#progressText').textContent = text;
    },
    fail(msg) {
        $('#progressIcon').className = 'done-ring tone-red'; $('#progressIcon').style.background = 'var(--danger-soft)'; $('#progressIcon').style.color = 'var(--danger)';
        $('#progressIcon').innerHTML = icon('alert').replace('class="icon ', 'style="width:28px;height:28px" class="icon ');
        $('#progressTitle').textContent = '저장하지 못했습니다';
        $('#progressText').innerHTML = `${esc(msg)}<br><span class="hint">작성 내용은 임시저장되어 있습니다.</span>`;
        $('#progressSteps').insertAdjacentHTML('afterend', `<div class="dialog-actions" id="failActions"><button class="btn btn-secondary" id="failClose">닫기</button></div>`);
        $('#failClose').addEventListener('click', () => { $('#failActions').remove(); $('#progressIcon').removeAttribute('style'); closeOverlay($('#progressOverlay')); });
    },
};

const extOf = mime => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'application/pdf': 'pdf' }[mime] || 'bin');
const unRaw = h => String(h || '').split(`https://raw.githubusercontent.com/${SITE.owner}/${SITE.repo}/${SITE.branch}/assets/`).join('assets/');

$('#publishBtn').addEventListener('click', publish);
async function publish() {
    if (publishing || !validate()) return;
    const s = snapshot();
    saveDraft(false);
    publishing = true;

    let html = unRaw(s.html);
    const inlineImgs = [...html.matchAll(/src="data:(image\/[a-z+.-]+);base64,([^"]+)"/g)];
    const newFiles = attachments.filter(a => a.isNew);
    const steps = [];
    if (inlineImgs.length) steps.push(`본문 이미지 업로드 (${inlineImgs.length})`);
    if (newFiles.length) steps.push(`첨부파일 업로드 (${newFiles.length})`);
    if (certFile && certFile.isNew) steps.push('수료증 파일 업로드');
    steps.push(`${col.file} 커밋`);
    steps.push('배포 요청');
    progress.open(steps);
    let si = 0;

    try {
        const ts = Date.now();
        const d = new Date(); const ym = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`;

        if (inlineImgs.length) {
            progress.set(si);
            for (let i = 0; i < inlineImgs.length; i++) {
                const [full, mime, b64] = inlineImgs[i];
                const path = `assets/uploads/${ym}/${ts}-${i + 1}.${extOf(mime)}`;
                progress.set(si, `${i + 1}/${inlineImgs.length}`);
                await GH.putBase64(path, b64, `📎 Upload image: ${path.split('/').pop()}`);
                html = html.replace(full, `src="${path}"`);
            }
            si++;
        }

        let finalAttachments = attachments.filter(a => !a.isNew).map(({ name, path, size }) => ({ name, path, size }));
        if (newFiles.length) {
            progress.set(si);
            for (let i = 0; i < newFiles.length; i++) {
                const a = newFiles[i];
                progress.set(si, `${i + 1}/${newFiles.length}`);
                const path = `assets/files/${ts}-${i + 1}-${safeFileName(a.name)}`;
                await GH.putBase64(path, await fileToBase64(a.file), `📎 Upload file: ${a.name}`);
                finalAttachments.push({ name: a.name, path, size: a.size });
            }
            si++;
        }

        const item = buildItem(s, html);
        if (TYPE === 'writing') item.attachments = finalAttachments;

        if (TYPE === 'certificate') {
            if (certFile && certFile.isNew) {
                progress.set(si);
                const ext = extOf(certFile.mime);
                const path = `assets/certificates/cert_${ts}.${ext}`;
                const b64 = certFile.dataURL ? certFile.dataURL.split(',')[1] : await fileToBase64(certFile.file);
                await GH.putBase64(path, b64, `📎 Upload certificate image: cert_${ts}.${ext}`);
                if (ext === 'pdf') { item.fileUrl = path; item.imgUrl = ''; } else { item.imgUrl = path; delete item.fileUrl; }
                si++;
            } else if (!certFile) { item.imgUrl = ''; delete item.fileUrl; }
        }

        progress.set(si);
        const msg = `${EDIT_ID ? '✏️ Edit' : '✍️ Add'} ${TYPE}: ${s.title}`;
        await GH.updateCollection(TYPE, items => {
            const idx = items.findIndex(x => String(x.id) === String(item.id));
            if (idx >= 0) items[idx] = { ...items[idx], ...item };
            else items.unshift(item);
            return items;
        }, msg);
        si++;
        progress.set(si);
        Pending.upsert(TYPE, item);
        storageDel(localStorage, DRAFT_KEY);
        dirty = false;
        await new Promise(r => setTimeout(r, 450));
        progress.done(EDIT_ID ? '수정 완료!' : '발행 완료!', '커밋이 완료되었습니다. 게시물 페이지로 이동합니다.');
        flash(EDIT_ID ? '수정사항이 저장되었습니다. 사이트 반영까지 1~2분 걸립니다.' : '발행되었습니다! 사이트 반영까지 1~2분 걸립니다.');
        setTimeout(() => {
            location.href = TYPE === 'certificate' ? `cv.html#${encodeURIComponent(item.id)}` : TYPE === 'publication' ? 'publications.html' : `${col.file}?id=${encodeURIComponent(item.id)}`;
        }, 900);
    } catch (e) {
        publishing = false;
        console.error(e);
        progress.fail(e.message || String(e));
        if (e.status === 401) setTimeout(() => { location.href = Auth.loginUrl(); }, 1800);
    }
}

/* ── 초기 로드 ── */
async function loadOriginal() {
    let items = null;
    try { const { text } = await GH.getText(col.file); items = Data.parseFromText(text, col); } catch (e) { console.warn('API 로드 실패, 사이트 파일 사용', e); }
    if (!items) items = await Data.fetchCollection(TYPE);
    else items = Pending.apply(TYPE, items);
    return items.find(x => String(x.id) === String(EDIT_ID)) || null;
}

(async function init() {
    initQuill();
    renderCats(); renderIcon(); updateCommitPreview();

    if (EDIT_ID) {
        $('#editorMain').style.opacity = '.4';
        original = await loadOriginal();
        $('#editorMain').style.opacity = '';
        if (!original) {
            await confirmDialog({ title: '글을 찾을 수 없습니다', message: '삭제되었거나 잘못된 주소입니다. 새 글 작성 화면으로 이동합니다.', confirmText: '확인', cancelText: '닫기' });
            location.replace(`write.html?type=${TYPE}`); return;
        }
        const o = original, L = o.links || {}, P = o.paper || {}, clean = v => (Render.isEmpty(v) ? '' : v);
        applySnapshot({
            fTitle: o.title, fSummary: o.desc && TYPE === 'research' ? o.desc : (o.excerpt || ''),
            fProblem: clean(o.problem), fSolution: clean(o.solution), fResult: clean(o.result), fLimit: clean(o.limitations),
            fPeriod: o.period, fRole: o.role, fLinkCode: L.code, fLinkPaper: L.paper, fLinkPdf: L.pdf, fLinkDoi: L.doi, fLinkSlides: L.slides,
            fPaperTitle: P.title, fPaperAuthors: P.authors, fPaperVenue: P.venue, fPaperYear: P.year, fPaperUrl: P.url,
            fAuthors: o.authors, fVenue: o.venue, fYear: o.year, fAbstract: o.abstract, fStatus: o.status || 'published',
            fPlatform: o.platform, fIssuer: o.issuer, fIssued: o.issuedDate, fUrl: o.url, fDesc: TYPE === 'certificate' ? o.desc : '',
            featured: o.featured, cat: Data.cat(TYPE, o), tags: (TYPE === 'research' ? o.tech : o.tags) || [], icon: o.icon, html: Render.bodyOf(TYPE, o),
        });
        attachments = (original.attachments || []).map(a => ({ ...a }));
        renderFiles();
        if (TYPE === 'certificate' && (original.imgUrl || original.fileUrl)) {
            certFile = original.imgUrl ? { url: original.imgUrl, name: original.imgUrl.split('/').pop() } : { url: original.fileUrl, isPdf: true, name: original.fileUrl.split('/').pop() };
            renderCert();
        }
        setSaveState('loaded');
    }

    const raw = storageGet(localStorage, DRAFT_KEY);
    if (raw) {
        let d; try { d = JSON.parse(raw); } catch (_) { d = null; }
        if (d && (d.title || d.summary || stripHtml(d.html || ''))) {
            const when = `${fmtDate(new Date(d.savedAt), true)}`;
            const ok = await confirmDialog({
                title: '임시저장된 글이 있습니다',
                message: `<b>${esc(d.title || '제목 없음')}</b><br><span class="hint">${when} 저장</span><br><br>이어서 작성할까요?`,
                confirmText: '이어서 작성', cancelText: EDIT_ID ? '게시된 내용으로 시작' : '새로 작성', emoji: icon('save'),
            });
            if (ok) {
                applySnapshot(d);
                if (d.cert) { certFile = d.cert; renderCert(); }
                lastSaved = new Date(d.savedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
                setSaveState('saved');
            } else storageDel(localStorage, DRAFT_KEY);
        }
    }
    updateCommitPreview();
    $$('.title-input, .excerpt-input').forEach(autoGrow);
    if (!EDIT_ID && !val('fTitle')) $('#fTitle').focus();
    if ($('#fStatus') && !$('#fStatus').value) $('#fStatus').value = 'published';
})();
})();
