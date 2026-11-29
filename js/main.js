import { getState, setState, subscribe } from './state.js';
import { FEATURED, ALL_CHARACTERS, PROMPT_SUGGESTIONS, CONNECTORS, PLANS } from './data.js';
import { generateVideo, buildPrompt, COST_PER_VIDEO } from './api.js';
import { createPlayer } from './player.js';
import { $, $$, esc, toast, openModal, closeModal, initModal, timeAgo } from './ui.js';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MIN_UPLOAD_PX = 256;
const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp'];

initModal();

const player = createPlayer({
  root: $('#player'),
  canvas: $('#playerCanvas'),
  playBtn: $('#playBtn'),
  muteBtn: $('#muteBtn'),
  scrubber: $('#scrubber'),
  curTime: $('#curTime'),
  durTime: $('#durTime'),
});

// ---------------------------------------------------------------- helpers
function getCharacter(id) {
  const s = getState();
  return s.uploads.find((u) => u.id === id) || ALL_CHARACTERS.find((c) => c.id === id) || null;
}
function getVideo(id) { return getState().videos.find((v) => v.id === id) || null; }

const viewHistory = [];
function go(view) {
  const cur = getState().view;
  if (cur !== view) viewHistory.push(cur);
  setState({ view });
}

// ---------------------------------------------------------------- sidebar & nav
$('#nav').addEventListener('click', (e) => {
  const btn = e.target.closest('.nav__item'); if (!btn) return;
  const view = btn.dataset.view;
  if (view === 'new') { setState({ activeVideoId: null, prompt: '' }); $('#promptInput').value = ''; loadPreview(); }
  go(view);
  if (window.matchMedia('(max-width: 720px)').matches) setState({ sidebarCollapsed: true });
});
$('#toggleSidebar').addEventListener('click', () => setState({ sidebarCollapsed: !getState().sidebarCollapsed }));
$('#backBtn').addEventListener('click', () => setState({ view: viewHistory.pop() || 'new' }));
$('#upgradeBtn').addEventListener('click', () => openUpgrade());
$('#shareBtn').addEventListener('click', () => openShare());
$('#connectBtn').addEventListener('click', () => openConnect());

function renderShell(s) {
  $('#app').classList.toggle('is-collapsed', s.sidebarCollapsed);
  $('#toggleSidebar').setAttribute('aria-expanded', String(!s.sidebarCollapsed));
  $$('.nav__item').forEach((b) => {
    const active = b.dataset.view === s.view;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-current', active ? 'page' : 'false');
  });
  $$('.view').forEach((v) => { v.hidden = v.id !== `view-${s.view}`; });
  $('#creditCount').textContent = s.credits;
  const pb = $('#planBadge'); pb.textContent = s.plan; pb.classList.toggle('is-pro', s.plan !== 'Free');
}

function renderRecents(s) {
  const list = $('#recentsList');
  if (!s.videos.length) { list.innerHTML = '<li class="recents__empty">Things you make show up here</li>'; return; }
  list.innerHTML = s.videos.slice(0, 20).map((v) => `
    <li><button data-video="${v.id}" class="${v.id === s.activeVideoId ? 'is-active' : ''}" title="${esc(v.userPrompt || 'Hanging Orbit')}">
      <img class="recents__thumb" src="${v.thumb || v.image}" alt="" />
      <span class="recents__label">${esc(v.characterName)} · Hanging Orbit</span>
    </button></li>`).join('');
}
$('#recentsList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-video]'); if (b) openVideo(b.dataset.video);
});

function openVideo(id) {
  const v = getVideo(id); if (!v) return;
  setState({ activeVideoId: id, selectedCharacterId: v.characterId, prompt: v.userPrompt || '' });
  $('#promptInput').value = v.userPrompt || '';
  if (getState().view !== 'new') go('new');
  loadPreview();
  player.play();
}

// ---------------------------------------------------------------- character grid
function renderCharacters(s) {
  const grid = $('#charGrid');
  const latestUpload = s.uploads[0];
  let featured = FEATURED.slice();
  const sel = getCharacter(s.selectedCharacterId);
  if (sel && sel.preset && !featured.some((c) => c.id === sel.id)) featured = [sel, ...featured.slice(0, 3)];

  const uploadSelected = latestUpload && s.selectedCharacterId === latestUpload.id
    || (sel && !sel.preset);
  const uploadImg = sel && !sel.preset ? sel.image : latestUpload?.image;

  grid.innerHTML = `
    <button class="char char--upload" role="radio" aria-checked="${!!uploadSelected}" data-action="upload" title="Upload PNG, JPG or WEBP">
      <div class="char__thumb ${uploadImg ? 'has-img' : ''}">
        ${uploadImg ? `<img src="${uploadImg}" alt="Your uploaded character" />`
          : '<svg viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>'}
      </div>
      <span class="char__label">${uploadImg ? 'Your upload' : 'Upload your own'}</span>
    </button>
    ${featured.map((c) => `
      <button class="char" role="radio" aria-checked="${c.id === s.selectedCharacterId}" data-char="${c.id}">
        <div class="char__thumb"><img src="${c.image}" alt="${esc(c.name)}" /></div>
        <span class="char__label">${esc(c.name)}</span>
      </button>`).join('')}
    <button class="char char--more" data-action="view-all" aria-label="View all ${ALL_CHARACTERS.length} characters">
      <div class="char__thumb"><div>+${ALL_CHARACTERS.length - FEATURED.length}<small>View all ›</small></div></div>
      <span class="char__label">&nbsp;</span>
    </button>`;
}

$('#charGrid').addEventListener('click', (e) => {
  const btn = e.target.closest('button'); if (!btn) return;
  if (btn.dataset.char) return selectCharacter(btn.dataset.char);
  if (btn.dataset.action === 'view-all') return openAllCharacters();
  if (btn.dataset.action === 'upload') {
    const s = getState();
    // first click on an existing upload selects it; click again (or none yet) opens picker
    if (s.uploads[0] && s.selectedCharacterId !== s.uploads[0].id) return selectCharacter(s.uploads[0].id);
    $('#fileInput').click();
  }
});
// arrow-key navigation inside the radiogroup
$('#charGrid').addEventListener('keydown', (e) => {
  const items = $$('#charGrid .char');
  const i = items.indexOf(document.activeElement);
  if (i < 0) return;
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 }[e.key];
  if (!step) return;
  e.preventDefault();
  items[Math.max(0, Math.min(items.length - 1, i + step))].focus();
});

function selectCharacter(id) {
  if (getState().generating) return;
  setState({ selectedCharacterId: id, activeVideoId: null });
  loadPreview();
}

$('#fileInput').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const upload = await processUpload(file);
    setState((s) => ({ uploads: [upload, ...s.uploads].slice(0, 12), selectedCharacterId: upload.id, activeVideoId: null }));
    loadPreview();
    toast('Character uploaded and selected');
  } catch (err) {
    toast(err.message, 'error', 3600);
  }
});

async function processUpload(file) {
  if (!ACCEPTED.includes(file.type)) throw new Error('Please upload a PNG, JPG or WEBP image.');
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('Image is larger than 10 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That image could not be read.')); i.src = url; });
    if (Math.min(img.width, img.height) < MIN_UPLOAD_PX) throw new Error(`Image is too small — use at least ${MIN_UPLOAD_PX}px on the short side for a clear character.`);
    // downscale for storage/preview (originals would be sent to the backend in production)
    const scale = Math.min(1, 768 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return {
      id: 'up_' + Math.random().toString(36).slice(2, 9),
      name: file.name.replace(/\.[^.]+$/, '').slice(0, 28) || 'My character',
      image: c.toDataURL('image/jpeg', 0.86),
      createdAt: Date.now(),
      preset: false,
    };
  } finally { URL.revokeObjectURL(url); }
}

// ---------------------------------------------------------------- prompt
const promptInput = $('#promptInput');
promptInput.value = getState().prompt;
promptInput.addEventListener('input', () => setState({ prompt: promptInput.value }));
$('#promptChips').innerHTML = PROMPT_SUGGESTIONS.map((p) => `<button class="chip" type="button">${esc(p)}</button>`).join('');
$('#promptChips').addEventListener('click', (e) => {
  const chip = e.target.closest('.chip'); if (!chip) return;
  const cur = promptInput.value.trim();
  promptInput.value = cur ? `${cur.replace(/[.,]$/, '')}, ${chip.textContent.toLowerCase()}` : chip.textContent;
  setState({ prompt: promptInput.value });
  promptInput.focus();
});

// ---------------------------------------------------------------- preview
function loadPreview() {
  const s = getState();
  const video = s.activeVideoId ? getVideo(s.activeVideoId) : null;
  const character = video ? (getCharacter(video.characterId) || { image: video.image, colors: video.colors }) : getCharacter(s.selectedCharacterId);
  player.load({ character, video });
  $('#playerTag').textContent = video ? `${video.characterName} · ${timeAgo(video.createdAt)}` : 'Example preview';
}

// ---------------------------------------------------------------- create
$('#createBtn').addEventListener('click', createVideo);

async function createVideo() {
  const s = getState();
  if (s.generating) return;
  const character = getCharacter(s.selectedCharacterId);
  if (!character) { toast('Pick or upload a character first.', 'error'); $('#charGrid button')?.focus(); return; }
  if (s.credits < COST_PER_VIDEO) {
    openUpgrade(`You need ${COST_PER_VIDEO} credits to create this video but have ${s.credits}. Top up to continue.`);
    return;
  }

  const userPrompt = s.prompt.trim();
  setState({ credits: s.credits - COST_PER_VIDEO, generating: { progress: 0, stage: 'Queued' } });
  toast(`Video queued · ${COST_PER_VIDEO} credits used`);
  player.pause();

  try {
    const result = await generateVideo({ character, prompt: userPrompt }, (u) => setState({ generating: u }));
    const video = {
      ...result,
      userPrompt,
      characterId: character.id,
      characterName: character.name,
      image: character.image,
      colors: character.colors || null,
      createdAt: Date.now(),
    };
    setState((st) => ({ videos: [video, ...st.videos], activeVideoId: video.id, generating: null }));
    loadPreview();
    // capture thumbnail once the face image has loaded into the renderer
    setTimeout(() => {
      const thumb = player.thumbnail();
      setState((st) => ({ videos: st.videos.map((v) => (v.id === video.id ? { ...v, thumb } : v)) }));
    }, 400);
    player.play();
    toast('Your Hanging Orbit video is ready');
  } catch (err) {
    setState((st) => ({ generating: null, credits: st.credits + COST_PER_VIDEO }));
    toast(`${err.message} — credits refunded.`, 'error', 4000);
  }
}

function renderGenerating(s) {
  const g = s.generating;
  $('#genOverlay').hidden = !g;
  $('#createBtn').disabled = !!g;
  $('#createBtn span').textContent = g ? 'Generating…' : 'Create my video';
  if (g) {
    $('#genBar').style.width = `${Math.round(g.progress * 100)}%`;
    $('#genStage').textContent = `${g.stage} · ${Math.round(g.progress * 100)}%`;
  }
}

// ---------------------------------------------------------------- pages
function renderProjects(s) {
  const grid = $('#projectsGrid');
  grid.innerHTML = s.videos.length ? s.videos.map((v) => `
    <button class="card" data-video="${v.id}">
      <img class="card__img" src="${v.thumb || v.image}" alt="" />
      <div class="card__body">
        <span class="card__title">${esc(v.characterName)} · Hanging Orbit</span>
        <span class="card__meta">${esc(v.userPrompt || 'Default concrete beam scene')}</span>
        <span class="card__meta">${timeAgo(v.createdAt)}</span>
      </div>
    </button>`).join('')
    : `<div class="empty"><div class="empty__icon">🎬</div><p>No projects yet.</p><p class="muted">Create your first Hanging Orbit video to see it here.</p></div>`;
}
$('#projectsGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-video]'); if (b) openVideo(b.dataset.video); });

function renderAssets(s) {
  const grid = $('#assetsGrid');
  grid.innerHTML = s.uploads.length ? s.uploads.map((u) => `
    <button class="card" data-upload="${u.id}">
      <img class="card__img card__img--sq" src="${u.image}" alt="" />
      <div class="card__body"><span class="card__title">${esc(u.name)}</span><span class="card__meta">Uploaded ${timeAgo(u.createdAt)}</span></div>
    </button>`).join('')
    : `<div class="empty"><div class="empty__icon">🖼</div><p>No assets yet.</p><p class="muted">Character images you upload are stored here.</p></div>`;
}
$('#assetsGrid').addEventListener('click', (e) => {
  const b = e.target.closest('[data-upload]'); if (!b) return;
  selectCharacter(b.dataset.upload); go('new'); toast('Character selected');
});

$('#connectorsGrid').innerHTML = CONNECTORS.map((c) => `
  <button class="card connector" data-connector="${c.id}">
    <span class="connector__icon">${c.icon}</span>
    <span class="card__title">${esc(c.name)}</span>
    <span class="card__meta">${esc(c.desc)}</span>
  </button>`).join('');
$('#connectorsGrid').addEventListener('click', (e) => { if (e.target.closest('[data-connector]')) openConnect(); });

// ---------------------------------------------------------------- modals
function openAllCharacters() {
  const wrap = document.createElement('div');
  wrap.style.display = 'contents';
  wrap.innerHTML = `
    <input class="input" id="charSearch" type="search" placeholder="Search ${ALL_CHARACTERS.length} characters…" aria-label="Search characters" />
    <div class="modal-grid" id="allChars" role="radiogroup" aria-label="All characters"></div>`;
  const render = (q = '') => {
    const sel = getState().selectedCharacterId;
    const list = ALL_CHARACTERS.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));
    wrap.querySelector('#allChars').innerHTML = list.length ? list.map((c) => `
      <button class="char" role="radio" aria-checked="${c.id === sel}" data-char="${c.id}">
        <div class="char__thumb"><img src="${c.image}" alt="" loading="lazy" /></div>
        <span class="char__label">${esc(c.name)}</span>
      </button>`).join('') : '<p class="muted">No characters match.</p>';
  };
  openModal({
    title: 'Choose a character', body: wrap, wide: true,
    onMount: (b) => {
      render();
      b.querySelector('#charSearch').addEventListener('input', (e) => render(e.target.value));
      b.querySelector('#allChars').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-char]'); if (!btn) return;
        selectCharacter(btn.dataset.char); closeModal();
        toast(`${getCharacter(btn.dataset.char).name} selected`);
      });
    },
  });
}

function openUpgrade(reason) {
  const s = getState();
  openModal({
    title: 'Upgrade & credits',
    body: `
      ${reason ? `<div class="notice">${esc(reason)}</div>` : ''}
      <p class="muted" style="margin:0">You have <strong style="color:var(--text)">${s.credits}</strong> credits on the <strong style="color:var(--text)">${esc(s.plan)}</strong> plan. Each Hanging Orbit video costs ${COST_PER_VIDEO} credits.</p>
      <div class="plans">${PLANS.map((p) => `
        <button class="plan ${p.hot ? 'plan--hot' : ''}" data-plan="${p.id}">
          <span class="plan__name">${p.name}${p.hot ? ' · Popular' : ''}</span>
          <span class="plan__price">${p.price}<small class="muted" style="font-size:12px;font-weight:500">/mo</small></span>
          <span class="plan__credits">✦ ${p.credits} credits</span>
          <span class="muted" style="font-size:12px">${p.note}</span>
        </button>`).join('')}</div>
      <p class="muted" style="margin:0;font-size:12px">Demo checkout — selecting a plan adds credits instantly. Wire this to Stripe Checkout in production.</p>`,
    onMount: (b) => b.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-plan]'); if (!btn) return;
      const plan = PLANS.find((p) => p.id === btn.dataset.plan);
      setState((st) => ({ credits: st.credits + plan.credits, plan: plan.name }));
      closeModal();
      toast(`${plan.name} activated · +${plan.credits} credits`);
    }),
  });
}

function shareUrl(id) { return `${location.origin}${location.pathname}${id ? `#v=${id}` : ''}`; }

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  }
}

function openShare() {
  const s = getState();
  const v = s.activeVideoId ? getVideo(s.activeVideoId) : null;
  const url = shareUrl(v?.id);
  openModal({
    title: 'Share',
    body: `
      ${v ? `<div class="share-preview"><img src="${v.thumb || v.image}" alt="" /><div><div class="card__title">${esc(v.characterName)} · Hanging Orbit</div><div class="card__meta">${esc(v.userPrompt || 'Default scene')}</div></div></div>`
          : '<p class="muted" style="margin:0">Sharing the Hanging Orbit studio. Generate a video to share a specific render.</p>'}
      <div class="row"><input class="input" id="shareLink" readonly value="${esc(url)}" aria-label="Share link" /><button class="btn btn--primary" id="copyLink">Copy</button></div>
      <div class="share-actions">
        <a class="btn" target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent('Made with Hanging Orbit')}">Post on X</a>
        <a class="btn" target="_blank" rel="noopener" href="mailto:?subject=${encodeURIComponent('Hanging Orbit video')}&body=${encodeURIComponent(url)}">Email</a>
      </div>`,
    onMount: (b) => b.querySelector('#copyLink').addEventListener('click', async () => {
      const ok = await copy(url);
      toast(ok ? 'Link copied to clipboard' : 'Could not copy link', ok ? 'success' : 'error');
      closeModal();
    }),
  });
}

function openConnect() {
  const s = getState();
  const character = getCharacter(s.selectedCharacterId);
  const req = JSON.stringify({ template: 'hanging-orbit', characterId: character?.id || 'elena', prompt: s.prompt || 'neon city at night' }, null, 2);
  openModal({
    title: 'Connect agent',
    wide: true,
    body: `
      <p class="muted" style="margin:0">Let an AI agent, workflow tool or your own backend create Hanging Orbit videos and receive results.</p>
      <label class="field__label" for="hookUrl">Webhook URL (called when a render completes)</label>
      <div class="row"><input class="input" id="hookUrl" type="url" placeholder="https://example.com/hooks/hanging-orbit" /><button class="btn btn--primary" id="saveHook">Save</button></div>
      <label class="field__label">Create a video via API</label>
      <pre class="code">curl -X POST $API_BASE/api/hanging-orbit \\
  -H "Authorization: Bearer $ORBIT_KEY" \\
  -H "Content-Type: application/json" \\
  -d '${esc(req)}'</pre>
      <label class="field__label">Base motion prompt sent with every job</label>
      <pre class="code" style="white-space:pre-wrap">${esc(buildPrompt(s.prompt))}</pre>
      <div class="row"><button class="btn" id="copyPrompt">Copy prompt</button></div>`,
    onMount: (b) => {
      b.querySelector('#saveHook').addEventListener('click', () => {
        const input = b.querySelector('#hookUrl');
        if (!input.value || !input.checkValidity()) { toast('Enter a valid https URL', 'error'); input.focus(); return; }
        closeModal(); toast('Webhook connected');
      });
      b.querySelector('#copyPrompt').addEventListener('click', async () => { await copy(buildPrompt(getState().prompt)); toast('Prompt copied'); });
    },
  });
}

// ---------------------------------------------------------------- reactive render
function render(s, prev = {}) {
  renderShell(s);
  if (s.videos !== prev.videos || s.activeVideoId !== prev.activeVideoId) { renderRecents(s); renderProjects(s); }
  if (s.uploads !== prev.uploads || s.selectedCharacterId !== prev.selectedCharacterId) { renderCharacters(s); renderAssets(s); }
  if (s.generating !== prev.generating) renderGenerating(s);
}
subscribe(render);

// deep link: #v=<videoId>
const deepId = new URLSearchParams(location.hash.slice(1)).get('v');
if (deepId && getVideo(deepId)) setState({ activeVideoId: deepId, view: 'new' });
else setState({ activeVideoId: null, view: 'new', generating: null });
render(getState());
loadPreview();
