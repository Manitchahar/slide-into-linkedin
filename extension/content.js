// LinkedIn Auto-Reply (demo) — content script.
// Watches comments on YOUR OWN post pages and replies to each new one.
// Everything runs in this tab: no backend, no cookie access, no remote code.
//
// The comment-box typing and submit approach (setEditorText, submit button search)
// is adapted from LinkedIn Engage v1.36.30 by Lucas Santana, MIT License.
// https://github.com/LucasSantana-Dev/linkedin-engage

(() => {
  if (window.__larInjected) return;
  window.__larInjected = true;

  // ---------- config & state ----------
  const DEFAULTS = {
    enabled: false,        // master switch
    dryRun: false,         // true = highlight + log only, never post
    approval: false,       // true = ask in-page before each reply
    template: 'Hey {first}, thanks!',
    myName: '',            // blank = auto-detect
    myProfile: '',         // your profile URL; blank = auto-detect
    refreshSec: 30,        // reload the post page this often to pick up new comments (0 = never)
    maxPerHour: 20,
    minDelaySec: 3,
    maxDelaySec: 7,
    sortRecent: true       // switch the comment sort to "Most recent"
  };
  let cfg = { ...DEFAULTS };
  let state = { replied: {}, log: [], sent: [] }; // replied: id -> {t, status, who}
  const CFG_KEY = 'lar_cfg';
  const STATE_KEY = 'lar_state';
  const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  const norm = s => (s || '').replace(/\s+/g, ' ').trim();
  const txt = el => (el ? norm(el.innerText || el.textContent) : '');

  function loadAll() {
    return new Promise(res => {
      if (!hasChrome) return res();
      chrome.storage.local.get([CFG_KEY, STATE_KEY], d => {
        cfg = { ...DEFAULTS, ...(d[CFG_KEY] || {}) };
        state = { replied: {}, log: [], sent: [], ...(d[STATE_KEY] || {}) };
        res();
      });
    });
  }
  function saveState() {
    state.log = state.log.slice(-50);
    const hourAgo = Date.now() - 3600e3;
    state.sent = state.sent.filter(t => t > hourAgo);
    if (hasChrome) chrome.storage.local.set({ [STATE_KEY]: state });
  }
  function logLine(kind, who, text) {
    state.log.push({ t: Date.now(), kind, who, text });
    saveState();
  }

  // ---------- selectors (LinkedIn changes these often; several fallbacks each) ----------
  const COMMENT_SEL = [
    'article.comments-comment-entity',
    'article.comments-comment-item',
    '.comments-comment-entity',
    '.comments-comment-item',
    'article[data-id*="urn:li:comment"]',
    '[data-id^="urn:li:comment"]',
    '[componentkey^="CommentComponentReference"]'   // 2026 LinkedIn UI (hashed classes)
  ].join(', ');
  const EDITOR_SEL = [
    'div[role="textbox"][contenteditable="true"]',
    'div.ql-editor[contenteditable="true"]',
    '[contenteditable="true"][aria-label*="comment" i]',
    '[contenteditable="true"][aria-label*="reply" i]'
  ].join(', ');
  const POST_SEL = '[data-urn*="urn:li:activity"], [data-id*="urn:li:activity"], .feed-shared-update-v2';
  const ACTOR_SEL = '.update-components-actor__title, .update-components-actor__name, .feed-shared-actor__name';
  const NAME_SEL = [
    '.comments-comment-meta__description-title',
    '.comments-post-meta__name-text',
    '[class*="comment-meta"] [class*="title"]',
    '[class*="post-meta__name"]'
  ].join(', ');
  const BODY_SEL = [
    '.comments-comment-item__main-content',
    '[class*="comment-item__main-content"]',
    '.comments-comment-entity__content',
    '.update-components-text'
  ].join(', ');

  // nodes inside `c` that belong to c itself, not to a nested reply
  function own(c, sel) {
    return [...c.querySelectorAll(sel)].filter(n => {
      const owner = n.closest(COMMENT_SEL);
      return !owner || owner === c;
    });
  }

  function cleanName(s) {
    s = norm(s).split(/\n|•|·/)[0];
    s = s.replace(/^view\s+/i, '').replace(/[’']s?\s+profile.*$/i, '');
    s = s.replace(/verified profile/ig, '').replace(/^[^\p{L}]+/u, '');
    s = s.replace(/\((he|she|they)[^)]*\)/ig, '');
    s = s.replace(/\b(1st|2nd|3rd\+?|Author|Verified)\b/g, '');
    s = norm(s);
    // visually-hidden + visible copies give "Jane DoeJane Doe"
    const h = s.length / 2;
    if (s.length % 2 === 0 && s.slice(0, h) === s.slice(h)) s = s.slice(0, h);
    return norm(s);
  }
  function firstName(full) {
    const skip = /^(dr|mr|mrs|ms|prof|er|ca|adv)\.?$/i;
    for (const tok of cleanName(full).split(' ')) {
      const t = tok.replace(/[^\p{L}\-']/gu, '');
      if (t.length >= 2 && !skip.test(t)) return t.charAt(0).toUpperCase() + t.slice(1);
    }
    return 'there';
  }

  const slugOf = href => { const m = (href || '').match(/\/in\/([^/?#]+)/); return m ? decodeURIComponent(m[1]).toLowerCase() : ''; };
  // Your own profile link: the left-rail card ("Profile viewers") or the nav "Me" menu.
  function detectMySlug() {
    if (cfg.myProfile) return slugOf(cfg.myProfile) || cfg.myProfile.toLowerCase();
    for (const a of document.querySelectorAll('a[href*="/in/"]')) {
      if (a.closest(COMMENT_SEL)) continue;
      let p = a.parentElement;
      for (let i = 0; i < 8 && p; i++, p = p.parentElement) {
        const t = p.textContent || '';
        if (t.length < 2000 && /profile viewers|post impressions/i.test(t)) return slugOf(a.getAttribute('href'));
      }
    }
    return '';
  }
  function detectMyName() {
    if (cfg.myName) return cleanName(cfg.myName);
    const slug = detectMySlug();
    if (slug) {
      const a = [...document.querySelectorAll('a[href*="/in/"]')].find(x => slugOf(x.getAttribute('href')) === slug && /^view .+ profile$/i.test(x.getAttribute('aria-label') || ''));
      if (a) return cleanName(a.getAttribute('aria-label'));
      const b = [...document.querySelectorAll('a[href*="/in/"]')].find(x => slugOf(x.getAttribute('href')) === slug && txt(x));
      if (b) return cleanName((b.innerText || b.textContent).split('\n')[0]);
    }
    const img = document.querySelector('img.global-nav__me-photo, .global-nav__me img, img[class*="global-nav__me"]');
    if (img) {
      const alt = norm(img.getAttribute('alt')).replace(/^photo of\s+/i, '');
      if (alt.length > 1) return cleanName(alt);
    }
    const a = document.querySelector('.feed-identity-module__actor-meta a, .profile-card-name');
    return a ? cleanName(txt(a)) : '';
  }
  function sameName(a, b) {
    a = cleanName(a).toLowerCase(); b = cleanName(b).toLowerCase();
    if (!a || !b) return false;
    return a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a)));
  }

  function hasAuthorBadge(c) {
    return own(c, 'span, div, p').some(n => n.children.length === 0 && /^(•\s*)?(Author|You)$/.test(norm(n.textContent)));
  }
  function isMine(c, author, me) {
    if (hasAuthorBadge(c)) return true;
    if (me.slug && own(c, 'a[href*="/in/"]').slice(0, 2).some(a => slugOf(a.getAttribute('href')) === me.slug)) return true;
    return !!(me.name && author && sameName(author, me.name));
  }
  // true for buttons that belong to an open comment/reply box (its submit, emoji, photo...)
  function inEditorBox(b) {
    let p = b.parentElement;
    for (let i = 0; i < 4 && p; i++, p = p.parentElement) if (p.querySelector('[contenteditable="true"]')) return true;
    return false;
  }

  function isReplyButton(b) {
    if (b.closest('form, [class*="comment-box"]') || inEditorBox(b)) return false; // a reply box's own submit button
    const l = b.getAttribute('aria-label') || '';
    return /^reply(\s+to\b|$)/i.test(l) || txt(b) === 'Reply';
  }
  function ownReplyButton(c) {
    return own(c, 'button').find(isReplyButton) || null;
  }

  function authorOf(c, btn) {
    const l = (btn && btn.getAttribute('aria-label')) || '';
    const m = l.match(/^reply to\s+(.+?)[’']s?\s+comment/i);
    if (m) return cleanName(m[1]);
    for (const b of own(c, 'button')) {   // 2026 UI: "View more options for Jane Doe’s comment."
      const mm = (b.getAttribute('aria-label') || '').match(/options for\s+(.+?)[’']s?\s+comment/i);
      if (mm) return cleanName(mm[1]);
    }
    const n = own(c, NAME_SEL)[0];
    if (n && txt(n)) return cleanName(txt(n));
    const a = own(c, 'a[href*="/in/"]').find(x => cleanName(txt(x)).length > 1);
    return a ? cleanName(txt(a)) : '';
  }

  function hash(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }
  function commentId(c, author) {
    const d = c.getAttribute('data-id') || c.getAttribute('data-urn') || c.getAttribute('componentkey') || '';
    const m = d.match(/urn:li:comment:\([^)]*\)/);
    if (m) return m[0];
    if (/comment/i.test(d)) return d;
    const body = txt(own(c, BODY_SEL)[0]).slice(0, 120);
    return 'h:' + hash(author + '|' + body);
  }

  function render(tpl, author) {
    return tpl.replace(/\{first\}/g, firstName(author)).replace(/\{name\}/g, cleanName(author));
  }

  // did I already reply under this comment? (survives cleared history / other devices)
  function iAlreadyReplied(c, author, me, mineList) {
    const nested = [...c.querySelectorAll(COMMENT_SEL)].filter(n => n !== c);
    for (const r of nested) {
      if (isMine(r, authorOf(r, null), me)) return true;
    }
    // replies can render as flat siblings: look for any comment of mine with this reply text
    const expected = norm(render(cfg.template, author)).toLowerCase();
    if (expected.length > 6 && mineList.some(m => m !== c && txt(m).toLowerCase().includes(expected))) return true;
    // a later comment of mine that tags or names them (e.g. "Priya Shah 🙂" after Priya commented) counts as a reply
    const full = cleanName(author).toLowerCase();
    const theirSlug = slugOf((own(c, 'a[href*="/in/"]')[0] || { getAttribute: () => '' }).getAttribute('href'));
    if (full.split(' ').length > 1 && mineList.some(m => m !== c && (
      txt(own(m, BODY_SEL)[0] || m).toLowerCase().includes(full) ||
      (theirSlug && own(m, 'a[href*="/in/"]').slice(2).some(a => slugOf(a.getAttribute('href')) === theirSlug))
    ))) return true;
    return expected.length > 6 && txt(c).toLowerCase().includes(expected) &&
      !txt(own(c, BODY_SEL)[0]).toLowerCase().includes(expected);
  }

  function postIsMine(c, me) {
    const post = c.closest(POST_SEL);
    if (post) {
      const actor = post.querySelector(ACTOR_SEL);
      if (actor && me.name) return sameName(txt(actor), me.name);
      const a = [...post.querySelectorAll('a[href*="/in/"]')].find(x => !x.closest(COMMENT_SEL));
      if (a && me.slug) return slugOf(a.getAttribute('href')) === me.slug;
      return true;
    }
    // 2026 UI: no post wrapper. On a single-post page, the first profile or company link after the left rail is the poster.
    if (!me.slug || !/^\/(feed\/update|posts)\//.test(location.pathname)) return true;
    // A comment badged "Author" that isn't mine means someone else wrote the post (e.g. a repost of a company page).
    for (const x of document.querySelectorAll(COMMENT_SEL)) {
      if (x.parentElement && x.parentElement.closest(COMMENT_SEL)) continue;
      if (!hasAuthorBadge(x)) continue;
      const l = own(x, 'a[href*="/in/"], a[href*="/company/"]')[0];
      if (l && slugOf(l.getAttribute('href')) !== me.slug) return false;
    }
    const poster = [...document.querySelectorAll('a[href*="/in/"], a[href*="/company/"]')]
      .find(x => !x.closest(COMMENT_SEL) && !x.closest('header, nav, #lar-panel') && !inLeftRail(x));
    if (!poster) return false; // can't tell whose post it is: stay quiet
    return slugOf(poster.getAttribute('href')) === me.slug;
  }
  function inLeftRail(x) {
    let p = x.parentElement;
    for (let i = 0; i < 14 && p; i++, p = p.parentElement) {
      const t = p.textContent || '';
      if (t.length > 3000) return false;
      if (p.querySelector(COMMENT_SEL)) return false; // reached the post itself
      if (/profile viewers|post impressions/i.test(t)) return true;
    }
    return false;
  }

  // 2026 UI renders thread replies as flat siblings; the only tell is that their avatar sits further right.
  function avatarLeft(c) {
    const img = own(c, 'img')[0];
    return img ? img.getBoundingClientRect().left : 0;
  }
  function isIndented(c, baseLeft) {
    const l = avatarLeft(c);
    return isFinite(baseLeft) && l > 0 && l - baseLeft > 16;
  }

  function pageAllowed() {
    const p = location.pathname;
    return /^\/feed\/update\//.test(p) || /^\/posts\//.test(p) || /\/recent-activity\//.test(p);
  }

  // ---------- collect candidates ----------
  function collect() {
    const myName = detectMyName();
    const me = { name: myName, slug: detectMySlug() };
    const seen = new Set();
    const out = [];
    const stats = { comments: 0, mine: 0, nested: 0, done: 0, otherPost: 0, noButton: 0 };
    let containers = [...document.querySelectorAll(COMMENT_SEL)];
    if (!containers.length) {
      // fallback: anchor on Reply buttons when LinkedIn renames classes
      containers = [...document.querySelectorAll('button')].filter(isReplyButton).map(b => {
        let p = b.parentElement;
        for (let i = 0; i < 10 && p; i++, p = p.parentElement) if (p.querySelector('a[href*="/in/"]')) return p;
        return null;
      }).filter(Boolean);
    }
    const mineList = containers.filter(x => isMine(x, authorOf(x, null), me));
    const baseLeft = Math.min(...containers.map(avatarLeft).filter(x => x > 0), Infinity);
    for (const c of containers) {
      if (seen.has(c)) continue;
      seen.add(c);
      const parent = c.parentElement && c.parentElement.closest(COMMENT_SEL);
      if (parent || isIndented(c, baseLeft)) { stats.nested++; continue; }          // only top-level comments
      stats.comments++;
      const btn = ownReplyButton(c);
      if (!btn) { stats.noButton++; continue; }
      const author = authorOf(c, btn);
      if (!author) { stats.noButton++; continue; }
      if (isMine(c, author, me)) { stats.mine++; continue; }
      if (!postIsMine(c, me)) { stats.otherPost++; continue; }
      const id = commentId(c, author);
      if (state.replied[id] || c.dataset.larState) { stats.done++; continue; }
      if (iAlreadyReplied(c, author, me, mineList)) {
        state.replied[id] = { t: Date.now(), status: 'already', who: author };
        stats.done++; continue;
      }
      out.push({ c, btn, author, id });
    }
    return { items: out, stats, myName, mySlug: me.slug };
  }

  // ---------- typing & submitting (adapted from LinkedIn Engage, MIT) ----------
  function setEditorText(editor, text) {
    editor.focus();
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(editor);
    sel.removeAllRanges();
    sel.addRange(range);
    let inserted = false;
    try { inserted = document.execCommand && document.execCommand('insertText', false, text); } catch (e) {}
    if (!inserted || norm(editor.innerText || editor.textContent) !== norm(text)) {
      while (editor.firstChild) editor.removeChild(editor.firstChild);
      const p = document.createElement('p');
      p.textContent = text;
      editor.appendChild(p);
    }
    for (const t of ['input', 'change']) {
      editor.dispatchEvent(new InputEvent(t, { bubbles: true, inputType: 'insertText', data: text }));
    }
    for (const t of ['keydown', 'keyup']) {
      editor.dispatchEvent(new KeyboardEvent(t, { bubbles: true, key: 'a', keyCode: 65, which: 65 }));
    }
  }

  const SUBMIT_WORDS = ['reply', 'post', 'comment', 'submit'];
  function looksLikeSubmit(b) {
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') return false;
    const cls = typeof b.className === 'string' ? b.className : '';
    const l = (b.getAttribute('aria-label') || '').toLowerCase();
    const t = txt(b).toLowerCase();
    if (/^reply to\b/.test(l)) return false;
    if (l === 'reply' && !t) return false; // a comment's own Reply opener, not a submit
    return cls.includes('submit-button') || b.type === 'submit' && !!b.closest('form') ||
      SUBMIT_WORDS.includes(t) || SUBMIT_WORDS.includes(l) || l === 'post comment' || l === 'post reply';
  }
  async function findSubmit(editor, clicked, text) {
    for (let attempt = 0; attempt < 10; attempt++) {
      let p = editor.parentElement;
      for (let d = 0; d < 7 && p; d++, p = p.parentElement) {
        const btns = [...p.querySelectorAll('button')].filter(x => x !== clicked && looksLikeSubmit(x));
        const b = btns.find(x => SUBMIT_WORDS.includes(txt(x).toLowerCase())) || btns[0];
        if (b) return b;
      }
      await sleep(300);
      editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    }
    return null;
  }

  async function postReply(c, btn, text) {
    btn.scrollIntoView({ block: 'center', behavior: 'smooth' });
    await sleep(500);
    const before = new Set(document.querySelectorAll(EDITOR_SEL));
    btn.click();
    let editor = null;
    for (let i = 0; i < 24 && !editor; i++) {
      await sleep(250);
      const all = [...document.querySelectorAll(EDITOR_SEL)];
      editor = all.find(e => c.contains(e) && !before.has(e)) ||
        all.find(e => !before.has(e) && c.nextElementSibling && c.nextElementSibling.contains(e)) ||
        all.find(e => c.contains(e)) ||
        all.find(e => !before.has(e)) || null;      // 2026 UI: reply box renders outside the comment
      if (!editor && i === 10) btn.click();
    }
    if (!editor) return 'no-editor';
    setEditorText(editor, text);
    await sleep(700);
    const submit = await findSubmit(editor, btn, text);
    if (!submit) return 'no-submit';
    submit.click();
    for (let i = 0; i < 16; i++) {
      await sleep(500);
      if (!editor.isConnected || txt(editor) === '') return 'posted';
    }
    return 'submitted';
  }

  // ---------- in-page panel ----------
  let panel = null;
  let shadow = null;
  function ensurePanel() {
    if (panel && panel.isConnected) return;
    panel = document.createElement('div');
    panel.id = 'lar-panel';
    panel.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647;';
    shadow = panel.attachShadow ? panel.attachShadow({ mode: 'open' }) : panel;
    // Built with DOM calls, not innerHTML: LinkedIn's Trusted Types policy strips markup set via innerHTML.
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
    const style = el('style');
    style.textContent = [
      '.box{font:13px/1.4 -apple-system,Segoe UI,Roboto,sans-serif;background:#111;color:#fff;border-radius:10px;padding:10px 12px;min-width:230px;max-width:320px;box-shadow:0 6px 24px rgba(0,0,0,.3)}',
      '.row{display:flex;align-items:center;gap:8px}',
      '.dot{width:8px;height:8px;border-radius:50%;background:#777}',
      '.on .dot{background:#2ecc71}',
      '.t{font-weight:600}',
      '.s{opacity:.8;margin-top:4px}',
      '.ask{margin-top:8px;padding-top:8px;border-top:1px solid #333;display:none}',
      '.ask.show{display:block}',
      'button{font:inherit;border:0;border-radius:6px;padding:4px 10px;margin:6px 6px 0 0;cursor:pointer}',
      '.ok{background:#2ecc71;color:#000}.no{background:#444;color:#fff}'
    ].join('\n');
    const box = el('div', 'box');
    const row = el('div', 'row');
    row.append(el('span', 'dot'), el('span', 't', 'Auto-reply'));
    const line = el('div', 's'); line.id = 's';
    const ask = el('div', 'ask'); ask.id = 'ask';
    const q = el('div'); q.id = 'q';
    const ok = el('button', 'ok', 'Send'); ok.id = 'ok';
    const no = el('button', 'no', 'Skip'); no.id = 'no';
    ask.append(q, ok, no);
    box.append(row, line, ask);
    shadow.append(style, box);
    document.documentElement.appendChild(panel);
  }
  function status(line) {
    ensurePanel();
    shadow.querySelector('.box').classList.toggle('on', !!cfg.enabled);
    shadow.querySelector('.t').textContent = 'Auto-reply: ' + (cfg.enabled ? (cfg.dryRun ? 'DRY RUN' : 'ON') : 'OFF');
    shadow.querySelector('#s').textContent = line;
    const n = Object.values(state.replied).filter(r => r.status === 'replied').length;
    if (hasChrome) {
      try { chrome.runtime.sendMessage({ type: 'lar-badge', on: cfg.enabled, text: cfg.enabled ? String(n || '✓') : '' }); } catch (e) {}
    }
  }
  function askApproval(author, text) {
    ensurePanel();
    const ask = shadow.querySelector('#ask');
    shadow.querySelector('#q').textContent = `Reply to ${author}: “${text}”`;
    ask.classList.add('show');
    return new Promise(res => {
      const done = v => { ask.classList.remove('show'); res(v); };
      shadow.querySelector('#ok').onclick = () => done(true);
      shadow.querySelector('#no').onclick = () => done(false);
    });
  }
  function highlight(c, on) {
    c.style.outline = on ? '2px solid #2ecc71' : '';
    c.style.outlineOffset = on ? '4px' : '';
    c.style.borderRadius = on ? '8px' : '';
  }

  // ---------- expanding comments ----------
  let sortTried = false;
  function clickByText(root, re) {
    const b = [...root.querySelectorAll('button, [role="button"]')].find(x => re.test(txt(x) || x.getAttribute('aria-label') || ''));
    if (b) { b.click(); return true; }
    return false;
  }
  async function expand() {
    if (cfg.sortRecent && !sortTried) {
      sortTried = true;
      if (clickByText(document, /^most relevant/i)) {
        await sleep(800);
        // the sort menu items are not buttons: pick the innermost clickable element that reads "Most recent"
        const items = [...document.querySelectorAll('[role="menuitem"], [role="menuitemradio"], [role="option"], li, button, [role="button"], [tabindex]')]
          .filter(x => /^most recent/i.test(txt(x)) && txt(x).length < 90);
        const pick = items.find(x => !items.some(y => y !== x && x.contains(y))) || items[0];
        if (pick) pick.click();
        await sleep(1500);
      }
    }
    for (let i = 0; i < 3; i++) {
      if (!clickByText(document, /^(load|show|view|see) (more|previous) (comments|replies)/i)) break;
      await sleep(1200);
    }
  }

  // ---------- main loop ----------
  let busy = false;
  let waitingApproval = false;
  const loadedAt = Date.now();
  let lastWork = Date.now();
  const failCounts = {};

  function hourlyCapHit() {
    const hourAgo = Date.now() - 3600e3;
    return state.sent.filter(t => t > hourAgo).length >= cfg.maxPerHour;
  }

  async function handle(it) {
    const { c, btn, author, id } = it;
    const text = render(cfg.template, author);
    c.dataset.larState = 'pending';
    highlight(c, true);
    status(`Replying to ${author}…`);
    await sleep(rand(cfg.minDelaySec, Math.max(cfg.minDelaySec, cfg.maxDelaySec)) * 1000);
    if (cfg.approval) {
      waitingApproval = true;
      const ok = await askApproval(author, text);
      waitingApproval = false;
      if (!ok) { state.replied[id] = { t: Date.now(), status: 'skipped', who: author }; logLine('skipped', author, text); highlight(c, false); return; }
    }
    if (!cfg.enabled) { delete c.dataset.larState; highlight(c, false); return; }
    if (cfg.dryRun) {
      state.replied[id] = { t: Date.now(), status: 'dry-run', who: author };
      logLine('dry-run', author, text);
      highlight(c, false);
      return;
    }
    const r = await postReply(c, btn, text);
    highlight(c, false);
    if (r === 'posted' || r === 'submitted') {
      state.replied[id] = { t: Date.now(), status: 'replied', who: author };
      state.sent.push(Date.now());
      logLine(r === 'posted' ? 'replied' : 'replied?', author, text);
    } else {
      failCounts[id] = (failCounts[id] || 0) + 1;
      if (failCounts[id] >= 2) state.replied[id] = { t: Date.now(), status: 'failed', who: author };
      else delete c.dataset.larState; // one more try on the next pass
      logLine('failed:' + r, author, text);
    }
    saveState();
  }

  async function tick() {
    if (busy || waitingApproval) return;
    if (!cfg.enabled) { status('Off. Turn it on from the toolbar button.'); return; }
    if (!pageAllowed()) { status('Waiting. Open one of your posts.'); return; }
    busy = true;
    try {
      await expand();
      const { items, stats } = collect();
      status(`Watching ${stats.comments} comments · ${items.length} new`);
      for (const it of items) {
        if (!cfg.enabled) break;
        if (hourlyCapHit()) { status(`Hourly cap of ${cfg.maxPerHour} reached`); break; }
        if (failCounts[it.id] >= 2) continue;
        lastWork = Date.now();
        await handle(it);
        await sleep(rand(1500, 3500));
      }
      saveState();
      if (items.length) {
        const n = Object.values(state.replied).filter(r => r && r.status === 'replied').length;
        status(`Watching · ${n} replied so far`);
      }
    } catch (e) {
      status('Error: ' + (e && e.message || e));
    } finally {
      busy = false;
    }
  }

  function maybeRefresh() {
    if (!cfg.enabled || !cfg.refreshSec || busy || waitingApproval || !pageAllowed()) return;
    const a = document.activeElement;
    if (a && a.isContentEditable && txt(a)) return; // you're typing; don't wipe it
    const quietFor = Date.now() - Math.max(loadedAt, lastWork);
    if (quietFor > cfg.refreshSec * 1000) location.reload();
  }

  function diagnose() {
    const { items, stats, myName } = collect();
    return {
      page: location.pathname, allowed: pageAllowed(), myName, mySlug: detectMySlug(),
      commentContainers: document.querySelectorAll(COMMENT_SEL).length,
      replyButtons: [...document.querySelectorAll('button')].filter(isReplyButton).length,
      editors: document.querySelectorAll(EDITOR_SEL).length,
      ...stats, newToReply: items.map(i => i.author)
    };
  }

  // ---------- wiring ----------
  async function start() {
    await loadAll();
    status(cfg.enabled ? 'Starting…' : 'Off. Turn it on from the toolbar button.');
    let debounce = null;
    new MutationObserver(() => {
      clearTimeout(debounce);
      debounce = setTimeout(tick, 1500);
    }).observe(document.body, { childList: true, subtree: true });
    setInterval(tick, 5000);
    setInterval(maybeRefresh, 5000);
    setTimeout(tick, 2000);
    if (hasChrome) {
      chrome.storage.onChanged.addListener((ch, area) => {
        if (area !== 'local') return;
        if (ch[CFG_KEY]) { cfg = { ...DEFAULTS, ...(ch[CFG_KEY].newValue || {}) }; status(cfg.enabled ? 'Watching…' : 'Off'); setTimeout(tick, 300); }
        if (ch[STATE_KEY] && !busy) state = { replied: {}, log: [], sent: [], ...(ch[STATE_KEY].newValue || {}) };
      });
      chrome.runtime.onMessage.addListener((msg, _s, reply) => {
        if (msg && msg.type === 'lar-diagnose') reply(diagnose());
      });
    }
  }

  if (window.__LAR_TEST_MODE__) {
    window.__LAR__ = { collect, postReply, render, firstName, cleanName, diagnose, handle, tick,
      setCfg: c => { cfg = { ...DEFAULTS, ...c }; }, getState: () => state, pageAllowed };
  } else {
    start();
  }
})();
