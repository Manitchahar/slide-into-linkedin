const CFG_KEY = 'lar_cfg';
const STATE_KEY = 'lar_state';
const DEFAULTS = {
  enabled: false, dryRun: false, approval: false, template: 'Hey {first}, thanks!', myName: '', myProfile: '',
  refreshSec: 30, maxPerHour: 20, minDelaySec: 3, maxDelaySec: 7, sortRecent: true
};
const BOOL = ['enabled', 'approval', 'dryRun', 'sortRecent'];
const TEXT = ['template', 'myName', 'myProfile'];
const NUM = ['refreshSec', 'maxPerHour'];
const $ = id => document.getElementById(id);
let cfg = { ...DEFAULTS };

function save() {
  for (const k of BOOL) cfg[k] = $(k).checked;
  for (const k of TEXT) cfg[k] = $(k).value;
  for (const k of NUM) cfg[k] = Math.max(0, parseInt($(k).value, 10) || 0);
  if (!cfg.template.trim()) cfg.template = DEFAULTS.template;
  if (cfg.maxPerHour < 1) cfg.maxPerHour = 1;
  chrome.storage.local.set({ [CFG_KEY]: cfg });
}

function renderLog(state) {
  const log = (state && state.log || []).slice(-20).reverse();
  $('log').replaceChildren();
  if (!log.length) { $('log').textContent = 'Nothing yet.'; return; }
  for (const l of log) {
    const d = document.createElement('div');
    const kind = String(l.kind || '').split(':')[0];
    d.className = 'k-' + kind;
    const time = new Date(l.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    d.textContent = `${time} ${l.kind} · ${l.who}: ${l.text}`;
    $('log').appendChild(d);
  }
}

chrome.storage.local.get([CFG_KEY, STATE_KEY], d => {
  cfg = { ...DEFAULTS, ...(d[CFG_KEY] || {}) };
  for (const k of BOOL) $(k).checked = !!cfg[k];
  for (const k of TEXT) $(k).value = cfg[k] || '';
  for (const k of NUM) $(k).value = cfg[k];
  renderLog(d[STATE_KEY]);
  for (const k of [...BOOL]) $(k).addEventListener('change', save);
  for (const k of [...TEXT, ...NUM]) $(k).addEventListener('change', save);
});

chrome.storage.onChanged.addListener((ch, area) => {
  if (area === 'local' && ch[STATE_KEY]) renderLog(ch[STATE_KEY].newValue);
});

$('reset').addEventListener('click', () => {
  chrome.storage.local.set({ [STATE_KEY]: { replied: {}, log: [], sent: [] } });
});

$('diag').addEventListener('click', async () => {
  const out = $('diagOut');
  out.hidden = false;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) { out.textContent = 'No active tab.'; return; }
  chrome.tabs.sendMessage(tab.id, { type: 'lar-diagnose' }, res => {
    if (chrome.runtime.lastError || !res) {
      out.textContent = 'Open a LinkedIn post in this tab, then reload it once after installing.';
      return;
    }
    out.textContent = JSON.stringify(res, null, 2);
  });
});
