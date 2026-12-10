/* ================================================================
   render.js — 카드 / 상세 / 목차 / 논문 항목 렌더러 (목록 페이지와 에디터 미리보기 공용)
   ================================================================ */
(function () {
'use strict';
const { SITE, COLLECTIONS, Data, Pending, esc, icon, fmtDate, itemDate, readingMinutes, stripHtml, fmtBytes } = App;

const isEmpty = v => !v || String(v).trim() === '' || String(v).trim() === '—';
const bodyOf = (k, it) => k === 'research' ? (it.detail || '') : (it.body || '');
const summaryOf = (k, it) => k === 'research' ? (it.desc || '') : (it.excerpt || it.abstract || '');
const tagsOf = (k, it) => (k === 'research' ? it.tech : it.tags) || [];
const html = (it, s) => (it && it._pending ? Pending.rawify(s) : s);
const url = (it, p) => (it && it._pending ? Pending.rawPath(p) : Pending.local(p));
const ME = /(HoJin Choi|Hojin Choi|Ho Jin Choi|H\. ?J\. Choi|최호진)/g;

function catBadge(k, it) {
    const c = Data.catInfo(k, it);
    return c ? `<span class="badge tone-${c.tone}">${esc(c.label)}</span>` : '';
}
const pendingPill = it => (it._pending ? '<span class="pending-pill">배포 중</span>' : '');

function adminMenu(k, it, onCover) {
    const id = esc(it.id);
    return `
      <div class="card-menu ${onCover ? 'on-cover' : ''}">
        <button class="icon-btn" data-dropdown="m-${id}" aria-label="관리 메뉴" aria-haspopup="menu" aria-expanded="false">${icon('more')}</button>
        <div class="dropdown" id="m-${id}" role="menu">
          <a class="dropdown-item" role="menuitem" href="write.html?type=${k}&id=${encodeURIComponent(it.id)}">${icon('pen')}수정</a>
          <button class="dropdown-item danger" role="menuitem" data-action="delete" data-id="${id}">${icon('trash')}삭제</button>
        </div>
      </div>`;
}

function linkButtons(it, small = true) {
    const L = it.links || {};
    const defs = [['paper', 'Paper', 'file'], ['code', 'Code', 'github'], ['demo', 'Demo', 'external'], ['slides', 'Slides', 'note'], ['pdf', 'PDF', 'download'], ['doi', 'DOI', 'link']];
    return defs.filter(([key]) => L[key]).map(([key, label, ic]) =>
        `<a class="link-btn ${small ? '' : 'lg'}" href="${esc(url(it, L[key]))}" target="_blank" rel="noopener" data-stop>${icon(ic)}${label}</a>`).join('');
}

/* ── Research: 목록 행 ── */
function researchRow(it, { admin = false } = {}) {
    const c = Data.catInfo('research', it);
    const tags = tagsOf('research', it);
    const meta = [it.period, it.role].filter(Boolean).map(esc).join(' · ');
    return `
      <article class="research-row reveal" data-id="${esc(it.id)}" tabindex="0" role="link" aria-label="${esc(it.title)}">
        <div class="rr-cover card-cover tone-${c ? c.tone : 'blue'}"><span>${esc(it.icon || '📁')}</span></div>
        <div class="rr-body">
          <div class="card-meta">${catBadge('research', it)}${it.featured ? '<span class="badge tone-amber">★ Featured</span>' : ''}${meta ? `<span>${meta}</span>` : `<span>${fmtDate(itemDate(it))}</span>`}${pendingPill(it)}</div>
          <h3 class="card-title">${esc(it.title)}</h3>
          <p class="card-excerpt" style="-webkit-line-clamp:2">${esc(it.desc)}</p>
          <div class="rr-foot">
            <div class="card-tags" style="margin:0">${tags.slice(0, 5).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
            <div class="rr-links">${linkButtons(it)}</div>
          </div>
        </div>
        ${admin ? adminMenu('research', it, false) : ''}
      </article>`;
}

/* ── Writing: 카드 ── */
function paperLine(p) {
    if (!p || !p.title) return '';
    return `<div class="paper-line">${icon('file')}<span><b>${esc(p.title)}</b>${p.venue || p.year ? ` · ${esc([p.venue, p.year].filter(Boolean).join(' '))}` : ''}</span></div>`;
}
function card(k, it, { admin = false } = {}) {
    if (k === 'research') return researchRow(it, { admin });
    const tags = tagsOf(k, it);
    const shown = tags.slice(0, 4).map(t => `<span class="tag">#${esc(t)}</span>`).join('') + (tags.length > 4 ? `<span class="tag">+${tags.length - 4}</span>` : '');
    return `
      <article class="card reveal" data-id="${esc(it.id)}" tabindex="0" role="link" aria-label="${esc(it.title)}">
        ${admin ? adminMenu(k, it, false) : ''}
        <div class="card-body">
          <div class="card-meta">${catBadge(k, it)}<span>${fmtDate(itemDate(it))}</span>${pendingPill(it)}</div>
          <h3 class="card-title" style="padding-right:${admin ? '30px' : '0'}">${esc(it.title)}</h3>
          ${Data.cat(k, it) === 'review' ? paperLine(it.paper) : ''}
          <p class="card-excerpt">${esc(summaryOf(k, it))}</p>
          ${tags.length ? `<div class="card-tags">${shown}</div>` : ''}
        </div>
        <div class="card-foot"><span>${icon('clock')} ${readingMinutes(bodyOf(k, it))}분 읽기${it.attachments && it.attachments.length ? ` · ${icon('paperclip')} ${it.attachments.length}` : ''}</span><span class="more">읽기 →</span></div>
      </article>`;
}

/* ── 상세 화면 (Research / Writing) ── */
function detail(k, it, { admin = false, preview = false } = {}) {
    const d = itemDate(it);
    const updated = it.updatedAt && it.createdAt && (new Date(it.updatedAt) - new Date(it.createdAt) > 60000);
    const body = html(it, bodyOf(k, it));
    const tags = tagsOf(k, it);
    const extra = k === 'research' ? [it.desc, it.problem, it.solution, it.result, it.limitations].join(' ') : '';
    const mins = readingMinutes(body + ' ' + esc(extra));
    const metaBits = k === 'research'
        ? [it.period && `<span>${icon('calendar')} ${esc(it.period)}</span>`, it.role && `<span>${esc(it.role)}</span>`].filter(Boolean)
        : [`<span>${fmtDate(d)}</span>`, `<span>${mins}분 읽기</span>`];
    if (k === 'research' && !it.period) metaBits.push(`<span>${fmtDate(d)}</span>`);
    if (updated) metaBits.push(`<span>수정됨 ${fmtDate(it.updatedAt)}</span>`);

    const header = `
      <header class="post-header">
        <div class="badges">${catBadge(k, it)}${it.featured ? '<span class="badge tone-amber">★ Featured</span>' : ''}${pendingPill(it)}${preview ? '<span class="badge tone-slate">미리보기</span>' : ''}</div>
        <h1 class="post-title">${esc(it.title) || '<span style="color:var(--text-3)">제목 없음</span>'}</h1>
        <div class="post-meta">
          <span class="post-author"><img src="${SITE.avatar}" alt="">${esc(SITE.author)}</span>
          ${metaBits.map(b => `<span class="dot"></span>${b}`).join('')}
        </div>
        ${tags.length ? `<div class="post-tags">${tags.map(t => `<span class="tag">${k === 'research' ? '' : '#'}${esc(t)}</span>`).join('')}</div>` : ''}
        <div class="post-actions">
          ${linkButtons(it, false)}
          ${preview ? '' : `<button class="btn btn-secondary btn-sm" data-action="copy">${icon('link')}링크 복사</button>
          ${admin ? `<a class="btn btn-secondary btn-sm" href="write.html?type=${k}&id=${encodeURIComponent(it.id)}">${icon('pen')}수정</a>
                     <button class="btn btn-danger-ghost btn-sm" data-action="delete" data-id="${esc(it.id)}">${icon('trash')}삭제</button>` : ''}`}
        </div>
      </header>`;

    let main = '';
    if (k === 'research') {
        const blocks = [['Problem', it.problem, 'red', 'alert'], ['Approach', it.solution, 'blue', 'sparkle'], ['Results', it.result, 'green', 'check'], ['Limitations & Future Work', it.limitations, 'slate', 'arrowRight']]
            .filter(x => !isEmpty(x[1]));
        main = `
          ${!isEmpty(it.desc) ? `<div class="section-label" style="margin-top:0">Abstract</div><p class="lead-box">${esc(it.desc)}</p>` : ''}
          ${blocks.length ? `<div class="psr-grid two">${blocks.map(([t, v, tone, ic]) => `
              <div class="psr-card"><h4><span class="badge tone-${tone}" style="height:26px;width:26px;padding:0;justify-content:center">${icon(ic)}</span>${t}</h4><p>${esc(v)}</p></div>`).join('')}</div>` : ''}
          ${stripHtml(body) || /<img/.test(body) ? `<div class="section-label">Details</div><div class="prose" data-prose>${body}</div>` : ''}`;
    } else {
        const p = it.paper;
        main = `${Data.cat(k, it) === 'review' && p && p.title ? `
            <div class="paper-box">
              <div class="pb-label">${icon('file')} Reviewed paper</div>
              <div class="pb-title">${esc(p.title)}</div>
              <div class="pb-meta">${esc([p.authors, [p.venue, p.year].filter(Boolean).join(' ')].filter(Boolean).join(' — '))}</div>
              ${p.url ? `<a class="link-btn" href="${esc(p.url)}" target="_blank" rel="noopener">${icon('external')}원문 보기</a>` : ''}
            </div>` : ''}
            <div class="prose" data-prose>${body}</div>`;
    }

    const atts = (it.attachments || []).length ? `
      <div class="attachments">
        <div class="attachments-head">${icon('paperclip')} 첨부파일 ${it.attachments.length}개</div>
        ${it.attachments.map(a => `<a class="attachment" href="${esc(url(it, a.path))}" download="${esc(a.name)}" target="_blank" rel="noopener">${icon('file')}<span>${esc(a.name)}</span><span class="size">${fmtBytes(a.size)}</span>${icon('download')}</a>`).join('')}
      </div>` : '';

    return `
      ${header}
      <div class="post-layout" data-layout>
        <div>${main}${atts}</div>
        <aside class="toc" data-toc hidden><div class="toc-title">On this page</div><nav></nav></aside>
      </div>`;
}

/* ── Publications ── */
function citation(it) {
    const authors = it.authors || SITE.author;
    return `${authors}. "${it.title}." ${it.venue || ''}${it.year ? `, ${it.year}` : ''}.`.replace(/\s+\./g, '.');
}
function pubItem(it, { admin = false } = {}) {
    const col = COLLECTIONS.publication;
    const status = it.status && it.status !== 'published' ? `<span class="badge tone-slate">${esc(col.statuses[it.status] || it.status)}</span>` : '';
    const authors = esc(it.authors || SITE.author).replace(ME, '<b class="me">$1</b>');
    return `
      <article class="pub-item reveal" data-id="${esc(it.id)}">
        <div class="pub-badges">${catBadge('publication', it)}${status}${pendingPill(it)}</div>
        <div class="pub-main">
          <h3 class="pub-title">${esc(it.title)}</h3>
          <div class="pub-authors">${authors}</div>
          <div class="pub-venue">${esc(it.venue || '')}${it.venue && it.year ? ', ' : ''}${esc(it.year || '')}</div>
          <div class="pub-links">
            ${linkButtons(it)}
            ${it.abstract ? `<button class="link-btn" data-action="abstract" data-id="${esc(it.id)}">${icon('note')}Abstract</button>` : ''}
            <button class="link-btn" data-action="cite" data-id="${esc(it.id)}">${icon('link')}인용 복사</button>
          </div>
          ${it.abstract ? `<div class="pub-abstract" data-abstract="${esc(it.id)}" hidden>${esc(it.abstract)}</div>` : ''}
        </div>
        ${admin ? adminMenu('publication', it, false) : ''}
      </article>`;
}

/* 본문 제목으로 목차 생성 + 스크롤 위치 하이라이트 */
function buildToc(root) {
    const layout = root.querySelector('[data-layout]');
    const toc = root.querySelector('[data-toc]');
    const prose = root.querySelector('[data-prose]');
    if (!layout || !toc) return () => {};
    const heads = prose ? Array.from(prose.querySelectorAll('h1, h2, h3')).filter(h => h.textContent.trim()) : [];
    if (heads.length < 2) { layout.classList.add('no-toc'); return () => {}; }
    toc.hidden = false;
    const nav = toc.querySelector('nav');
    const top = Math.min(...heads.map(h => +h.tagName[1]));
    nav.innerHTML = heads.map((h, i) => {
        h.id = h.id || 'sec-' + (i + 1);
        return `<a href="#${h.id}" class="${+h.tagName[1] > top ? 'sub' : ''}">${esc(h.textContent.trim())}</a>`;
    }).join('');
    nav.addEventListener('click', e => {
        const a = e.target.closest('a'); if (!a) return;
        e.preventDefault();
        document.getElementById(a.getAttribute('href').slice(1)).scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    const links = Array.from(nav.querySelectorAll('a'));
    const onScroll = () => {
        let idx = 0;
        heads.forEach((h, i) => { if (h.getBoundingClientRect().top < 140) idx = i; });
        links.forEach((l, i) => l.classList.toggle('active', i === idx));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
}

/* ── 수료증 (CV 페이지 안의 컴팩트 카드) ── */
const PLATFORM_TONES = { coursera: 'blue', udemy: 'pink', google: 'red', microsoft: 'sky', aws: 'amber', uts: 'green', edx: 'violet', inflearn: 'green', fastcampus: 'red' };
function platformTone(p) { return PLATFORM_TONES[String(p || '').toLowerCase().replace(/\s+/g, '')] || 'slate'; }

function certCard(it, { admin = false } = {}) {
    const img = it.imgUrl ? url(it, it.imgUrl) : '';
    const issued = it.issuedDate ? fmtDate(new Date(it.issuedDate + 'T00:00:00')) : fmtDate(itemDate(it));
    return `
      <article class="cert-row reveal" data-id="${esc(it.id)}">
        <div class="cert-mini" data-action="view" data-id="${esc(it.id)}" title="크게 보기">
          ${img ? `<img src="${esc(img)}" alt="${esc(it.title)} 수료증" loading="lazy">` : `<span>${it.fileUrl ? '📄' : '🎓'}</span>`}
        </div>
        <div class="cert-info">
          <strong>${esc(it.title)}</strong>
          <span>${esc([it.issuer, it.platform].filter(Boolean).join(' · '))} · ${issued}</span>
        </div>
        ${it.url ? `<a class="link-btn" href="${esc(it.url)}" target="_blank" rel="noopener" data-stop>${icon('external')}검증</a>` : ''}
        ${pendingPill(it)}
        ${admin ? adminMenu('certificate', it, false) : ''}
      </article>`;
}

window.Render = { card, researchRow, detail, buildToc, pubItem, citation, certCard, catBadge, platformTone, bodyOf, summaryOf, tagsOf, isEmpty, linkButtons };
})();
