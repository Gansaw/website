/* ================================================================
   posts.js — Project / Article / Study 목록 + 상세 페이지 컨트롤러
   · ?id= 로 상세 URL 공유 가능, 뒤로가기 지원
   · 카테고리 필터(개수), 검색, 정렬, 관리자 전용 수정·삭제
   ================================================================ */
(function () {
'use strict';
const { COLLECTIONS, Auth, GH, Data, Pending, $, $$, esc, icon, toast, confirmDialog, debounce, getParam, itemDate } = App;

const HERO = {
    research: { title: 'Research & Projects', lead: '데이터 품질과 시계열 딥러닝을 중심으로, 문제·접근·결과·한계를 논문 요약 형식으로 정리했습니다.' },
    writing:  { title: 'Writing', lead: '논문 리뷰, 연구·실무 인사이트, 공부 노트를 한곳에 모았습니다.' },
};

function init(colKey) {
    const col = COLLECTIONS[colKey];
    const admin = Auth.isAdmin();
    let items = Data.sort(Data.load(colKey));
    if (colKey === 'research') items = items.slice().sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
    let cat = getParam('cat') && col.categories[getParam('cat')] ? getParam('cat') : 'all';
    let q = '', order = 'new';
    let cleanupToc = () => {};
    const app = $('#app');

    /* ── 목록 ── */
    function listShell() {
        const counts = {};
        items.forEach(it => { const c = Data.cat(colKey, it); counts[c] = (counts[c] || 0) + 1; });
        app.innerHTML = `
          <section class="page-hero">
            <div class="container hero-row">
              <div>
                <p class="eyebrow">${col.emoji} ${col.label}</p>
                <h1>${HERO[colKey].title}</h1>
                <p class="lead">${HERO[colKey].lead}</p>
              </div>
              ${admin ? `<a class="btn btn-primary" href="write.html?type=${colKey}">${icon('plus')} 새 ${col.labelKo}</a>` : ''}
            </div>
          </section>
          <section class="container">
            <div class="toolbar">
              <div class="chips" role="tablist" aria-label="카테고리">
                <button class="chip" data-cat="all" role="tab">전체 <span class="count">${items.length}</span></button>
                ${Object.entries(col.categories).map(([k, v]) => `<button class="chip" data-cat="${k}" role="tab">${esc(v.label)} <span class="count">${counts[k] || 0}</span></button>`).join('')}
              </div>
              <div class="toolbar-right">
                <label class="search">${icon('search')}<input id="q" type="search" placeholder="검색 ( / )" aria-label="검색" value="${esc(q)}"></label>
                <select class="select" id="sort" aria-label="정렬"><option value="new">최신순</option><option value="old">오래된순</option><option value="title">제목순</option></select>
              </div>
            </div>
            <div class="${colKey === 'research' ? 'research-list' : 'card-grid'}" id="grid"></div>
          </section>`;
        $('#sort').value = order;
        $$('.chip[data-cat]').forEach(b => b.addEventListener('click', () => {
            cat = b.dataset.cat;
            const u = new URL(location.href); if (cat === 'all') u.searchParams.delete('cat'); else u.searchParams.set('cat', cat);
            history.replaceState(null, '', u);
            renderGrid();
        }));
        $('#q').addEventListener('input', debounce(e => { q = e.target.value.trim().toLowerCase(); renderGrid(); }, 150));
        $('#sort').addEventListener('change', e => { order = e.target.value; renderGrid(); });
        renderGrid();
    }

    function renderGrid() {
        $$('.chip[data-cat]').forEach(b => { b.classList.toggle('active', b.dataset.cat === cat); b.setAttribute('aria-selected', b.dataset.cat === cat); });
        let list = cat === 'all' ? items : items.filter(it => Data.cat(colKey, it) === cat);
        if (q) list = list.filter(it => [it.title, Render.summaryOf(colKey, it), ...(Render.tagsOf(colKey, it))].join(' ').toLowerCase().includes(q));
        if (order === 'old') list = list.slice().reverse();
        if (order === 'title') list = list.slice().sort((a, b) => String(a.title).localeCompare(String(b.title), 'ko'));
        const grid = $('#grid');
        if (!list.length) {
            grid.innerHTML = `<div class="empty"><div class="empty-icon">${q ? '🔍' : col.emoji}</div>
                <strong>${q ? `'${esc(q)}'에 대한 검색 결과가 없습니다` : `아직 등록된 항목이 없습니다`}</strong>
                ${q ? '다른 키워드로 검색해보세요.' : admin ? '첫 글을 작성해보세요.' : '곧 새로운 글로 찾아오겠습니다.'}
                ${!q && admin ? `<div><a class="btn btn-primary" href="write.html?type=${colKey}">${icon('pen')} 작성하기</a></div>` : ''}</div>`;
            return;
        }
        grid.innerHTML = list.map(it => Render.card(colKey, it, { admin })).join('');
        App.initReveal();
    }

    /* ── 상세 ── */
    function showDetail(id) {
        const idx = items.findIndex(x => String(x.id) === String(id));
        const it = items[idx];
        if (!it) {
            app.innerHTML = `<div class="container container-narrow post"><div class="empty"><div class="empty-icon">🧭</div><strong>글을 찾을 수 없습니다</strong>삭제되었거나 주소가 잘못되었습니다.<div><a class="btn btn-secondary" href="${col.file}">목록으로</a></div></div></div>`;
            return;
        }
        document.title = `${it.title} | HoJin Choi`;
        const newer = items[idx - 1], older = items[idx + 1];
        app.innerHTML = `
          <div class="scroll-progress" id="progress"></div>
          <article class="container post">
            <a class="back-link" href="${col.file}" data-back>${icon('arrowLeft')} ${col.label} 목록</a>
            ${Render.detail(colKey, it, { admin })}
            ${(older || newer) ? `<nav class="post-nav" aria-label="이전/다음 글">
              ${older ? `<a href="?id=${encodeURIComponent(older.id)}" data-id="${esc(older.id)}"><small>← 이전 글</small><strong>${esc(older.title)}</strong></a>` : ''}
              ${newer ? `<a class="next" href="?id=${encodeURIComponent(newer.id)}" data-id="${esc(newer.id)}"><small>다음 글 →</small><strong>${esc(newer.title)}</strong></a>` : ''}
            </nav>` : ''}
          </article>`;
        cleanupToc = Render.buildToc(app);
        $$('.post-nav a').forEach(a => a.addEventListener('click', e => { e.preventDefault(); go(a.dataset.id); }));
        $('[data-back]').addEventListener('click', e => { e.preventDefault(); go(null); });
    }

    /* ── 라우팅 ── */
    function route() {
        cleanupToc(); cleanupToc = () => {};
        const id = getParam('id');
        if (id) showDetail(id);
        else { document.title = `${col.label} | HoJin Choi`; listShell(); }
    }
    function go(id) {
        const u = new URL(location.href);
        if (id) u.searchParams.set('id', id); else u.searchParams.delete('id');
        u.hash = '';
        history.pushState(null, '', u);
        route();
        window.scrollTo({ top: 0 });
    }
    window.addEventListener('popstate', route);

    /* ── 이벤트 위임 ── */
    app.addEventListener('click', async e => {
        const del = e.target.closest('[data-action="delete"]');
        if (del) { e.preventDefault(); e.stopPropagation(); return remove(del.dataset.id); }
        if (e.target.closest('[data-action="copy"]')) {
            try { await navigator.clipboard.writeText(location.href); toast('링크가 복사되었습니다.'); }
            catch (_) { toast('링크를 복사하지 못했습니다.', 'error'); }
            return;
        }
        if (e.target.closest('.card-menu, a, button')) return;
        const card = e.target.closest('.card[data-id], .research-row[data-id]');
        if (card) go(card.dataset.id);
    });
    app.addEventListener('keydown', e => {
        const card = e.target.closest('.card[data-id], .research-row[data-id]');
        if (card && e.key === 'Enter' && e.target === card) go(card.dataset.id);
    });
    document.addEventListener('keydown', e => {
        if (e.key === '/' && !/input|textarea/i.test(document.activeElement.tagName) && $('#q')) { e.preventDefault(); $('#q').focus(); }
    });

    async function remove(id) {
        const it = items.find(x => String(x.id) === String(id));
        if (!it) return;
        const ok = await confirmDialog({
            title: `이 ${col.labelKo}을(를) 삭제할까요?`,
            message: `<b>${esc(it.title)}</b><br>저장소에서 삭제되며 되돌릴 수 없습니다. (Git 기록에서는 복구 가능)`,
            confirmText: '삭제', danger: true,
        });
        if (!ok) return;
        toast('삭제하는 중…', 'info', 1500);
        try {
            await GH.updateCollection(colKey, list => list.filter(x => String(x.id) !== String(id)), `🗑 Delete ${colKey}: ${it.title}`);
            Pending.remove(colKey, id);
            items = items.filter(x => String(x.id) !== String(id));
            toast('삭제되었습니다. 사이트 반영까지 1~2분 걸립니다.');
            if (getParam('id')) go(null); else route();
        } catch (err) {
            toast(err.message, 'error');
            if (err.status === 401) setTimeout(() => location.href = Auth.loginUrl(), 1500);
        }
    }

    /* 읽기 진행률 */
    window.addEventListener('scroll', () => {
        const p = $('#progress'); if (!p) return;
        const h = document.documentElement;
        p.style.width = Math.min(100, (h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight)) * 100) + '%';
    }, { passive: true });

    App.boot();
    route();
}

window.Posts = { init };
})();
