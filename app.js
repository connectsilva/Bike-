'use strict';
const $ = id => document.getElementById(id);
const fmt = (n, d = 1) => n.toFixed(d).replace('.', ',');
const fmtTime = s => { s = Math.floor(s); return [s / 3600, s % 3600 / 60, s % 60].map(n => String(Math.floor(n)).padStart(2, '0')).join(':'); };
const RAD = Math.PI / 180;
const dist = (a, b) => Math.hypot((b.lon - a.lon) * RAD * Math.cos((a.lat + b.lat) / 2 * RAD), (b.lat - a.lat) * RAD) * 6371000;
const load = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const RIDES = 'bikeRides', DRAFT = 'bikeDraft';
const MAX_ACCURACY = 35;   // m: descarta fixes imprecisos
const MAX_SPEED = 20;      // m/s (72 km/h): descarta saltos de GPS

// ---------- Mapa ----------
const map = L.map('map').setView([-15.78, -47.93], 12);
const tiles = {
  normal: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' }),
  sat: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Tiles © Esri' })
};
let base = 'normal'; tiles.normal.addTo(map);
const line = L.polyline([], { color: '#b7f34a', weight: 5 }).addTo(map);
const viewLine = L.polyline([], { color: '#ffffff', weight: 4, dashArray: '6 8' }).addTo(map);
let marker = null, follow = true;
map.on('dragstart', () => { follow = false; $('locate').classList.remove('on'); });

// ---------- Estado ----------
const blank = () => ({ points: [], distance: 0, elapsed: 0, max: 0, gain: 0 });
let r = blank(), state = 'idle', watch = null, timer = null, startedAt = 0, speed = 0, lastFix = null, refAlt = null, wake = null;
let rides = load(RIDES) || [];

const totalTime = () => r.elapsed + (state === 'recording' ? (Date.now() - startedAt) / 1000 : 0);
const msg = t => { $('message').textContent = t; };

function renderStats() {
  const t = totalTime();
  $('distance').textContent = fmt(r.distance / 1000, 2);
  $('duration').textContent = fmtTime(t);
  $('speed').textContent = fmt(speed);
  $('avg').textContent = fmt((r.distance / 1000) / (Math.max(1, t) / 3600));
  $('max').textContent = fmt(r.max);
  $('gain').textContent = Math.round(r.gain);
}
function setState(s) {
  state = s;
  $('start').disabled = s !== 'idle';
  $('pause').disabled = s === 'idle';
  $('finish').disabled = s === 'idle';
  $('start').textContent = '▶  INICIAR PEDAL';
  $('pause').textContent = s === 'paused' ? '▶  RETOMAR' : 'Ⅱ  PAUSAR';
}
const saveDraft = () => save(DRAFT, { ...r, elapsed: totalTime() });

// ---------- Tela ligada (Wake Lock) ----------
async function lockScreen() { try { if ('wakeLock' in navigator && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch {} }
function unlockScreen() { try { wake && wake.release(); } catch {} wake = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (state === 'recording') lockScreen(); renderStats(); } });

// ---------- GPS ----------
function gpsError(e) {
  $('gpsStatus').textContent = 'GPS INDISPONÍVEL';
  msg(e.code === 1 ? 'Permissão de localização negada. Ative a localização do navegador.' : 'Não foi possível obter GPS. Verifique o sinal e tente novamente.');
}
function startGPS() {
  if (watch !== null) return true;
  if (!('geolocation' in navigator)) { msg('Este navegador não oferece GPS.'); return false; }
  watch = navigator.geolocation.watchPosition(acceptPosition, gpsError, { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 });
  return true;
}
function stopGPS() { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; }

function acceptPosition(pos) {
  const c = pos.coords, now = pos.timestamp || Date.now();
  const p = { lat: c.latitude, lon: c.longitude, time: now, alt: c.altitude };
  $('gpsStatus').textContent = `GPS ±${Math.round(c.accuracy)} m`;
  $('mapHint').textContent = c.accuracy > MAX_ACCURACY ? 'Sinal GPS fraco' : 'Localização atualizada';
  if (c.altitude != null) $('altitude').textContent = Math.round(c.altitude);
  const ll = [p.lat, p.lon];
  if (marker) marker.setLatLng(ll); else marker = L.circleMarker(ll, { radius: 7, color: '#b7f34a', fillColor: '#b7f34a', fillOpacity: 1 }).addTo(map);
  if (follow) map.setView(ll, Math.max(map.getZoom(), 16));
  if (state !== 'recording' || c.accuracy > MAX_ACCURACY) return;

  if (lastFix) {
    const d = dist(lastFix, p), dt = (now - lastFix.time) / 1000;
    if (dt <= 0 || d / dt > MAX_SPEED) return;                 // salto impossível
    if (d < Math.max(3, c.accuracy * 0.4)) { speed = 0; renderStats(); return; } // parado / ruído
    r.distance += d;
    const v = c.speed != null ? c.speed * 3.6 : d / dt * 3.6;
    speed = Math.max(0, speed * 0.4 + v * 0.6);                // suaviza
    r.max = Math.max(r.max, speed);
  }
  if (c.altitude != null) {                                    // ganho de altitude com histerese de 3 m
    if (refAlt === null) refAlt = c.altitude;
    else if (c.altitude - refAlt >= 3) { r.gain += c.altitude - refAlt; refAlt = c.altitude; }
    else if (refAlt - c.altitude >= 3) refAlt = c.altitude;
  }
  r.points.push({ lat: p.lat, lon: p.lon, time: new Date(now).toISOString(), alt: c.altitude });
  line.addLatLng(ll);
  lastFix = p;
  if (r.points.length % 5 === 0) saveDraft();
  renderStats();
}

// ---------- Controles ----------
function begin() {
  if (!window.isSecureContext) { msg('Para usar GPS, abra o app por HTTPS ou localhost.'); return; }
  if (!startGPS()) return;
  if (state === 'idle') { r = blank(); line.setLatLngs([]); viewLine.setLatLngs([]); refAlt = null; follow = true; $('locate').classList.add('on'); }
  lastFix = null; speed = 0; startedAt = Date.now();
  setState('recording'); timer = setInterval(renderStats, 500); lockScreen();
  msg('Gravando seu pedal. A tela é mantida ligada para não perder o GPS.');
}
function halt() {
  if (state === 'recording') r.elapsed += (Date.now() - startedAt) / 1000;
  clearInterval(timer); unlockScreen(); speed = 0; lastFix = null;
}
$('start').onclick = begin;
$('pause').onclick = () => {
  if (state === 'paused') return begin();
  if (state !== 'recording') return;
  halt(); setState('paused'); saveDraft(); renderStats(); msg('Pedal pausado.');
};
$('finish').onclick = () => {
  if (state === 'idle') return;
  halt(); stopGPS(); setState('idle'); renderStats();
  localStorage.removeItem(DRAFT);
  if (r.points.length < 2) { msg('Percurso muito curto. Nenhum pedal foi salvo.'); return; }
  rides.unshift({ id: Date.now(), date: new Date().toISOString(), distance: r.distance, duration: r.elapsed, max: r.max, gain: r.gain, points: r.points });
  if (!save(RIDES, rides)) msg('Armazenamento cheio! Exporte o GPX e exclua pedais antigos.');
  else msg(`Pedal salvo: ${fmt(r.distance / 1000, 2)} km em ${fmtTime(r.elapsed)}.`);
  renderRides();
};
$('mapType').onclick = () => {
  map.removeLayer(tiles[base]); base = base === 'normal' ? 'sat' : 'normal'; tiles[base].addTo(map);
  $('mapType').textContent = base === 'sat' ? 'MAPA NORMAL' : 'SATÉLITE';
};
$('locate').onclick = () => {
  if (!startGPS()) return;
  follow = true; $('locate').classList.add('on');
  if (marker) map.setView(marker.getLatLng(), 16); else msg('Aguardando uma posição GPS.');
};

// ---------- Histórico ----------
function exportGPX(x) {
  const trk = x.points.map(p => `<trkpt lat="${p.lat}" lon="${p.lon}"><time>${p.time}</time>${p.alt != null ? `<ele>${p.alt}</ele>` : ''}</trkpt>`).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Bike Tracker" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Pedal ${new Date(x.date).toLocaleString('pt-BR')}</name><trkseg>${trk}</trkseg></trk></gpx>`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([xml], { type: 'application/gpx+xml' }));
  a.download = `pedal-${x.id}.gpx`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function renderRides() {
  const km = rides.reduce((s, x) => s + x.distance, 0) / 1000;
  $('rideCount').textContent = `${rides.length} registro${rides.length === 1 ? '' : 's'} · ${fmt(km, 1)} km`;
  $('rides').innerHTML = rides.length ? '' : '<div class="empty">Seus pedais salvos aparecerão aqui.</div>';
  for (const x of rides) {
    const el = document.createElement('article'); el.className = 'ride';
    el.innerHTML = `<div class="ridehead"><b>${fmt(x.distance / 1000, 2)} km</b><span>${new Date(x.date).toLocaleString('pt-BR')}</span></div>
      <div class="rideinfo"><span>Tempo <strong>${fmtTime(x.duration)}</strong></span><span>Média <strong>${fmt(x.distance / 1000 / (Math.max(1, x.duration) / 3600))} km/h</strong></span>${x.max ? `<span>Máx <strong>${fmt(x.max)} km/h</strong></span>` : ''}${x.gain ? `<span>Subida <strong>${Math.round(x.gain)} m</strong></span>` : ''}</div>
      <div class="rideactions"><button data-act="view" data-id="${x.id}">VER NO MAPA</button><button data-act="gpx" data-id="${x.id}">EXPORTAR GPX</button><button data-act="del" data-id="${x.id}">EXCLUIR</button></div>`;
    $('rides').appendChild(el);
  }
}
$('rides').addEventListener('click', e => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const x = rides.find(q => q.id == b.dataset.id); if (!x) return;
  if (b.dataset.act === 'gpx') exportGPX(x);
  else if (b.dataset.act === 'view') {
    if (state !== 'idle') return msg('Finalize o pedal atual antes de ver outro no mapa.');
    follow = false; $('locate').classList.remove('on');
    viewLine.setLatLngs(x.points.map(p => [p.lat, p.lon])); map.fitBounds(viewLine.getBounds(), { padding: [30, 30] });
    $('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
  } else if (b.dataset.act === 'del' && confirm('Excluir este pedal salvo?')) {
    rides = rides.filter(q => q !== x); save(RIDES, rides); viewLine.setLatLngs([]); renderRides();
  }
});

// ---------- Instalação e Service Worker ----------
let deferred = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('install').hidden = false; });
$('install').onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('install').hidden = true; };
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});

// ---------- Início: recupera pedal interrompido ----------
setState('idle'); renderRides();
const draft = load(DRAFT);
if (draft && draft.points && draft.points.length > 1 && confirm('Há um pedal em andamento que não foi finalizado. Deseja recuperá-lo?')) {
  r = { ...blank(), ...draft }; r.points.forEach(p => line.addLatLng([p.lat, p.lon]));
  setState('paused'); map.fitBounds(line.getBounds(), { padding: [30, 30] }); renderStats(); msg('Pedal recuperado. Toque em RETOMAR para continuar.');
} else localStorage.removeItem(DRAFT);
