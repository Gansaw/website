/* ================================================================
   app.js — 사이트 공통 코어
   · 설정 / 컬렉션 정의
   · 인증(GitHub 토큰 로그인, 세션 유지, 권한 확인)
   · GitHub Contents API (파일 읽기·커밋·바이너리 업로드)
   · HTML 주석 JSON 데이터 파싱/주입 + 배포 대기(반영 지연) 캐시
   · 헤더/푸터, 테마, 토스트, 확인 다이얼로그, 각종 유틸
   ================================================================ */
(function () {
'use strict';

/* ────────────────────────────────────────────
   1. 설정
──────────────────────────────────────────── */
const SITE = {
    owner: 'Gansaw',
    repo: 'website',
    branch: 'main',
    author: 'HoJin Choi',
    authorKo: '최호진',
    email: 'gansaw12@gmail.com',
    github: 'https://github.com/Gansaw',
    avatar: 'assets/img/profile.jpg',
};

const COLLECTIONS = {
    research: {
        key: 'research', file: 'research.html', marker: 'PROJECTS', catField: 'type',
        label: 'Research', labelKo: '연구', emoji: '🔬',
        categories: { timeseries: { label: 'Time Series', tone: 'sky' }, ai: { label: 'AI / ML', tone: 'violet' }, statistics: { label: 'Statistics', tone: 'amber' } },
        aliases: { data: 'statistics' },
        defaultCat: 'timeseries',
    },
    writing: {
        key: 'writing', file: 'writing.html', marker: 'WRITING', catField: 'category',
        label: 'Writing', labelKo: '글', emoji: '✍️',
        categories: { review: { label: 'Paper Review', tone: 'violet' }, insight: { label: 'Insight', tone: 'blue' }, note: { label: 'Study Note', tone: 'green' } },
        aliases: { ml: 'note', dl: 'note', stats: 'note', python: 'note', math: 'note', other: 'note' },
        defaultCat: 'review',
    },
    publication: {
        key: 'publication', file: 'publications.html', marker: 'PUBS', catField: 'type',
        label: 'Publications', labelKo: '논문·발표', emoji: '📄',
        categories: {
            journal: { label: 'Journal', tone: 'blue' }, conference: { label: 'Conference', tone: 'violet' }, poster: { label: 'Poster', tone: 'sky' },
            thesis: { label: 'Thesis', tone: 'green' }, report: { label: 'Tech Report', tone: 'amber' }, preprint: { label: 'Preprint', tone: 'slate' },
        },
        defaultCat: 'conference',
        statuses: { published: '게재', accepted: '게재 확정', review: '심사 중', preparing: '준비 중' },
    },
    certificate: {
        key: 'certificate', file: 'cv.html', marker: 'CERTS', catField: null,
        label: 'Certificate', labelKo: '수료증', emoji: '🎓',
    },
};

/* 상단 메뉴 */
const NAV = [
    { href: 'index.html', label: 'About', page: 'home' },
    { href: 'research.html', label: 'Research', page: 'research' },
    { href: 'publications.html', label: 'Publications', page: 'publication' },
    { href: 'writing.html', label: 'Writing', page: 'writing' },
    { href: 'cv.html', label: 'CV', page: 'cv' },
    { href: 'index.html#contact', label: 'Contact', page: 'contact' },
];

/* ────────────────────────────────────────────
   2. 유틸
──────────────────────────────────────────── */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function stripHtml(html) {
    const d = document.createElement('div');
    d.innerHTML = html || '';
    return (d.textContent || '').replace(/\s+/g, ' ').trim();
}
function readingMinutes(html) {
    const text = stripHtml(html);
    // 한글은 분당 약 500자, 영어는 분당 약 220단어 기준
    const ko = (text.match(/[가-힣]/g) || []).length;
    const en = (text.replace(/[가-힣]/g, ' ').match(/[A-Za-z0-9]+/g) || []).length;
    return Math.max(1, Math.round(ko / 500 + en / 220));
}
function fmtBytes(n) {
    if (!n && n !== 0) return '';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
}
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function uid(prefix = 'c') { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function safeFileName(name) {
    const dot = name.lastIndexOf('.');
    const base = (dot > 0 ? name.slice(0, dot) : name).normalize('NFC').replace(/[^\w가-힣.-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'file';
    const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '') : '';
    return ext ? `${base}.${ext}` : base;
}
function getParam(name) { return new URLSearchParams(location.search).get(name); }
function storageGet(store, key) { try { return store.getItem(key); } catch (_) { return null; } }
function storageSet(store, key, val) { try { store.setItem(key, val); return true; } catch (_) { return false; } }
function storageDel(store, key) { try { store.removeItem(key); } catch (_) {} }

/* 날짜: createdAt(ISO) 우선, 없으면 기존 "2026. 8. 24." + "오전 01:22" 형식 파싱 */
function itemDate(item) {
    if (!item) return new Date(0);
    if (item.createdAt) { const d = new Date(item.createdAt); if (!isNaN(d)) return d; }
    const m = String(item.date || '').match(/(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})/);
    if (m) {
        let h = 0, mi = 0;
        const t = String(item.time || '').match(/(오전|오후|AM|PM)?\s*(\d{1,2}):(\d{2})/i);
        if (t) {
            h = +t[2]; mi = +t[3];
            if (/오후|PM/i.test(t[1] || '') && h < 12) h += 12;
            if (/오전|AM/i.test(t[1] || '') && h === 12) h = 0;
        }
        return new Date(+m[1], +m[2] - 1, +m[3], h, mi);
    }
    if (item.issuedDate) { const d = new Date(item.issuedDate); if (!isNaN(d)) return d; }
    return new Date(0);
}
function fmtDate(d, withTime = false) {
    if (!(d instanceof Date)) d = new Date(d);
    if (isNaN(d) || d.getTime() === 0) return '';
    const p = n => String(n).padStart(2, '0');
    const s = `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
    return withTime ? `${s} ${p(d.getHours())}:${p(d.getMinutes())}` : s;
}
function legacyDateFields(d = new Date()) {
    return {
        date: d.toLocaleDateString('ko-KR'),
        time: d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }),
    };
}

/* UTF-8 안전 Base64 */
function b64encodeUtf8(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
}
function b64decodeUtf8(b64) {
    const bin = atob(String(b64).replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
}
function fileToBase64(file) {
    return new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result).split(',')[1]);
        r.onerror = () => rej(r.error);
        r.readAsDataURL(file);
    });
}
function fileToDataURL(file) {
    return new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result));
        r.onerror = () => rej(r.error);
        r.readAsDataURL(file);
    });
}
/* 큰 이미지는 업로드 전에 리사이즈/압축 (gif·svg는 그대로) */
async function compressImage(dataURL, maxW = 1600, quality = 0.86) {
    if (/^data:image\/(gif|svg)/.test(dataURL)) return dataURL;
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = dataURL; });
    const approxBytes = dataURL.length * 0.75;
    if (img.naturalWidth <= maxW && approxBytes < 450 * 1024) return dataURL;
    const scale = Math.min(1, maxW / img.naturalWidth);
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext('2d');
    const isPng = /^data:image\/png/.test(dataURL);
    if (!isPng) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const out = isPng && approxBytes < 1.5 * 1024 * 1024 ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', quality);
    return out.length < dataURL.length ? out : dataURL;
}

/* ────────────────────────────────────────────
   3. 아이콘 (인라인 SVG)
──────────────────────────────────────────── */
const ICON_PATHS = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>',
    more: '<circle cx="12" cy="5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="19" r="1.3"/>',
    arrowLeft: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    arrowRight: '<path d="M5 12h14M12 5l7 7-7 7"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
    login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/>',
    paperclip: '<path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M17.9 17.9A10.4 10.4 0 0 1 12 19c-6.4 0-10-7-10-7a18.4 18.4 0 0 1 5.1-5.9M9.9 4.2A9.1 9.1 0 0 1 12 4c6.4 0 10 7 10 7a18.5 18.5 0 0 1-2.2 3.2M14.1 14.1a3 3 0 1 1-4.2-4.2M2 2l20 20"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.5 13 17 22l-5-3-5 3 1.5-9"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14Z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
    flask: '<path d="M9 3h6M10 3v6L4.5 19a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 9V3"/><path d="M7 15h10"/>',
    note: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M8 13h8M8 17h5"/>',
    sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/>',
    github: null,
};
function icon(name, cls = '') {
    if (name === 'github') {
        return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C6.5 2 2 6.5 2 12c0 4.4 2.9 8.2 6.8 9.5.5.1.7-.2.7-.5v-1.7c-2.8.6-3.4-1.3-3.4-1.3-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.3 1.1 2.9.8.1-.6.3-1.1.6-1.3-2.2-.3-4.6-1.1-4.6-4.9 0-1.1.4-2 1-2.7-.1-.3-.4-1.3.1-2.6 0 0 .8-.3 2.8 1 .8-.2 1.6-.3 2.5-.3s1.7.1 2.5.3c1.9-1.3 2.7-1 2.7-1 .5 1.4.2 2.4.1 2.6.6.7 1 1.6 1 2.7 0 3.8-2.3 4.7-4.6 4.9.4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 22 12c0-5.5-4.5-10-10-10Z"/></svg>`;
    }
    const p = ICON_PATHS[name] || '';
    return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

/* ────────────────────────────────────────────
   4. 테마
──────────────────────────────────────────── */
const Theme = {
    get() { return storageGet(localStorage, 'site:theme') || 'dark'; },
    apply(t) { document.documentElement.setAttribute('data-theme', t); },
    toggle() {
        const next = Theme.get() === 'dark' ? 'light' : 'dark';
        storageSet(localStorage, 'site:theme', next);
        Theme.apply(next);
        $$('[data-theme-icon]').forEach(el => { el.innerHTML = icon(next === 'dark' ? 'sun' : 'moon'); });
    },
};
Theme.apply(Theme.get());

/* ────────────────────────────────────────────
   5. 인증
──────────────────────────────────────────── */
const AUTH_KEY = 'site:auth';
const LEGACY_TOKEN_KEYS = ['gh_token_portfolio', 'gh_token_project', 'gh_token_article', 'gh_token_certificate', 'gh_token_study', 'gh_token_diary'];

const Auth = {
    session() {
        const raw = storageGet(sessionStorage, AUTH_KEY) || storageGet(localStorage, AUTH_KEY);
        if (!raw) return null;
        try { const s = JSON.parse(raw); return s && s.token ? s : null; } catch (_) { return null; }
    },
    isAdmin() { return !!Auth.session(); },
    token() { const s = Auth.session(); return s ? s.token : ''; },
    legacyToken() {
        for (const k of LEGACY_TOKEN_KEYS) { const t = storageGet(localStorage, k); if (t) return t; }
        return '';
    },
    /* 토큰 검증: ① 사용자 확인 ② 저장소 쓰기 권한 확인 */
    async verify(token) {
        token = (token || '').trim();
        if (!token) throw new Error('토큰을 입력해주세요.');
        if (!/^(gh[pousr]_|github_pat_)[A-Za-z0-9_]+$/.test(token)) throw new Error('GitHub 토큰 형식이 아닙니다. ghp_ 또는 github_pat_ 으로 시작해야 합니다.');
        let res;
        try {
            res = await fetch('https://api.github.com/user', { headers: ghHeaders(token) });
        } catch (_) { throw new Error('GitHub 서버에 연결할 수 없습니다. 네트워크를 확인해주세요.'); }
        if (res.status === 401) throw new Error('유효하지 않거나 만료된 토큰입니다.');
        if (!res.ok) throw new Error(`GitHub 인증 실패 (${res.status})`);
        const user = await res.json();
        const repoRes = await fetch(`https://api.github.com/repos/${SITE.owner}/${SITE.repo}`, { headers: ghHeaders(token) });
        if (!repoRes.ok) throw new Error(`${SITE.owner}/${SITE.repo} 저장소에 접근할 수 없는 토큰입니다. 권한(repo 또는 Contents: Read & write)을 확인해주세요.`);
        const repo = await repoRes.json();
        if (repo.permissions && repo.permissions.push === false) throw new Error(`@${user.login} 계정에는 이 저장소의 쓰기 권한이 없습니다.`);
        return { login: user.login, name: user.name || user.login, avatar: user.avatar_url || '' };
    },
    async login(token, remember) {
        const user = await Auth.verify(token);
        const session = { token: token.trim(), ...user, at: Date.now() };
        storageDel(localStorage, AUTH_KEY); storageDel(sessionStorage, AUTH_KEY);
        storageSet(remember ? localStorage : sessionStorage, AUTH_KEY, JSON.stringify(session));
        LEGACY_TOKEN_KEYS.forEach(k => storageDel(localStorage, k));
        return session;
    },
    logout() {
        storageDel(localStorage, AUTH_KEY); storageDel(sessionStorage, AUTH_KEY);
    },
    /* 관리자 전용 페이지 보호 */
    require() {
        if (Auth.isAdmin()) return true;
        location.replace('login.html?next=' + encodeURIComponent(location.pathname.split('/').pop() + location.search));
        return false;
    },
    loginUrl() {
        const here = (location.pathname.split('/').pop() || 'index.html') + location.search + location.hash;
        return 'login.html?next=' + encodeURIComponent(here);
    },
};

/* ────────────────────────────────────────────
   6. GitHub Contents API
──────────────────────────────────────────── */
function ghHeaders(token, extra = {}) {
    return { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...extra };
}
class GhError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

const GH = {
    url(path) { return `https://api.github.com/repos/${SITE.owner}/${SITE.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`; },
    async req(path, opts = {}) {
        const token = Auth.token();
        if (!token) throw new GhError('로그인이 필요합니다.', 401);
        const res = await fetch(opts.url || GH.url(path) + (opts.method ? '' : `?ref=${SITE.branch}&t=${Date.now()}`), {
            method: opts.method || 'GET',
            headers: ghHeaders(token, opts.raw ? { Accept: 'application/vnd.github.raw+json' } : (opts.body ? { 'Content-Type': 'application/json' } : {})),
            body: opts.body ? JSON.stringify(opts.body) : undefined,
        });
        if (res.status === 401) { Auth.logout(); throw new GhError('로그인이 만료되었습니다. 다시 로그인해주세요.', 401); }
        if (!res.ok) {
            let m = ''; try { m = (await res.json()).message; } catch (_) {}
            throw new GhError(m ? `GitHub: ${m}` : `GitHub 요청 실패 (${res.status})`, res.status);
        }
        return opts.raw ? res.text() : res.json();
    },
    /* 텍스트 파일 읽기 (1MB 초과 파일은 raw로 재요청) */
    async getText(path) {
        const meta = await GH.req(path);
        let text;
        if (meta.content && meta.encoding === 'base64') text = b64decodeUtf8(meta.content);
        else text = await GH.req(path, { raw: true });
        return { sha: meta.sha, text };
    },
    async putText(path, text, message, sha) {
        return GH.req(path, { method: 'PUT', body: { message, content: b64encodeUtf8(text), sha, branch: SITE.branch } });
    },
    async putBase64(path, base64, message) {
        return GH.req(path, { method: 'PUT', body: { message, content: base64, branch: SITE.branch } });
    },
    /* 같은 경로 파일 교체 (예: assets/files/cv.pdf) */
    async replaceBase64(path, base64, message) {
        let sha;
        try { sha = (await GH.req(path)).sha; } catch (e) { if (e.status !== 404) throw e; }
        return GH.req(path, { method: 'PUT', body: { message, content: base64, sha, branch: SITE.branch } });
    },
    /* 컬렉션(JSON 블록) 갱신 — 항상 저장소의 최신 파일을 기준으로 수정, 충돌 시 1회 재시도 */
    async updateCollection(colKey, mutate, message) {
        const col = COLLECTIONS[colKey];
        for (let attempt = 0; attempt < 2; attempt++) {
            const { sha, text } = await GH.getText(col.file);
            const items = Data.parseFromText(text, col) || [];
            const next = mutate(items.slice());
            const newText = Data.injectIntoText(text, col, next);
            try {
                await GH.putText(col.file, newText, message, sha);
                return next;
            } catch (e) {
                if (e.status === 409 && attempt === 0) continue;
                throw e;
            }
        }
    },
};

/* ────────────────────────────────────────────
   7. 데이터 (HTML 주석 내 JSON)
──────────────────────────────────────────── */
const mk = (col, which) => '__' + col.marker + '_DATA_' + which + '__';

const Data = {
    /* 현재 페이지의 주석 노드에서 읽기 */
    readInline(col) {
        const start = mk(col, 'START'), end = mk(col, 'END');
        const walker = document.createTreeWalker(document, NodeFilter.SHOW_COMMENT);
        let n;
        while ((n = walker.nextNode())) {
            const v = n.nodeValue;
            if (v.trimStart().startsWith(start)) {
                const body = v.slice(v.indexOf(start) + start.length, v.lastIndexOf(end));
                try { const arr = JSON.parse(body.trim() || '[]'); return Array.isArray(arr) ? arr : []; }
                catch (e) { console.error('데이터 파싱 오류', e); return []; }
            }
        }
        return [];
    },
    parseFromText(text, col) {
        const s = text.indexOf('<!--' + mk(col, 'START'));
        const e = text.indexOf(mk(col, 'END') + '-->');
        if (s === -1 || e === -1) return null;
        const body = text.slice(s + 4 + mk(col, 'START').length, e).trim();
        try { const arr = JSON.parse(body || '[]'); return Array.isArray(arr) ? arr : []; } catch (_) { return null; }
    },
    serialize(items) {
        // '<' '>' 를 이스케이프해 주석(-->) 조기 종료를 원천 차단
        return JSON.stringify(items).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
    },
    injectIntoText(text, col, items) {
        const startTok = '<!--' + mk(col, 'START');
        const endTok = mk(col, 'END') + '-->';
        const s = text.indexOf(startTok), e = text.indexOf(endTok);
        if (s === -1 || e === -1) throw new Error(`${col.file}에서 데이터 마커를 찾을 수 없습니다.`);
        return text.slice(0, s + startTok.length) + '\n' + Data.serialize(items) + '\n' + text.slice(e);
    },
    /* 다른 페이지(같은 사이트)의 데이터 가져오기 */
    async fetchCollection(colKey) {
        const col = COLLECTIONS[colKey];
        try {
            const res = await fetch(`${col.file}?t=${Date.now()}`, { cache: 'no-store' });
            if (!res.ok) return [];
            return Pending.apply(colKey, Data.parseFromText(await res.text(), col) || []);
        } catch (_) { return []; }
    },
    load(colKey) { return Pending.apply(colKey, Data.readInline(COLLECTIONS[colKey])); },
    sort(items, order = 'new') {
        const s = items.slice().sort((a, b) => itemDate(b) - itemDate(a));
        return order === 'old' ? s.reverse() : s;
    },
    cat(colKey, item) {
        const col = COLLECTIONS[colKey];
        if (!col.catField) return null;
        let c = item[col.catField];
        if (col.aliases && col.aliases[c]) c = col.aliases[c];
        return col.categories[c] ? c : col.defaultCat;
    },
    catInfo(colKey, item) {
        const c = Data.cat(colKey, item);
        return c ? { key: c, ...COLLECTIONS[colKey].categories[c] } : null;
    },
};

/* ────────────────────────────────────────────
   8. 배포 대기 캐시
   GitHub Pages는 커밋 후 반영까지 1~2분이 걸리므로,
   방금 작성·수정·삭제한 내용을 브라우저에 잠시 보관해 즉시 보여준다.
──────────────────────────────────────────── */
const PENDING_KEY = 'site:pending';
const PENDING_TTL = 15 * 60 * 1000;
const Pending = {
    all() { try { return JSON.parse(storageGet(localStorage, PENDING_KEY) || '{}'); } catch (_) { return {}; } },
    save(all) { storageSet(localStorage, PENDING_KEY, JSON.stringify(all)); },
    bucket(all, colKey) { return all[colKey] || (all[colKey] = { upserts: {}, deletes: {} }); },
    upsert(colKey, item) {
        const all = Pending.all(); const b = Pending.bucket(all, colKey);
        delete b.deletes[item.id];
        b.upserts[item.id] = { item, at: Date.now() };
        if (!Pending.save(all) && item) { /* 용량 초과 시 본문 없이라도 저장 */ }
    },
    remove(colKey, id) {
        const all = Pending.all(); const b = Pending.bucket(all, colKey);
        delete b.upserts[id];
        b.deletes[id] = { at: Date.now() };
        Pending.save(all);
    },
    apply(colKey, live) {
        const all = Pending.all(); const b = all[colKey];
        if (!b) return live;
        const now = Date.now();
        let list = live.slice();
        let changed = false;
        for (const [id, u] of Object.entries(b.upserts)) {
            const cur = list.find(x => String(x.id) === String(id));
            const reflected = cur && (cur.updatedAt || '') >= (u.item.updatedAt || '');
            if (reflected || now - u.at > PENDING_TTL) { delete b.upserts[id]; changed = true; continue; }
            const item = { ...u.item, _pending: true };
            list = cur ? list.map(x => (String(x.id) === String(id) ? item : x)) : [item, ...list];
        }
        for (const [id, d] of Object.entries(b.deletes)) {
            const exists = list.some(x => String(x.id) === String(id));
            if (!exists || now - d.at > PENDING_TTL) { delete b.deletes[id]; changed = true; continue; }
            list = list.filter(x => String(x.id) !== String(id));
        }
        if (changed) Pending.save(all);
        return list;
    },
    count() {
        const all = Pending.all(); let n = 0;
        for (const b of Object.values(all)) n += Object.keys(b.upserts || {}).length + Object.keys(b.deletes || {}).length;
        return n;
    },
    /* 업로드 직후 아직 배포되지 않은 상대경로 이미지 → raw 경로로 임시 표시 */
    /* 자기 사이트 절대 URL(https://gansaw.github.io/website/...)은 상대경로로 → 로컬 미리보기·도메인 변경에도 동작 */
    local(u) {
        const m = String(u || '').match(new RegExp('^https?://' + SITE.owner + '\\.github\\.io/' + SITE.repo + '/(.+)$', 'i'));
        return m ? m[1] : u;
    },
    rawPath(p) {
        p = Pending.local(p);
        return /^assets\/(uploads|files|certificates)\//.test(p || '') ? `https://raw.githubusercontent.com/${SITE.owner}/${SITE.repo}/${SITE.branch}/${p}` : p;
    },
    rawify(html) {
        return String(html || '').replace(/(src|href)="(assets\/(?:uploads|files|certificates)\/[^"]+)"/g,
            (_, a, p) => `${a}="https://raw.githubusercontent.com/${SITE.owner}/${SITE.repo}/${SITE.branch}/${p}"`);
    },
};

/* ────────────────────────────────────────────
   9. 토스트 & 다이얼로그
──────────────────────────────────────────── */
function toast(message, type = 'success', ms) {
    let stack = $('.toast-stack');
    if (!stack) { stack = document.createElement('div'); stack.className = 'toast-stack'; stack.setAttribute('role', 'status'); document.body.appendChild(stack); }
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `<span class="t-icon">${icon(type === 'error' ? 'alert' : type === 'info' ? 'info' : 'check')}</span><span>${esc(message)}</span>`;
    stack.appendChild(el);
    setTimeout(() => { el.classList.add('leaving'); setTimeout(() => el.remove(), 220); }, ms || (type === 'error' ? 4500 : 2800));
}
/* 페이지 이동 후 보여줄 토스트 */
function flash(message, type = 'success') { storageSet(sessionStorage, 'site:flash', JSON.stringify({ message, type })); }
function showFlash() {
    const raw = storageGet(sessionStorage, 'site:flash');
    if (!raw) return;
    storageDel(sessionStorage, 'site:flash');
    try { const f = JSON.parse(raw); setTimeout(() => toast(f.message, f.type), 250); } catch (_) {}
}

function confirmDialog({ title, message, confirmText = '확인', cancelText = '취소', danger = false, emoji }) {
    return new Promise(resolve => {
        const ov = document.createElement('div');
        ov.className = 'overlay';
        ov.innerHTML = `
          <div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t">
            <div class="dialog-icon ${danger ? 'tone-red' : 'tone-blue'}">${emoji || icon(danger ? 'trash' : 'info')}</div>
            <h3 id="dlg-t">${esc(title)}</h3>
            <p>${message}</p>
            <div class="dialog-actions">
              <button class="btn btn-ghost" data-act="no">${esc(cancelText)}</button>
              <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="yes">${esc(confirmText)}</button>
            </div>
          </div>`;
        document.body.appendChild(ov);
        requestAnimationFrame(() => ov.classList.add('open'));
        const done = v => { ov.classList.remove('open'); setTimeout(() => ov.remove(), 200); document.removeEventListener('keydown', onKey); resolve(v); };
        const onKey = e => { if (e.key === 'Escape') done(false); if (e.key === 'Enter') done(true); };
        document.addEventListener('keydown', onKey);
        ov.addEventListener('click', e => {
            if (e.target === ov) return done(false);
            const a = e.target.closest('[data-act]');
            if (a) done(a.dataset.act === 'yes');
        });
        setTimeout(() => $('[data-act="yes"]', ov).focus(), 50);
    });
}

/* 공용 오버레이 열고 닫기 */
function openOverlay(el) { el.classList.add('open'); document.body.style.overflow = 'hidden'; }
function closeOverlay(el) { el.classList.remove('open'); document.body.style.overflow = ''; }

/* 드롭다운 메뉴 공통 처리 */
document.addEventListener('click', e => {
    const trigger = e.target.closest('[data-dropdown]');
    $$('.dropdown.open').forEach(d => {
        if (!trigger || d !== document.getElementById(trigger.dataset.dropdown)) {
            d.classList.remove('open');
            const t = $(`[data-dropdown="${d.id}"]`); if (t) t.setAttribute('aria-expanded', 'false');
        }
    });
    if (trigger) {
        e.preventDefault(); e.stopPropagation();
        const dd = document.getElementById(trigger.dataset.dropdown);
        const open = !dd.classList.contains('open');
        dd.classList.toggle('open', open);
        trigger.setAttribute('aria-expanded', String(open));
    }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') $$('.dropdown.open').forEach(d => d.classList.remove('open')); });

/* 로고 (CHJ 이니셜) */
let logoSeq = 0;
function logoSvg(size = 34) {
    const id = 'lg' + (++logoSeq);
    return `<svg class="brand-logo" width="${size}" height="${size}" viewBox="0 0 40 40" role="img" aria-label="CHJ">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1e40af"/><stop offset=".6" stop-color="#3b82f6"/><stop offset="1" stop-color="#38bdf8"/></linearGradient></defs>
      <rect width="40" height="40" rx="11" fill="url(#${id})"/>
      <text x="20" y="25.2" text-anchor="middle" font-family="inherit" font-weight="800" font-size="13.5" letter-spacing="-.4" fill="#fff">CHJ</text></svg>`;
}
/* 파비콘 (모든 페이지 공통) */
(function addFavicon() {
    if (document.querySelector('link[rel="icon"]')) return;
    const l = document.createElement('link');
    l.rel = 'icon'; l.type = 'image/svg+xml'; l.href = 'assets/img/logo.svg';
    document.head.appendChild(l);
})();

/* ────────────────────────────────────────────
   10. 헤더 / 푸터
──────────────────────────────────────────── */
function renderHeader() {
    const mount = $('#site-header');
    if (!mount) return;
    const page = document.body.dataset.page || '';
    const s = Auth.session();
    const links = NAV.map(n => `<a href="${n.href}" class="nav-link ${n.page === page ? 'active' : ''}" ${n.page === page ? 'aria-current="page"' : ''}>${n.label}</a>`).join('');
    const writeType = COLLECTIONS[page] ? page : page === 'cv' ? 'certificate' : 'writing';
    const userArea = s ? `
        <a href="write.html?type=${writeType}" class="btn btn-primary btn-sm">${icon('pen')}<span class="nav-write-label">글쓰기</span></a>
        <div class="user-menu">
          <button class="avatar-btn" data-dropdown="user-dd" aria-haspopup="menu" aria-expanded="false" aria-label="계정 메뉴">
            <img class="avatar" src="${esc(s.avatar || SITE.avatar)}" alt="" onerror="this.src='${SITE.avatar}'">
            <span class="name">${esc(s.login)}</span>
          </button>
          <div class="dropdown" id="user-dd" role="menu">
            <div class="dropdown-head">
              <img class="avatar avatar-lg" src="${esc(s.avatar || SITE.avatar)}" alt="" onerror="this.src='${SITE.avatar}'">
              <div><strong>${esc(s.name)}</strong><span>@${esc(s.login)}</span> <span class="badge-admin">ADMIN</span></div>
            </div>
            <div class="dropdown-label">새로 작성</div>
            <a class="dropdown-item" role="menuitem" href="write.html?type=research">${icon('flask')}연구 · 프로젝트</a>
            <a class="dropdown-item" role="menuitem" href="write.html?type=publication">${icon('file')}논문 · 발표</a>
            <a class="dropdown-item" role="menuitem" href="write.html?type=writing">${icon('note')}글 (리뷰·인사이트·노트)</a>
            <a class="dropdown-item" role="menuitem" href="write.html?type=certificate">${icon('award')}수료증</a>
            <div class="dropdown-sep"></div>
            <a class="dropdown-item" role="menuitem" href="https://github.com/${SITE.owner}/${SITE.repo}/commits/${SITE.branch}" target="_blank" rel="noopener">${icon('github')}커밋 기록 보기</a>
            <button class="dropdown-item danger" role="menuitem" data-logout>${icon('logout')}로그아웃</button>
          </div>
        </div>` : `<a href="${Auth.loginUrl()}" class="btn btn-ghost btn-sm" ${page === 'login' ? 'hidden' : ''}>${icon('login')}로그인</a>`;

    const pend = s ? Pending.count() : 0;
    mount.outerHTML = `
      ${pend ? `<div class="deploy-banner">${icon('clock')}<span>방금 반영한 변경사항 ${pend}건이 배포 중입니다. GitHub Pages 반영까지 보통 1~2분 걸리며, 그동안 이 브라우저에서 먼저 보여드립니다.</span></div>` : ''}
      <header class="site-header">
        <div class="container nav-inner">
          <a class="brand" href="index.html" aria-label="HoJin Choi 홈">${logoSvg(34)}<span>HoJin Choi</span></a>
          <nav class="nav-links" id="nav-links" aria-label="주 메뉴">${links}</nav>
          <div class="nav-actions">
            <button class="icon-btn" data-theme-toggle aria-label="테마 전환" title="테마 전환"><span data-theme-icon>${icon(Theme.get() === 'dark' ? 'sun' : 'moon')}</span></button>
            ${userArea}
            <button class="icon-btn nav-toggle" aria-label="메뉴 열기" aria-controls="nav-links" aria-expanded="false">${icon('menu')}</button>
          </div>
        </div>
      </header>`;

    $('[data-theme-toggle]').addEventListener('click', Theme.toggle);
    const tg = $('.nav-toggle');
    tg.addEventListener('click', () => { const o = $('#nav-links').classList.toggle('open'); tg.setAttribute('aria-expanded', String(o)); });
    const lo = $('[data-logout]');
    if (lo) lo.addEventListener('click', async () => {
        const ok = await confirmDialog({ title: '로그아웃할까요?', message: '이 브라우저에 저장된 로그인 정보가 삭제됩니다.', confirmText: '로그아웃', emoji: icon('logout') });
        if (!ok) return;
        Auth.logout();
        flash('로그아웃되었습니다.', 'info');
        location.reload();
    });
}

function renderFooter() {
    const mount = $('#site-footer');
    if (!mount) return;
    mount.outerHTML = `
      <footer class="site-footer">
        <div class="container footer-inner">
          <div>© ${new Date().getFullYear()} ${SITE.author}. All rights reserved.</div>
          <div class="footer-links">
            <a href="research.html">Research</a><a href="publications.html">Publications</a><a href="writing.html">Writing</a><a href="cv.html">CV</a>
            <a href="${SITE.github}" target="_blank" rel="noopener">GitHub</a>
          </div>
        </div>
      </footer>`;
}

/* 스크롤 진입 애니메이션 */
function initReveal() {
    const els = $$('.reveal');
    if (!('IntersectionObserver' in window)) { els.forEach(e => e.classList.add('in')); return; }
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .08, rootMargin: '0px 0px -40px 0px' });
    els.forEach(e => io.observe(e));
}

/* 배포 대기 배너 갱신 (다른 페이지 데이터를 불러와 반영 여부를 확인한 뒤 호출) */
function refreshBanner() {
    const b = $('.deploy-banner');
    if (b && Pending.count() === 0) b.remove();
}

/* 공통 초기화 */
function boot() {
    renderHeader();
    renderFooter();
    showFlash();
    initReveal();
}

window.App = {
    SITE, COLLECTIONS, Auth, GH, Data, Pending, Theme,
    $, $$, esc, stripHtml, readingMinutes, fmtBytes, fmtDate, itemDate, legacyDateFields, debounce, uid, safeFileName, getParam,
    b64encodeUtf8, fileToBase64, fileToDataURL, compressImage, icon, toast, flash, confirmDialog, openOverlay, closeOverlay,
    boot, initReveal, refreshBanner, logoSvg, storageGet, storageSet, storageDel,
};
})();
