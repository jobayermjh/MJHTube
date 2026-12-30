'use strict';
const $ = s => document.querySelector(s);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('tb_' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tb_' + k, JSON.stringify(v)); } catch {} }
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const prefs = Object.assign({ key: '', format: 'ask', light: false, autoplay: true, loop: false, captions: false, speed: 1 }, store.get('prefs', {}));
const savePrefs = () => { store.set('prefs', prefs); document.documentElement.classList.toggle('light', prefs.light); };

/* ---------- Plug your extraction service in here ----------
   Return a direct file URL, or null. The server must send
   "Content-Disposition: attachment" (and allow CORS).
   Use it only for content you have the right to download. */
const API_ENDPOINT = '';
async function getDownloadUrl(videoId, format) {
  if (!API_ENDPOINT) return null;
  const r = await fetch(`${API_ENDPOINT}?id=${videoId}&format=${format}`);
  if (!r.ok) throw new Error('API error');
  return (await r.json()).url;
}
const FORMATS = { mp3_128: 'MP3 128 kbps', m4a: 'M4A / MP3 320 kbps', mp4_360: 'MP4 360p', mp4_720: 'MP4 720p HD' };

/* ---------- Data (YouTube Data API v3, no database) ---------- */
const SAMPLES = [['aqz-KE-bpKQ', 'Big Buck Bunny'], ['eRsGyueVLvQ', 'Sintel'], ['R6MlUcmOul8', 'Tears of Steel'], ['jNQXAC9IVRw', 'Me at the zoo']]
  .map(([id, title]) => ({ id, title, meta: 'Sample video' }));
const MUSIC = { 'Year End Bangers': 'year end party hits 2026', 'Indian Music': 'latest Indian songs', 'Ghazal & Sufi Essentials': 'best ghazal sufi songs', 'Bangla Hits': 'bangla hit songs', 'Lo-fi Chill': 'lofi chill music' };
const thumb = id => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
const secs = iso => { const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso) || []; return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0); };
async function api(path, params) {
  const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?` + new URLSearchParams({ ...params, key: prefs.key }));
  if (!r.ok) throw new Error('YouTube request failed. Check your API key or daily quota.');
  return r.json();
}
async function details(ids) {
  const d = await api('videos', { part: 'snippet,statistics,contentDetails', id: ids.join(',') });
  return d.items.map(v => ({
    id: v.id, title: v.snippet.title, desc: v.snippet.description, short: secs(v.contentDetails.duration) <= 180,
    meta: `${Intl.NumberFormat('en', { notation: 'compact' }).format(v.statistics.viewCount || 0)} views, ${new Date(v.snippet.publishedAt).toLocaleDateString()}`
  }));
}
async function search(q, extra = {}) {
  const d = await api('search', { part: 'id', type: 'video', videoEmbeddable: 'true', maxResults: 12, q, ...extra });
  return d.items.length ? details(d.items.map(i => i.id.videoId)) : [];
}

/* ---------- Views ---------- */
let list = [], current = null, token = 0;
const card = v => `<button class="item" data-id="${esc(v.id)}"><img loading="lazy" alt="" src="${thumb(v.id)}"><b>${esc(v.title)}</b><span class="muted">${esc(v.meta)}</span></button>`;
function feed(videos, heading) {
  list = videos;
  const shorts = videos.filter(v => v.short), long = videos.filter(v => !v.short);
  $('#view').innerHTML = `<h2>${esc(heading)}</h2>` + (shorts.length ? `<h3>Shorts</h3><div class="shorts">${shorts.map(card).join('')}</div><h3>Videos</h3>` : '') +
    `<div class="grid">${long.map(card).join('') || '<p>No videos found. Try another search.</p>'}</div>` +
    (prefs.key ? '' : '<p class="muted">Add a YouTube API key in Settings to search and see live views and dates.</p>');
}
async function load(q, heading, withShorts) {
  if (!prefs.key) return feed(SAMPLES, 'Samples');
  const mine = ++token;
  $('#view').innerHTML = '<p>Loading…</p>';
  try {
    const jobs = [search(q)];
    if (withShorts) jobs.push(search(q + ' #shorts', { videoDuration: 'short' }));
    const all = (await Promise.all(jobs)).flat();
    if (mine === token) feed([...new Map(all.map(v => [v.id, v])).values()], heading);
  } catch (e) { if (mine === token) $('#view').innerHTML = `<p>${esc(e.message)}</p>`; }
}
function show(name) {
  token++;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  if (name === 'home') load('trending Bangladesh', 'For you');
  if (name === 'youtube') load('popular videos', 'YouTube', true);
  if (name === 'music') $('#view').innerHTML = '<h2>Playlists</h2>' + Object.keys(MUSIC).map(k => `<button class="wide" data-mix="${esc(k)}">♫ ${esc(k)}</button>`).join('');
  if (name === 'files') {
    const h = store.get('history', []);
    $('#view').innerHTML = '<h2>Download history</h2>' + (h.map(x => `<p>${esc(x.title)}<br><span class="muted">${esc(x.format)}, ${esc(x.date)}, ${esc(x.status)}</span></p>`).join('') || '<p>Nothing yet. Open a video and tap Download.</p>');
  }
  if (name === 'settings') settings();
}
function settings() {
  $('#view').innerHTML = `<h2>Settings</h2><h3>Download settings</h3>
  <label class="row">Default format<select data-pref="format"><option value="ask">Ask every time</option>${Object.entries(FORMATS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
  <p class="muted">Files go to your browser's Downloads folder. A website cannot choose the path.</p>
  <h3>Theme</h3><label class="row">Light mode<input type="checkbox" data-pref="light"></label>
  <h3>File management</h3><button class="wide" data-act="clearCache">Clear cache</button><button class="wide" data-act="clearHistory">Clear download history</button>
  <h3>General</h3><label>YouTube Data API key<input data-pref="key" autocomplete="off"></label><p class="muted">Stored only on this device. Restrict the key to your domain in Google Cloud.</p>`;
  document.querySelectorAll('[data-pref]').forEach(el => el[el.type === 'checkbox' ? 'checked' : 'value'] = prefs[el.dataset.pref]);
}

/* ---------- Player (YouTube IFrame API) ---------- */
let yt, apiReady;
const loadYT = () => apiReady ||= new Promise((ok, fail) => {
  window.onYouTubeIframeAPIReady = ok;
  const s = Object.assign(document.createElement('script'), { src: 'https://www.youtube.com/iframe_api', onerror: () => { apiReady = null; s.remove(); fail(); } });
  document.head.append(s);
});
function info(v) {
  $('#vTitle').textContent = v.title;
  $('#vMeta').textContent = v.meta || '';
  $('#vDesc').textContent = v.desc || 'No description available.';
}
async function open(v) {
  current = v; info(v);
  if ($('#player').hidden) { $('#player').hidden = false; history.pushState({ player: 1 }, ''); }
  try { await loadYT(); } catch { return toast('Player could not load. Check your connection.'); }
  if ($('#player').hidden) return;
  if (yt) { if (yt.loadVideoById) yt.loadVideoById(current.id); return; }
  yt = new YT.Player('yt', {
    videoId: current.id, playerVars: { playsinline: 1, autoplay: 1, rel: 0 },
    events: {
      onReady: () => { yt.loadVideoById(current.id); yt.setPlaybackRate(prefs.speed); },
      onStateChange: e => {
        $('#playBtn').textContent = e.data === 1 ? '❚❚' : '▶';
        if (e.data === 1) { yt.setPlaybackRate(prefs.speed); captions(); }
        if (e.data !== 0) return;
        if (prefs.loop) { yt.seekTo(0); yt.playVideo(); }
        else if (prefs.autoplay && list.length) open(list[(list.findIndex(x => x.id === current.id) + 1) % list.length]);
      }
    }
  });
}
function closePlayer() { $('#player').hidden = true; yt?.pauseVideo?.(); }
const captions = () => { if (prefs.captions) { yt.loadModule?.('captions'); } else yt.unloadModule?.('captions'); };
const time = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
setInterval(() => {
  if ($('#player').hidden || !yt?.getDuration) return;
  const d = yt.getDuration() || 0, c = yt.getCurrentTime() || 0;
  $('#cur').textContent = time(c); $('#dur').textContent = time(d);
  if (document.activeElement !== $('#seek')) $('#seek').value = d ? c / d * 1000 : 0;
}, 500);
$('#seek').onchange = e => { yt?.seekTo?.(e.target.value / 1000 * yt.getDuration(), true); e.target.blur(); };

/* ---------- Sheets, share, menu ---------- */
const sheet = html => { $('#sheetBody').innerHTML = html; $('#sheet').hidden = false; };
const link = () => `https://youtu.be/${current.id}`;
let toastTimer;
function toast(msg) { $('#toast').textContent = msg; $('#toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('on'), 2500); }
function shareSheet() {
  sheet(`<h3>Share</h3><input readonly value="${esc(link())}" aria-label="Share link"><button class="wide" data-act="copy">Copy link</button>${navigator.share ? '<button class="wide" data-act="more">More options</button>' : ''}`);
}
function menuSheet() {
  const toggle = (k, label) => `<label class="row">${label}<input type="checkbox" data-play="${k}" ${prefs[k] ? 'checked' : ''}></label>`;
  sheet(`<h3>Playback</h3><p class="muted">Quality: change it with the gear icon inside the video. YouTube does not let apps set it.</p>
  <label class="row">Speed<select data-play="speed">${[.5, .75, 1, 1.25, 1.5, 2].map(s => `<option ${s == prefs.speed ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
  ${toggle('captions', 'Captions')}${toggle('autoplay', 'Auto-play next')}${toggle('loop', 'Loop video')}`);
}

/* ---------- Ads and downloads ---------- */
function showAd() {
  return new Promise(done => {
    const b = $('#adClose'); let n = 5;
    $('#ad').hidden = false; b.disabled = true; b.textContent = n;
    const t = setInterval(() => { if (--n) b.textContent = n; else { clearInterval(t); b.disabled = false; b.textContent = '✕'; } }, 1000);
    b.onclick = () => { $('#ad').hidden = true; done(); };
  });
}
function downloadSheet() {
  sheet(`<h3>Download</h3><p>${esc(current.title)}</p>${Object.entries(FORMATS).map(([k, v]) => `<button class="wide" data-format="${k}">${k.startsWith('mp4') ? 'Video' : 'Audio'}: ${v}${prefs.format === k ? ' (default)' : ''}</button>`).join('')}`);
}
function saveFile(url, name) {
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
}
let busy = false;
async function download(format) {
  if (busy) return;
  busy = true; $('#sheet').hidden = true;
  const video = current, count = store.get('downloads', 0);
  store.set('downloads', count + 1);
  if (count % 3 === 0) { // 1st, 4th, 7th...
    await new Promise(ok => { sheet('<h3>Watch an ad to download</h3><button class="wide primary" id="watch">Watch ad</button>'); $('#watch').onclick = ok; $('#sheet .x').addEventListener('click', () => ok('cancel'), { once: true }); })
      .then(async r => { if (r === 'cancel') { store.set('downloads', count); throw 0; } $('#sheet').hidden = true; await showAd(); })
      .catch(() => { busy = false; });
    if (!busy) return;
  }
  let status = 'saved to Downloads';
  try {
    const url = await getDownloadUrl(video.id, format);
    if (url) saveFile(url, `${video.id}.${format.startsWith('mp4') ? 'mp4' : format === 'm4a' ? 'm4a' : 'mp3'}`);
    else { status = 'demo only'; saveFile('data:text/plain,Demo%20file.%20No%20download%20API%20is%20connected.', 'demo-download.txt'); toast('Demo file saved. No download API is connected.'); }
  } catch { status = 'failed'; toast('Download failed. Try again.'); }
  store.set('history', [{ title: video.title, format: FORMATS[format], date: new Date().toLocaleString(), status }, ...store.get('history', [])].slice(0, 50));
  busy = false;
}

/* ---------- Links and events ---------- */
const videoId = text => (String(text).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:\S*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/) || [])[1];
async function openLink(id) {
  let v = { id, title: 'YouTube video', meta: '' };
  try {
    if (prefs.key) v = (await details([id]))[0] || v;
    else v.title = (await (await fetch(`https://noembed.com/embed?url=https://youtu.be/${id}`)).json()).title || v.title;
  } catch {}
  await open(v); downloadSheet();
}
$('#searchForm').onsubmit = e => {
  e.preventDefault();
  const q = $('#q').value.trim(), id = videoId(q);
  if (id) return openLink(id);
  if (!q) return;
  if (!prefs.key) return toast('Add a YouTube API key in Settings to search.');
  load(q, `Results for ${q}`);
};
const actions = {
  close: () => history.back(), closeSheet: () => $('#sheet').hidden = true, menu: menuSheet, share: shareSheet, download: downloadSheet,
  play: () => yt?.getPlayerState?.() === 1 ? yt.pauseVideo() : yt?.playVideo?.(),
  full: () => $('#stage').requestFullscreen?.().catch(() => toast('Use the fullscreen button inside the video.')),
  audio: () => { const on = $('#stage').classList.toggle('audio'); $('#audioBtn').textContent = on ? '🎬 Video view' : '🎧 Audio focus'; },
  copy: async () => { try { await navigator.clipboard.writeText(link()); toast('Copied!'); } catch { toast('Press and hold the link to copy it.'); } },
  more: () => navigator.share({ title: current.title, url: link() }).catch(() => {}),
  clearCache: async () => { if (window.caches) await Promise.all((await caches.keys()).map(k => caches.delete(k))); toast('Cache cleared'); },
  clearHistory: () => { store.set('history', []); toast('History cleared'); }
};
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.act) actions[d.act]();
  if (d.tab) show(d.tab);
  if (d.nav) { if (!$('#player').hidden) history.back(); show(d.nav); }
  if (d.mix) load(MUSIC[d.mix], d.mix);
  if (d.id) open(list.find(v => v.id === d.id));
  if (d.format) download(d.format);
});
document.addEventListener('change', e => {
  const el = e.target, k = el.dataset.pref || el.dataset.play; if (!k) return;
  prefs[k] = el.type === 'checkbox' ? el.checked : k === 'speed' ? +el.value : el.value.trim();
  savePrefs();
  if (k === 'speed') yt?.setPlaybackRate?.(prefs.speed);
  if (k === 'captions' && yt) captions();
});
window.onpopstate = () => { busy = false; $('#sheet').hidden = true; closePlayer(); };

/* ---------- Start: app-open ad on 1st, 3rd, 5th... open ---------- */
savePrefs(); show('home');
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
const opens = store.get('opens', 0) + 1;
store.set('opens', opens);
(async () => {
  if (opens % 2 === 1) await showAd();
  const p = new URLSearchParams(location.search); // Android "Share to TubeBox"
  const id = videoId(`${p.get('url')} ${p.get('text')}`);
  if (id) openLink(id);
})();
