// Simulated LinkedIn post page to exercise content.js end to end.
const fs = require('fs');
const { JSDOM } = require('jsdom');
const src = fs.readFileSync(process.argv[2], 'utf8');

function comment(id, name, body, { author = false, replies = '' } = {}) {
  return `
  <article class="comments-comment-entity" data-id="urn:li:comment:(activity:123,${id})">
    <div class="comments-comment-meta">
      <a href="/in/${name.toLowerCase().replace(/ /g, '-')}/"><span class="comments-comment-meta__description-title">${name}</span></a>
      ${author ? '<span class="comments-comment-meta__badge">Author</span>' : ''}
    </div>
    <div class="comments-comment-item__main-content"><span dir="ltr">${body}</span></div>
    <div class="comments-comment-social-bar">
      <button aria-label="Like ${name}’s comment">Like</button>
      <button aria-label="Reply to ${name}’s comment">Reply</button>
    </div>
    <div class="comments-replies-list">${replies}</div>
  </article>`;
}

function page(classless) {
  if (classless) {
    return `<div><img class="global-nav__me-photo" alt="Alex Morgan">
      <div class="thing"><a href="/in/neha-x/">Neha Sharma</a><p>Nice one</p>
        <button aria-label="Reply to Neha Sharma’s comment">Reply</button></div></div>`;
  }
  return `
  <header><img class="global-nav__me-photo" alt="Alex Morgan"></header>
  <div data-urn="urn:li:activity:123">
    <div class="update-components-actor__title">Alex Morgan • You</div>
    <p>My post</p>
    <div class="comments-comments-list">
      ${comment(1, 'Jane Doe', 'Great post!')}
      ${comment(2, 'Alex Morgan', 'Thanks all', { author: true })}
      ${comment(3, 'Raj Patel', 'Agree', { replies: comment(31, 'Alex Morgan', 'Hey Raj, thanks!', { author: true }) })}
      ${comment(4, 'Dr. Ana Lopez', 'Insightful')}
    </div>
  </div>`;
}

function wireReplyBoxes(document) {
  document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const l = b.getAttribute('aria-label') || '';
    if (/^Reply to/.test(l)) {
      const c = b.closest('article, .thing');
      const form = document.createElement('form');
      form.className = 'comments-comment-box__form';
      form.innerHTML = `<div class="ql-editor" role="textbox" contenteditable="true"><p>@Someone</p></div>
        <button type="button" class="comments-comment-box__submit-button">Reply</button>`;
      (c.querySelector('.comments-replies-list') || c).appendChild(form);
    }
    if (b.classList.contains('comments-comment-box__submit-button')) {
      const form = b.closest('form');
      const text = form.querySelector('[contenteditable]').textContent;
      const c = form.closest('article, .thing');
      form.remove();
      const r = document.createElement('article');
      r.className = 'comments-comment-entity';
      r.setAttribute('data-id', 'urn:li:comment:(activity:123,new' + Math.random() + ')');
      r.innerHTML = `<span class="comments-comment-meta__description-title">Alex Morgan</span><span>Author</span>
        <div class="comments-comment-item__main-content">${text}</div>`;
      (c.querySelector('.comments-replies-list') || c).appendChild(r);
      posted.push(text);
    }
  });
}
let posted = [];

async function run(classless, cfg) {
  posted = [];
  const dom = new JSDOM(`<!doctype html><body>${page(classless)}</body>`, {
    url: 'https://www.linkedin.com/feed/update/urn:li:activity:123/', runScripts: 'outside-only', pretendToBeVisual: true
  });
  const w = dom.window;
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.__LAR_TEST_MODE__ = true;
  wireReplyBoxes(w.document);
  w.eval(src);
  const L = w.__LAR__;
  L.setCfg({ enabled: true, minDelaySec: 0, maxDelaySec: 0, sortRecent: false, refreshSec: 0, ...cfg });
  const d1 = L.diagnose();
  await L.tick();
  const d2 = L.diagnose();
  await L.tick(); // second pass must not double-reply
  return { d1, d2, posted: [...posted], log: L.getState().log.map(l => `${l.kind} ${l.who}: ${l.text}`) };
}

(async () => {
  let fail = 0;
  const check = (name, ok, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fail++; };

  const a = await run(false, {});
  console.log('diagnose before:', JSON.stringify(a.d1));
  check('finds Jane and Ana only', JSON.stringify(a.d1.newToReply) === JSON.stringify(['Jane Doe', 'Dr. Ana Lopez']), a.d1);
  check('detects my name', a.d1.myName === 'Alex Morgan', a.d1.myName);
  check('posts two replies with first names', JSON.stringify(a.posted) === JSON.stringify(['Hey Jane, thanks!', 'Hey Ana, thanks!']), a.posted);
  check('nothing left after replying', a.d2.newToReply.length === 0, a.d2);
  console.log('log:', a.log);

  const b = await run(false, { dryRun: true });
  check('dry run posts nothing', b.posted.length === 0 && b.log.filter(l => l.startsWith('dry-run')).length === 2, b);

  const c = await run(true, {});
  check('fallback markup without LinkedIn classes', JSON.stringify(c.posted) === JSON.stringify(['Hey Neha, thanks!']), c);

  const d = await run(false, { template: 'Thanks {name}!' });
  check('{name} template', d.posted[0] === 'Thanks Jane Doe!', d.posted);

  console.log(fail ? `${fail} failed` : 'all passed');
  process.exit(fail ? 1 : 0);
})();
