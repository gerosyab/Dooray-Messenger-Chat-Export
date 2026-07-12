const $ = (id) => document.getElementById(id);

const channelEl = $('channel');
const statusEl = $('status');
const exportBtn = $('export');
const widthEl = $('width');
const qualityEl = $('quality');
const untilDateEl = $('untilDate');

function localYmd(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function defaultUntilDate() {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  // toISOString()는 UTC라 KST에서 하루 밀림 → 로컬 날짜 사용
  return localYmd(d);
}
untilDateEl.value = defaultUntilDate();
untilDateEl.max = localYmd(new Date());

function clampUntilDate(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return defaultUntilDate();
  const today = localYmd(new Date());
  const toTs = (s) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return toTs(ymd) > toTs(today) ? today : ymd;
}

const fabOptEl = $('opt-fab');

async function loadFabPref() {
  try {
    const { showFab } = await chrome.storage.local.get({ showFab: true });
    fabOptEl.checked = showFab !== false;
  } catch (_) {
    fabOptEl.checked = true;
  }
}

async function saveFabPref(show) {
  await chrome.storage.local.set({ showFab: !!show });
  try {
    await sendToTab({ type: 'SET_FAB_VISIBLE', show: !!show });
  } catch (_) {
    // 메신저 탭 없으면 무시 — 다음 로드 시 storage 반영
  }
}

fabOptEl.addEventListener('change', () => {
  saveFabPref(fabOptEl.checked);
});

widthEl.addEventListener('input', () => {
  $('width-val').textContent = widthEl.value;
});
qualityEl.addEventListener('input', () => {
  $('quality-val').textContent = String(qualityEl.value);
});

function setStatus(text) {
  statusEl.textContent = text;
}
function setBusy(v) {
  exportBtn.disabled = v;
  channelEl.disabled = v;
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0];
}

async function sendToTab(msg) {
  const tab = await getActiveTab();
  if (!tab?.id) throw new Error('활성 탭 없음');
  if (!/dooray\.com/i.test(tab.url || '')) {
    throw new Error('Dooray 메신저 탭에서 열어주세요');
  }
  try {
    return await chrome.tabs.sendMessage(tab.id, msg);
  } catch (_) {
    throw new Error('content script 미연결 — 메신저 탭을 새로고침하세요');
  }
}

async function refreshState() {
  try {
    const res = await sendToTab({ type: 'GET_STATE' });
    if (res?.channelId) channelEl.value = res.channelId;
    if (res?.status) setStatus(res.status);
    else if (res?.channelId) setStatus(`감지됨: ${res.channelId}`);
    else setStatus('채팅방을 열면 channelId가 감지됩니다');
    setBusy(!!res?.busy);
  } catch (e) {
    setStatus(String(e.message || e));
  }
}

function selectedLoadMode() {
  return document.querySelector('input[name="loadMode"]:checked')?.value || 'date';
}

exportBtn.addEventListener('click', async () => {
  const opts = {
    md: $('opt-md').checked,
    html: $('opt-html').checked,
    img: $('opt-img').checked,
    pdf: $('opt-pdf').checked,
    json: $('opt-json').checked,
    debug: $('opt-debug').checked,
    embedImages: $('opt-embed-img').checked,
    watermark: $('opt-watermark').checked,
    infoBar: $('opt-infobar').checked,
    pdfRestrict: $('opt-pdf-restrict').checked,
    showHash: $('opt-hash').checked,
    width: Math.max(560, Number(widthEl.value) || 560),
    quality: Math.min(1, Math.max(0.5, (Number(qualityEl.value) || 100) / 100)),
    channelId: channelEl.value.trim(),
    loadMode: selectedLoadMode(),
    untilDate: clampUntilDate(untilDateEl.value || defaultUntilDate()),
  };
  if (!opts.md && !opts.html && !opts.img && !opts.pdf && !opts.json) {
    setStatus('저장 형식을 하나 이상 선택하세요.');
    return;
  }
  if (!/^\d+$/.test(opts.channelId)) {
    setStatus('channelId 필요. 채팅방/팝업을 열어주세요.');
    return;
  }
  if ((opts.html || opts.img || opts.pdf) && opts.loadMode === 'date') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.untilDate)) {
      setStatus('기준일 형식: yyyy-mm-dd');
      return;
    }
    const today = localYmd(new Date());
    const toTs = (s) => {
      const [y, m, d] = s.split('-').map(Number);
      return Date.UTC(y, m - 1, d);
    };
    if (toTs(opts.untilDate) > toTs(today)) {
      setStatus(`기준일이 미래입니다. 오늘(${today}) 이하로 설정하세요.`);
      return;
    }
  }
  setBusy(true);
  setStatus(`시작… ${opts.channelId} / ${opts.loadMode}`);
  try {
    const res = await sendToTab({ type: 'START_EXPORT', opts });
    if (res?.error) {
      setStatus(`에러: ${res.error}`);
      setBusy(false);
    }
  } catch (e) {
    setStatus(String(e.message || e));
    setBusy(false);
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.source !== 'dooray-export-content') return;
  if (msg.type === 'STATUS') setStatus(msg.text);
  if (msg.type === 'CHANNEL' && msg.channelId) channelEl.value = msg.channelId;
  if (msg.type === 'BUSY') setBusy(!!msg.busy);
  if (msg.type === 'DONE' || msg.type === 'ERROR') setBusy(false);
});

loadFabPref();
refreshState();
setInterval(refreshState, 1000);
