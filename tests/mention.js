// 2026-style flat comments: Priya commented, then I posted a top-level "Priya Shah 🙂" — must count as replied.
const fs = require('fs'); const { JSDOM } = require('jsdom');
const src = fs.readFileSync(process.argv[2], 'utf8');
const ck = n => `CommentComponentReference_urn:li:comment:(activity:752,${n})`;
const c = (n, slug, name, badge, body, left = 100) => `<div componentkey="${ck(n)}"><a href="https://www.linkedin.com/in/${slug}/"><img data-left="${left}"></a>
  <a href="https://www.linkedin.com/in/${slug}/">${name}${badge ? '<span>Author</span>' : ''}</a><p>${body}</p>
  <button aria-label="View more options for ${name}’s comment.">…</button><button>Reply</button></div>`;
const html = (extra) => `<aside><div><a href="https://www.linkedin.com/in/alex-morgan-dev/">Alex</a><span>Profile viewers 422</span></div></aside>
 <main><a href="https://www.linkedin.com/in/alex-morgan-dev/">Alex Morgan</a><p>My post</p>
 <div>${c(1,'alex-morgan-dev','Alex Morgan',true,'Issue + fix')}${c(2,'priya-shah-1','Priya Shah',false,'Good work')}${extra}${c(4,'sam-lee-2','Sam Lee',false,'Nice')}</div></main>`;
function run(extra) {
  const dom = new JSDOM(`<!doctype html><body>${html(extra)}</body>`, { url: 'https://www.linkedin.com/feed/update/urn:li:activity:752/', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.HTMLImageElement.prototype.getBoundingClientRect = function () { return { left: +this.dataset.left || 0, top: 0, width: 32, height: 32 }; };
  dom.window.__LAR_TEST_MODE__ = true; dom.window.eval(src); return dom.window.__LAR__.diagnose();
}
let fail = 0; const check = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' ' + JSON.stringify(x))); if (!ok) fail++; };
const a = run(c(3,'alex-morgan-dev','Alex Morgan',true,'Priya Shah 🙂'));
check('skips Priya already named in my later comment, keeps Sam', JSON.stringify(a.newToReply) === '["Sam Lee"]', a);
const b = run('');
check('both new when I never replied', JSON.stringify(b.newToReply) === '["Priya Shah","Sam Lee"]', b);
const r = run(c(3,'sam-lee-2','Sam Lee',false,'Agreed with Priya',140));
check('a reply inside a thread (indented) is not answered', JSON.stringify(r.newToReply) === '["Priya Shah","Sam Lee"]' && r.nested === 1, r);
process.exit(fail ? 1 : 0);
