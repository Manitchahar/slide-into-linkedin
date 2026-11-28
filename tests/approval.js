const fs=require('fs');const {JSDOM}=require('jsdom');
const src=fs.readFileSync(process.argv[2],'utf8');
const html=`<img class="global-nav__me-photo" alt="Alex Morgan"><article class="comments-comment-entity" data-id="urn:li:comment:1"><span class="comments-comment-meta__description-title">Jane Doe</span><div class="comments-comment-item__main-content">Hi</div><button aria-label="Reply to Jane Doe’s comment">Reply</button></article><article class="comments-comment-entity" data-id="urn:li:comment:2"><span class="comments-comment-meta__description-title">Bob Roy</span><div class="comments-comment-item__main-content">Yo</div><button aria-label="Reply to Bob Roy’s comment">Reply</button></article>`;
const dom=new JSDOM(`<body>${html}</body>`,{url:'https://www.linkedin.com/posts/x',runScripts:'outside-only'});
const w=dom.window;w.HTMLElement.prototype.scrollIntoView=()=>{};w.__LAR_TEST_MODE__=true;
const posted=[];
w.document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(/^Reply to/.test(b.getAttribute('aria-label')||'')){const f=w.document.createElement('form');f.innerHTML='<div role="textbox" contenteditable="true"></div><button type="button">Reply</button>';b.closest('article').appendChild(f);}
 else if(b.closest('form')&&b.textContent==='Reply'){const f=b.closest('form');posted.push(f.querySelector('[contenteditable]').textContent);f.remove();}});
w.eval(src);const L=w.__LAR__;L.setCfg({enabled:true,approval:true,minDelaySec:0,maxDelaySec:0,sortRecent:false,refreshSec:0});
const p=L.tick();
const root=()=>w.document.getElementById('lar-panel').shadowRoot;
(async()=>{for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,200));const a=root()&&root().querySelector('#ask.show');if(a){console.log('asked:',root().querySelector('#q').textContent);root().querySelector(posted.length||i>0&&w.__n?'#no':'#ok').click();w.__n=1;}}
 await p;console.log('posted',posted, 'log',L.getState().log.map(l=>l.kind+' '+l.who));
 console.log(posted.length===1&&posted[0]==='Hey Jane, thanks!'&&L.getState().log.some(l=>l.kind==='skipped')?'PASS approval send+skip':'FAIL');})();
