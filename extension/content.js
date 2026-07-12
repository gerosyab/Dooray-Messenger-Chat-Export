/**
 * Content script: 실제 Dooray UI 스크롤 로딩 + DOM 스냅샷/캡처 + API(MD/JSON) 브리지
 */
(() => {
  if (window.__DOORAY_EXPORT_UI__) return;
  window.__DOORAY_EXPORT_UI__ = true;

  let lastChannelId = '';
  let busy = false;
  let lastStatus = '대기 중 — 채팅방을 여세요';
  let pendingOpts = null;
  let debug = true;
  let apiResult = null;
  let exportT0 = 0;

  /** url → Promise<dataUrl> — 프로필/이모지/CSS 자산 전역 1회 */
  const assetCache = new Map();
  const avatarFallbackCache = new Map();

  function log(...args) {
    if (!debug) return;
    const ms = exportT0 ? `+${Math.round(performance.now() - exportT0)}ms` : '';
    console.log('[DoorayExport]', ms, ...args);
  }

  async function timed(label, fn) {
    const a = performance.now();
    log(`▶ ${label}`);
    try {
      return await fn();
    } finally {
      log(`◀ ${label} ${Math.round(performance.now() - a)}ms`);
    }
  }

  function setStatus(text) {
    lastStatus = text;
    log('status:', text);
    updateOverlay(text);
    updatePanelStatus(text);
    chrome.runtime.sendMessage({ source: 'dooray-export-content', type: 'STATUS', text }).catch(() => {});
  }

  function setBusy(v) {
    busy = v;
    showOverlay(v);
    const fab = document.getElementById('dooray-export-fab');
    const btn = document.getElementById('dx-export-btn');
    if (fab) fab.disabled = v;
    if (btn) btn.disabled = v;
    chrome.runtime.sendMessage({ source: 'dooray-export-content', type: 'BUSY', busy: v }).catch(() => {});
  }

  let overlayEl = null;
  let overlayMsg = null;
  let overlayBar = null;
  let overlayFill = null;
  let panelEl = null;
  let panelStatusEl = null;
  let exportPhase = { step: 0, total: 1, label: '' };

  function ensureOverlay() {
    if (overlayEl) return;
    overlayEl = document.createElement('div');
    overlayEl.id = 'dooray-export-overlay';
    overlayEl.innerHTML = `
      <div class="dx-card">
        <div class="dx-card-title">Dooray Export 진행 중</div>
        <div class="dx-card-sub">창을 닫거나 새로고침하지 마세요</div>
        <div class="dx-bar"><i></i></div>
        <pre class="dx-msg"></pre>
      </div>`;
    document.documentElement.appendChild(overlayEl);
    overlayMsg = overlayEl.querySelector('.dx-msg');
    overlayBar = overlayEl.querySelector('.dx-bar');
    overlayFill = overlayEl.querySelector('.dx-bar > i');
  }

  function showOverlay(on) {
    ensureOverlay();
    overlayEl.classList.toggle('show', !!on);
    if (!on) {
      overlayBar?.classList.remove('determinate');
      if (overlayFill) overlayFill.style.width = '30%';
    }
  }

  function updateOverlay(text) {
    if (!overlayEl?.classList.contains('show')) return;
    if (overlayMsg) overlayMsg.textContent = text || '';
    if (exportPhase.total > 1 && overlayFill && overlayBar) {
      overlayBar.classList.add('determinate');
      const pct = Math.min(99, Math.round((exportPhase.step / exportPhase.total) * 100));
      overlayFill.style.width = pct + '%';
    }
  }

  function updatePanelStatus(text) {
    if (panelStatusEl) panelStatusEl.textContent = text || '';
  }

  function setExportPhase(step, total, label) {
    exportPhase = { step, total: Math.max(1, total), label: label || '' };
    if (label) setStatus(label);
    else updateOverlay(lastStatus);
  }

  function syncChannel(channelId) {
    if (!channelId) return;
    lastChannelId = channelId;
    chrome.runtime
      .sendMessage({ source: 'dooray-export-content', type: 'CHANNEL', channelId })
      .catch(() => {});
    syncPanelChannel();
    if (!busy) setStatus(`감지됨: ${channelId}`);
  }

  function detectChannelFromUrl() {
    const m = location.pathname.match(/\/messenger\/popup\/(\d+)/);
    if (m) syncChannel(m[1]);
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function downloadBlob(filename, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.documentElement.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  function downloadText(filename, text, mime) {
    downloadBlob(filename, new Blob([text], { type: mime || 'text/plain;charset=utf-8' }));
  }

  function findScrollArea() {
    return (
      document.querySelector('.js-scroll-area') ||
      document.querySelector('[class*="js-scroll-area"]')
    );
  }

  function findChatRoot(scrollArea) {
    // 헤더+스크롤+입력창 포함한 채팅 패널
    return (
      scrollArea?.closest('.sc-gacfCG') ||
      scrollArea?.parentElement?.parentElement ||
      scrollArea
    );
  }

  function countLogs(root) {
    return (root || document).querySelectorAll('[data-logid]').length;
  }

  function ymdToTs(ymd) {
    return Date.parse(`${ymd}T00:00:00+09:00`);
  }

  function extractYmd(text) {
    const m = String(text || '').match(/(\d{4})\.(\d{2})\.(\d{2})/);
    if (!m) return null;
    return `${m[1]}-${m[2]}-${m[3]}`;
  }

  /** 스크롤 영역 안의 날짜 헤더만 (문서 전역 X) */
  function parseDayLabels(root) {
    const scope = root || findScrollArea() || document;
    const labels = [
      ...scope.querySelectorAll('.RMJ3J, .Zr6hG, .lo30l'),
    ];
    const days = [];
    const seen = new Set();
    for (const el of labels) {
      const date = extractYmd(el.textContent);
      if (!date || seen.has(date)) continue;
      seen.add(date);
      days.push({ el, date, ts: ymdToTs(date) });
    }
    days.sort((a, b) => a.ts - b.ts);
    return days;
  }

  function oldestLoadedDate(root) {
    const days = parseDayLabels(root);
    return days.length ? days[0].date : null;
  }

  /**
   * 클론 DOM에서 untilDate 미만 날짜 섹션 제거.
   * 구조: .js-scroll-area > (.RMJ3J 날짜 | [data-logid] 메시지)* 형제
   * → 날짜 헤더 기준으로 섹션 단위 drop. 결과 일관성 확보.
   */
  function pruneCloneBeforeDate(clone, untilDate) {
    if (!untilDate || !/^\d{4}-\d{2}-\d{2}$/.test(untilDate)) return { removed: 0 };
    const untilTs = ymdToTs(untilDate);
    const area =
      clone.querySelector('.js-scroll-area') ||
      clone.querySelector('[class*="js-scroll-area"]') ||
      clone;
    const kids = [...area.children];
    let drop = false;
    let removed = 0;
    let keptDays = [];
    let droppedDays = [];

    for (const child of kids) {
      const isDay =
        child.classList?.contains('RMJ3J') ||
        child.querySelector?.('.Zr6hG, .lo30l') ||
        child.classList?.contains('Zr6hG') ||
        child.classList?.contains('lo30l');
      if (isDay) {
        const date = extractYmd(child.textContent);
        if (date) {
          drop = ymdToTs(date) < untilTs;
          (drop ? droppedDays : keptDays).push(date);
        }
      }
      if (drop) {
        child.remove();
        removed += 1;
      }
    }
    log('pruneBeforeDate', { untilDate, removed, droppedDays, keptDays });
    return { removed, droppedDays, keptDays };
  }

  /** 위로 스크롤 트리거 후 로그 증가 대기 */
  async function triggerLoadOlder(area) {
    const before = countLogs(area);
    const beforeH = area.scrollHeight;
    area.scrollTop = Math.min(80, area.scrollHeight);
    await sleep(40);
    area.scrollTop = 0;
    for (let i = 0; i < 16; i++) {
      await sleep(80);
      if (countLogs(area) > before || area.scrollHeight > beforeH) {
        await sleep(180);
        return true;
      }
    }
    return false;
  }

  /**
   * 위로 스크롤해서 과거 로딩.
   * date 모드:
   *  - 날짜 헤더 나올 때까지 계속
   *  - oldest > untilDate → 더 로딩
   *  - oldest <= untilDate → 중단 (이후 clone에서 until 미만 prune)
   * 이미 훨씬 과거까지 로드돼 있어도 OK — prune이 결과 맞춤
   */
  async function scrollLoadHistory(opts) {
    const area = findScrollArea();
    if (!area) throw new Error('.js-scroll-area 없음 — 채팅방을 연 상태인지 확인');

    if (opts.loadMode === 'loaded') {
      setStatus(`로딩된 메시지만 사용 (${countLogs(area)}건)`);
      return { area, loaded: countLogs(area), oldest: oldestLoadedDate(area) };
    }

    const untilDate =
      opts.loadMode === 'date' && opts.untilDate ? opts.untilDate : null;
    const untilTs = untilDate ? ymdToTs(untilDate) : null;

    let stable = 0;
    let guard = 0;
    const MAX = opts.loadMode === 'all' ? 800 : 500;

    setStatus(
      `과거 로딩 시작… mode=${opts.loadMode}` +
        (untilDate ? ` until=${untilDate}` : '')
    );

    while (guard++ < MAX) {
      area.scrollTop = 0;
      await sleep(120);

      const count = countLogs(area);
      const scrollH = area.scrollHeight;
      const days = parseDayLabels(area);
      const oldest = days.length ? days[0].date : null;
      const newest = days.length ? days[days.length - 1].date : null;

      setStatus(
        `스크롤 #${guard}: logs=${count} oldest=${oldest || '(날짜대기)'} newest=${newest || '-'} days=${days.length}` +
          (untilDate ? ` / until=${untilDate}` : '')
      );
      log('scroll', { guard, count, oldest, newest, dayCount: days.length, scrollH, untilDate });

      // date 모드 도달 판정: 가장 과거 헤더가 기준일 이하
      if (untilTs != null && oldest) {
        if (ymdToTs(oldest) <= untilTs) {
          setStatus(
            `기준일 도달: oldest=${oldest} <= ${untilDate} (이후 ${untilDate} 미만 섹션 제거)`
          );
          break;
        }
      }

      // 날짜 없으면 계속 로딩 (stable 무시)
      if (untilTs != null && !oldest) {
        const grew = await triggerLoadOlder(area);
        if (!grew) stable += 1;
        else stable = 0;
        if (stable >= 20) {
          setStatus(`날짜 헤더 없음·로딩 정체. logs=${count}`);
          break;
        }
        continue;
      }

      const grew = await triggerLoadOlder(area);
      if (!grew) stable += 1;
      else stable = 0;

      const stableLimit = untilTs != null ? 12 : 8;
      if (stable >= stableLimit) {
        setStatus(
          `더 이상 과거 없음 (stable=${stable}). logs=${count} oldest=${oldest || '-'}` +
            (untilDate && oldest && ymdToTs(oldest) > untilTs
              ? ` ※기준일(${untilDate})보다 과거 없음 — 전체 유지`
              : '')
        );
        break;
      }
    }

    return { area, loaded: countLogs(area), oldest: oldestLoadedDate(area) };
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(fr.error || new Error('FileReader failed'));
      fr.readAsDataURL(blob);
    });
  }

  function resolveExportImageUrl(url) {
    if (!url) return url;
    return String(url)
      .replace(/([?&])isThumb=true(&|$)/gi, (_, sep, tail) => (tail === '&' ? sep : ''))
      .replace(/\?&/g, '?')
      .replace(/\?$/, '');
  }

  function resolveImgUrl(img) {
    const cur = img.currentSrc || img.getAttribute('src') || '';
    if (cur && !cur.startsWith('data:image/gif') && !isTinyPlaceholder(cur)) {
      try {
        return resolveExportImageUrl(new URL(cur, location.origin).href);
      } catch (_) {
        return resolveExportImageUrl(cur);
      }
    }
    const ds =
      img.getAttribute('data-src') ||
      img.closest('[data-src]')?.getAttribute('data-src') ||
      '';
    if (!ds) return '';
    try {
      return resolveExportImageUrl(new URL(ds, location.origin).href);
    } catch (_) {
      return resolveExportImageUrl(ds);
    }
  }

  function isTinyPlaceholder(src) {
    // 1x1 transparent gif / 빈 플레이스홀더
    return (
      typeof src === 'string' &&
      src.startsWith('data:image/gif') &&
      src.length < 120
    );
  }

  function findNearbyDisplayName(img) {
    const row = img.closest('[data-logid]') || img.closest('.sc-gpHHfC') || img.parentElement;
    if (!row) return '';
    const nameEl =
      row.querySelector('.E2pwH') ||
      row.querySelector('.R2Gwc .E2pwH') ||
      row.querySelector('[class*="member-name"]');
    return (nameEl?.textContent || '').trim();
  }

  /** Dooray 기본 빈 프로필과 비슷한 중성 아바타 (이니셜 아님) */
  function defaultAvatarDataUrl(_name, size = 64) {
    const key = `dooray-empty@${size}`;
    if (avatarFallbackCache.has(key)) return avatarFallbackCache.get(key);
    const r = Math.round(size / 2);
    const head = Math.round(size * 0.22);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
      `<circle cx="${r}" cy="${r}" r="${r}" fill="#c5cad3"/>` +
      `<circle cx="${r}" cy="${Math.round(size * 0.38)}" r="${head}" fill="#fff"/>` +
      `<ellipse cx="${r}" cy="${Math.round(size * 0.82)}" rx="${Math.round(size * 0.32)}" ry="${Math.round(size * 0.28)}" fill="#fff"/>` +
      `</svg>`;
    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    avatarFallbackCache.set(key, dataUrl);
    return dataUrl;
  }

  function looksLikeAvatar(img, url) {
    return (
      /profile-image/i.test(url || '') ||
      !!img?.closest?.('[data-src*="profile-image"]') ||
      /\b(kmVgiY|TgrfX|kbBRGF)\b/.test(img?.className || '')
    );
  }

  /** 동일 URL은 Promise 1개만 — 메시지 N개여도 fetch 1회 */
  function cachedAsset(url, factory) {
    if (!url) return Promise.reject(new Error('empty url'));
    if (assetCache.has(url)) return assetCache.get(url);
    const p = Promise.resolve()
      .then(factory)
      .catch((e) => {
        assetCache.delete(url);
        throw e;
      });
    assetCache.set(url, p);
    return p;
  }

  async function fetchAndMaybeCompress(url, opts) {
    return cachedAsset(url, async () => {
      const res = await fetch(url, { credentials: 'include', cache: 'force-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (blob.size > 0 && blob.size < 80 && /image\/gif/i.test(blob.type || '')) {
        throw new Error('empty placeholder blob');
      }
      if (blob.size <= (opts?.skipCompressUnder || 12_000)) {
        return blobToDataUrl(blob);
      }
      return compressImageBlob(blob, opts);
    });
  }

  /**
   * 이미지 임베드: URL별 1회 fetch → 같은 프로필 쓰는 메시지 전부에 재사용
   */
  async function embedImagesAsDataUrl(root, { concurrency = 10 } = {}) {
    const imgs = [...root.querySelectorAll('img')];
    const byUrl = new Map();
    let fallbacks = 0;
    let skippedData = 0;

    for (const img of imgs) {
      const url = resolveImgUrl(img);
      const name = findNearbyDisplayName(img);
      const isAvatar = looksLikeAvatar(img, url);

      // 빈 프로필(h=d41d8…)도 Dooray URL 그대로 fetch — 서버 기본 아바타 사용.
      // 예전엔 여기서 이니셜 SVG로 바꿔서 실화면과 달랐음.
      if (!url || isTinyPlaceholder(url)) {
        if (isAvatar || (!url && looksLikeAvatar(img, ''))) {
          img.src = defaultAvatarDataUrl(name || '?', 64);
          img.removeAttribute('srcset');
          img.style.display = 'block';
          img.style.objectFit = 'cover';
          fallbacks += 1;
        }
        continue;
      }

      if (url.startsWith('data:') && !isTinyPlaceholder(url)) {
        skippedData += 1;
        continue;
      }

      if (!byUrl.has(url)) byUrl.set(url, { imgs: [], name, isAvatar });
      const g = byUrl.get(url);
      g.imgs.push(img);
      if (!g.name && name) g.name = name;
      g.isAvatar = g.isAvatar || isAvatar;
    }

    const entries = [...byUrl.entries()];
    log('embedImages unique', {
      imgs: imgs.length,
      uniqueUrls: entries.length,
      alreadyData: skippedData,
      fallbacksEarly: fallbacks,
    });

    let done = 0;
    for (let i = 0; i < entries.length; i += concurrency) {
      await Promise.all(
        entries.slice(i, i + concurrency).map(async ([url, g]) => {
          try {
            const dataUrl = await fetchAndMaybeCompress(url, {
              ...compressOptsFor(url, g.imgs[0]),
              skipCompressUnder: skipCompressUnderFor(url),
            });
            for (const img of g.imgs) {
              img.src = dataUrl;
              img.removeAttribute('srcset');
              img.style.display = 'block';
            }
          } catch (e) {
            log('img embed fail', url, e.message || e);
            if (g.isAvatar) {
              const fb = defaultAvatarDataUrl(g.name || '?', 64);
              for (const img of g.imgs) {
                img.src = fb;
                img.removeAttribute('srcset');
                img.style.display = 'block';
                img.style.objectFit = 'cover';
              }
              fallbacks += g.imgs.length;
            }
          } finally {
            done += 1;
          }
        })
      );
      if (done % 10 === 0 || done === entries.length) {
        setStatus(`이미지 임베드 unique ${done}/${entries.length} (img ${imgs.length})`);
      }
    }
    log('embedImages done', {
      imgs: imgs.length,
      unique: entries.length,
      cacheSize: assetCache.size,
      fallbacks,
    });
  }

  function compressOptsFor(url, img) {
    if (/static_images\/emoji|emoji\//i.test(url)) {
      return { maxEdge: 40, mime: 'image/png', quality: 0.9 };
    }
    if (/profile-image/i.test(url) || /\b(kmVgiY|TgrfX|kbBRGF)\b/.test(img?.className || '')) {
      return { maxEdge: 64, mime: 'image/jpeg', quality: 0.7 };
    }
    if (/\/messenger\/v\d+\/api\/channel\/[^/]+\/file\//i.test(url)) {
      return { maxEdge: 2400, mime: 'image/jpeg', quality: 0.9 };
    }
    if (/\/file\//i.test(url)) {
      return { maxEdge: 1920, mime: 'image/jpeg', quality: 0.88 };
    }
    return { maxEdge: 480, mime: 'image/jpeg', quality: 0.8 };
  }

  function skipCompressUnderFor(url) {
    if (/\/messenger\/v\d+\/api\/channel\/[^/]+\/file\//i.test(url)) return 2_000_000;
    if (/profile-image|emoji/i.test(url)) return 30_000;
    return 12_000;
  }

  function applyServerImageUrls(root) {
    root.querySelectorAll('img').forEach((img) => {
      const url = resolveImgUrl(img);
      // 빈 프로필 URL도 서버 링크로 유지 (Dooray 기본 아바타)
      if (!url || isTinyPlaceholder(url)) return;
      img.setAttribute('src', url);
      img.removeAttribute('srcset');
      img.style.display = 'block';
    });
    root.querySelectorAll('[data-src]').forEach((el) => {
      const ds = el.getAttribute('data-src');
      if (!ds) return;
      try {
        el.setAttribute('data-src', resolveExportImageUrl(new URL(ds, location.origin).href));
      } catch (_) {
        el.setAttribute('data-src', resolveExportImageUrl(ds));
      }
    });
  }

  function fixChatImageSizing(root) {
    root.querySelectorAll('[data-src*="/file/"]').forEach((wrap) => {
      const img = wrap.querySelector('img');
      if (!img) return;
      const w = wrap.getAttribute('width');
      const h = wrap.getAttribute('height');
      if (w) wrap.style.width = /px$/.test(w) ? w : `${w}px`;
      if (h) wrap.style.height = /px$/.test(h) ? h : `${h}px`;
      wrap.style.maxWidth = 'none';
      wrap.style.flexShrink = '0';
      img.style.width = '100%';
      img.style.height = '100%';
      img.style.maxWidth = '100%';
      img.style.maxHeight = '100%';
      img.style.objectFit = 'contain';
      img.style.display = 'block';
    });
  }

  async function compressImageBlob(blob, opts = {}) {
    const maxEdge = opts.maxEdge || 240;
    const mime = opts.mime || 'image/jpeg';
    const quality = opts.quality ?? 0.72;
    if (/svg|gif/i.test(blob.type || '') && blob.size < 20_000) {
      return blobToDataUrl(blob);
    }
    try {
      const bmp = await createImageBitmap(blob);
      const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height, 1));
      const w = Math.max(1, Math.round(bmp.width * scale));
      const h = Math.max(1, Math.round(bmp.height * scale));
      if (scale === 1 && blob.size < 8_000) {
        bmp.close();
        return blobToDataUrl(blob);
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (mime === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(bmp, 0, 0, w, h);
      bmp.close();
      return canvas.toDataURL(mime, quality);
    } catch (_) {
      return blobToDataUrl(blob);
    }
  }

  /**
   * cssRules 기반 수집 (시각 결과 안정) + URL은 CSS 변수 1회로 용량 유지
   */
  async function collectPageCssText() {
    const chunks = [];
    const seen = new Set();
    for (const sheet of [...document.styleSheets]) {
      let text = '';
      try {
        const rules = sheet.cssRules;
        if (!rules) continue;
        for (const rule of rules) {
          const t = rule.cssText || '';
          if (!t || !shouldKeepCssRule(t)) continue;
          text += t + '\n';
        }
      } catch (_) {
        if (!sheet.href) continue;
        try {
          const res = await fetch(sheet.href, { credentials: 'include', cache: 'force-cache' });
          if (res.ok) text = await res.text();
        } catch (e) {
          log('css fetch fail', sheet.href, e.message || e);
        }
      }
      if (!text) continue;
      const sig = `${text.length}:${text.slice(0, 80)}:${text.slice(-40)}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      chunks.push(text);
    }
    const raw = chunks.join('\n');
    log('collectPageCss', { sheets: chunks.length, chars: raw.length });
    setStatus(`CSS 스프라이트 인라인… (${Math.round(raw.length / 1024)}KB)`);
    return await sanitizeCssForOffline(raw);
  }

  function shouldKeepCssRule(cssText) {
    if (/dooray-presentation|presentation-slide|raw-html-viewer/i.test(cssText)) return false;
    if (/@page\b/i.test(cssText)) return false;
    if (/@font-face/i.test(cssText)) return false;
    return true;
  }

  /**
   * dooray 이미지 url → CSS 변수 1회 (용량↓, 아이콘 스프라이트 유지)
   * 폰트만 제외. 필터 과도하면 레이아웃 깨짐.
   */
  async function sanitizeCssForOffline(css) {
    let out = String(css || '')
      .replace(/@import\s+[^;]+;/gi, '')
      .replace(/@font-face\s*\{[\s\S]*?\}\s*/gi, '');

    const urlRe = /url\(\s*(['"]?)([^)'"]+?)\1\s*\)/gi;
    const remotes = [];
    const seenAbs = new Set();
    let m;
    while ((m = urlRe.exec(out))) {
      const raw = m[2].trim();
      if (!raw || raw === 'none' || raw.startsWith('data:')) continue;
      try {
        const abs = new URL(raw, location.href).href;
        if (seenAbs.has(abs)) continue;
        seenAbs.add(abs);
        remotes.push(abs);
      } catch (_) {}
    }

    const toFetch = remotes.filter((abs) => {
      if (!/dooray\.com/i.test(abs) && !abs.startsWith(location.origin)) return false;
      if (/\.(woff2?|ttf|otf|eot)(\?|$)/i.test(abs)) return false;
      return true;
    });
    log('sanitizeCss urls', { total: remotes.length, fetch: toFetch.length });

    const fetched = new Map();
    const CONC = 10;
    for (let i = 0; i < toFetch.length; i += CONC) {
      await Promise.all(
        toFetch.slice(i, i + CONC).map(async (abs) => {
          try {
            const dataUrl = await cachedAsset(abs, async () => {
              const res = await fetch(abs, { credentials: 'include', cache: 'force-cache' });
              if (!res.ok) throw new Error(String(res.status));
              const blob = await res.blob();
              if (blob.size > 1_800_000) throw new Error('too large');
              return blobToDataUrl(blob);
            });
            fetched.set(abs, dataUrl);
          } catch (e) {
            log('css url fail', abs, e.message || e);
          }
        })
      );
    }

    const varNameByKey = new Map();
    const varDecls = [];
    for (const [abs, dataUrl] of fetched) {
      const name = `--dx-a${varDecls.length}`;
      varNameByKey.set(abs, name);
      varDecls.push(`${name}:url("${dataUrl}")`);
    }

    out = out.replace(urlRe, (_full, _q, raw0) => {
      const raw = String(raw0 || '').trim();
      if (!raw || raw === 'none') return 'none';
      if (raw.startsWith('data:')) return `url("${raw}")`;
      try {
        const abs = new URL(raw, location.href).href;
        if (varNameByKey.has(abs)) return `var(${varNameByKey.get(abs)})`;
      } catch (_) {}
      return 'none';
    });

    const root = varDecls.length ? `:root{${varDecls.join(';')}}\n` : '';
    const result = root + out;
    log('sanitizeCss', {
      remotes: remotes.length,
      vars: varDecls.length,
      outChars: result.length,
      outKB: Math.round(result.length / 1024),
    });
    setStatus(`CSS 완료 ${Math.round(result.length / 1024)}KB (assets ${varDecls.length})`);
    return result;
  }

  function shouldInlineCssUrl(abs) {
    if (!abs) return false;
    if (!/dooray\.com/i.test(abs) && !abs.startsWith(location.origin)) return false;
    if (/\.(woff2?|ttf|otf|eot)(\?|$)/i.test(abs)) return false;
    return true;
  }

  function fixSnapshotDom(clone) {
    // sticky 날짜 숨김 상태(.lo30l → color:transparent) 복구
    clone.querySelectorAll('.Zr6hG, .lo30l').forEach((el) => {
      el.classList.remove('lo30l');
      el.style.color = 'rgb(117, 128, 149)';
      el.style.backgroundColor = 'rgba(255, 255, 255, 0.9)';
      el.style.background = 'rgba(255, 255, 255, 0.9)';
      // 자식 전체 순회 제거 — span만
      el.querySelectorAll('span').forEach((c) => {
        c.style.color = 'rgb(117, 128, 149)';
      });
    });
    clone.querySelectorAll('.RMJ3J').forEach((el) => {
      el.style.position = 'relative';
      el.style.top = 'auto';
      el.style.zIndex = '1';
    });

    clone.querySelectorAll('.sc-cMhqgX, .sc-esOvli, .sc-bsbRJL, .sc-iuJeZd, .sc-bMvGRv, .mm20t, .lwf8D').forEach((el) => {
      el.style.height = 'auto';
      el.style.maxHeight = 'none';
      el.style.overflow = 'visible';
    });
    clone.querySelectorAll('.sc-iQNlJl, .ffPXPS, .sc-hXRMBi').forEach((el) => {
      el.style.overflow = 'visible';
      el.style.maxWidth = 'none';
      el.style.whiteSpace = 'nowrap';
    });

    clone.querySelectorAll('img').forEach((img) => {
      const url = resolveImgUrl(img);
      if (url) img.setAttribute('src', url);
    });
    clone.querySelectorAll('[data-src]').forEach((el) => {
      const ds = el.getAttribute('data-src');
      if (!ds) return;
      const abs = ds.startsWith('/') ? new URL(ds, location.origin).href : ds;
      el.setAttribute('data-src', resolveExportImageUrl(abs));
    });

    clone.querySelectorAll('.js-main-editor, [data-testid="main-editor-wrapper"], .uR_yt').forEach((n) => n.remove());

    clone.querySelectorAll('.js-scroll-area').forEach((el) => {
      el.style.overflow = 'visible';
      el.style.height = 'auto';
      el.style.maxHeight = 'none';
      el.style.width = '100%';
    });
  }

  function cloneChatForExport(chatRoot) {
    const clone = chatRoot.cloneNode(true);
    fixSnapshotDom(clone);
    return clone;
  }

  function buildOfflineHtml(clone, pageCss, meta) {
    const naturalW = Math.ceil(Math.max(meta.naturalWidth || 0, 560));
    const overrideCss = `
/* 강제 전체 흰 배경 + Dooray height:100%/overflow:hidden 무력화
   ※ background-image:none 은 컨테이너만 — ch-c-icon 스프라이트 유지 */
html, body, div[ui-view], #root,
.dx-wrap, .dx-wrap > *,
.kuuATS, .js-scroll-area, .sc-gzOgki, .sc-cjHlYL, .geyMmW,
.dx-wrap .sc-gacfCG, .dx-wrap .BNJ0V, .dx-wrap .jRDIJu, .dx-wrap .fzyxau,
.RMJ3J {
  background-color: #ffffff !important;
}
html, body, #root, .dx-wrap, .js-scroll-area, .kuuATS {
  background-image: none !important;
}
html, body, div[ui-view] {
  height: auto !important;
  min-height: 0 !important;
  max-height: none !important;
  width: 100% !important;
  overflow: visible !important;
  opacity: 1 !important;
  position: static !important;
}
body[unresolved] {
  opacity: 1 !important;
  overflow: visible !important;
  display: block !important;
  background: #ffffff !important;
}
html,body{margin:0;padding:0;background:#ffffff!important;}
.dx-meta{font:12px/1.4 "Malgun Gothic",sans-serif;color:#666;padding:8px 12px;background:#ffffff!important;border-bottom:1px solid #eee;}
.dx-wrap{
  width:${naturalW}px;min-width:${naturalW}px;max-width:none;
  margin:0 auto;background:#ffffff!important;overflow:visible!important;
  height:auto!important;min-height:100%;
}
.dx-wrap > *{width:100%!important;max-width:none!important;box-sizing:border-box!important;background:#ffffff!important;height:auto!important;overflow:visible!important;}
.kuuATS, .js-scroll-area, .sc-gzOgki, .sc-cjHlYL, .geyMmW,
.dx-wrap .sc-gacfCG, .dx-wrap .BNJ0V, .dx-wrap .jRDIJu, .dx-wrap .fzyxau {
  overflow:visible!important;height:auto!important;max-height:none!important;width:100%!important;background:#ffffff!important;
}
/* flex 자식 height:100% 체인 끊기 */
.dx-wrap [style*="height"]{max-height:none!important;}
.dx-wrap .kuuATS{height:auto!important;overflow:visible!important;background:#ffffff!important;}
/* sticky 날짜 항상 보이게 */
.RMJ3J{position:relative!important;top:auto!important;z-index:1!important;background:#ffffff!important;}
.Zr6hG,.lo30l{
  color:rgb(117,128,149)!important;
  background:#ffffff!important;
  background-color:#ffffff!important;
}
.Zr6hG *,.lo30l *{color:rgb(117,128,149)!important;}
/* 이름/시간 nowrap */
.E2pwH,.k2R2n,.k2R2n span,.SGqkl,.R2Gwc,.ZVE9n{white-space:nowrap!important;}
.k2R2n{flex:0 0 auto!important;}
.VnFiX{flex-wrap:nowrap!important;align-items:center!important;}
/* 투표 높이 고정 해제 + mention 잘림 방지 */
.sc-cMhqgX,.sc-esOvli,.sc-bsbRJL,.sc-iuJeZd,.sc-bMvGRv,.mm20t,.lwf8D{
  height:auto!important;max-height:none!important;overflow:visible!important;
}
.sc-iQNlJl,.ffPXPS,.sc-hXRMBi{overflow:visible!important;max-width:none!important;white-space:nowrap!important;}
.sc-cMhqgX{white-space:normal!important;}
/* 채팅 첨부 이미지 — 썸네일(64px)이 아닌 컨테이너 크기로 표시 */
.dx-wrap [data-src*="/file/"]{max-width:none!important;flex-shrink:0!important;}
.dx-wrap .enkLUd,.dx-wrap .cyMfDX,.dx-wrap .jCXoSX{max-width:none!important;}
.dx-wrap .ziQwa,.dx-wrap .gdAMoC,.dx-wrap .fBSsVY,.dx-wrap .iZWnQP{max-width:none!important;}
.dx-wrap [data-src*="/file/"] img{
  width:100%!important;height:100%!important;
  max-width:100%!important;max-height:100%!important;
  object-fit:contain!important;display:block!important;
}
`.trim();

    const untilInfo = meta.untilDate ? ` · until=${meta.untilDate}` : '';
    const pruneInfo =
      meta.pruned != null ? ` · pruned=${meta.pruned}` : '';
    const imageMode = meta.embedImages ? 'embedded' : 'server';

    return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=${naturalW}"/>
<title>Dooray ${meta.channelId || ''}</title>
<style>${pageCss || ''}</style>
<style>${overrideCss}</style>
</head>
<body style="background:#ffffff!important;">
<div class="dx-meta">
  channel=${meta.channelId || ''} · 수집=${meta.collectedAt} · logs=${meta.logCount} · mode=${meta.loadMode}${untilInfo}${pruneInfo} · images=${imageMode} · width=${naturalW}px
</div>
<div class="dx-wrap" style="background:#ffffff!important;">
${clone.outerHTML}
</div>
</body>
</html>`;
  }

  const TRANSPARENT_GIF =
    'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

  /** data: 아닌 외부 리소스 제거 — canvas taint 원천 차단 */
  function scrubExternalResources(root) {
    if (!root?.querySelectorAll) return;
    root.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src') || '';
      if (!src.startsWith('data:')) {
        img.setAttribute('src', TRANSPARENT_GIF);
        img.removeAttribute('srcset');
      }
    });
    root.querySelectorAll('image, use').forEach((el) => {
      for (const attr of ['href', 'xlink:href']) {
        const v = el.getAttribute(attr);
        if (v && !v.startsWith('data:') && !v.startsWith('#')) el.removeAttribute(attr);
      }
    });
    // 전체 * 순회 금지 — style에 url( 있는 것만
    root.querySelectorAll('[style*="url("]').forEach((el) => {
      const st = el.getAttribute('style');
      if (!st) return;
      el.setAttribute(
        'style',
        st.replace(/url\(\s*(['"]?)(?!data:)[^)]+\1\s*\)/gi, 'none')
      );
    });
    root.querySelectorAll('link[rel="stylesheet"], script, iframe, video, audio, object, embed').forEach((n) => n.remove());
  }

  function canvasToPng(canvas) {
    return new Promise((resolve, reject) => {
      const fail = (e) => reject(e instanceof Error ? e : new Error(String(e)));
      try {
        canvas.toBlob(
          (b) => {
            if (b) return resolve(b);
            try {
              const dataUrl = canvas.toDataURL('image/png');
              const bin = atob(dataUrl.split(',')[1] || '');
              const arr = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
              resolve(new Blob([arr], { type: 'image/png' }));
            } catch (e2) {
              fail(e2);
            }
          },
          'image/png'
        );
      } catch (e) {
        try {
          const dataUrl = canvas.toDataURL('image/png');
          const bin = atob(dataUrl.split(',')[1] || '');
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          resolve(new Blob([arr], { type: 'image/png' }));
        } catch (e2) {
          fail(e2);
        }
      }
    });
  }

  function cloneCanvasUntainted(src) {
    try {
      const ctx = src.getContext('2d');
      ctx.getImageData(0, 0, 1, 1);
      return src;
    } catch (_) {
      throw new Error(
        'Tainted canvases may not be exported (외부 이미지/CSS url 잔존). 확장 새로고침 후 재시도'
      );
    }
  }

  async function sliceAndEncode(canvas) {
    cloneCanvasUntainted(canvas);
    const MAX_H = 8000;
    const out = [];
    if (canvas.height <= MAX_H) {
      out.push({ nameSuffix: '', blob: await canvasToPng(canvas) });
      return out;
    }
    let y = 0;
    let part = 1;
    while (y < canvas.height) {
      const h = Math.min(MAX_H, canvas.height - y);
      const slice = document.createElement('canvas');
      slice.width = canvas.width;
      slice.height = h;
      const ctx = slice.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, slice.width, slice.height);
      ctx.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
      out.push({
        nameSuffix: `-p${String(part).padStart(2, '0')}`,
        blob: await canvasToPng(slice),
      });
      y += h;
      part += 1;
      if (part > 50) break;
    }
    return out;
  }

  async function captureFromHtmlDoc(html, width) {
    if (typeof html2canvas !== 'function') throw new Error('html2canvas 없음');

    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-same-origin');
    iframe.style.cssText = [
      'position:fixed',
      'left:0',
      'top:0',
      `width:${width}px`,
      'height:900px',
      'opacity:0.01',
      'pointer-events:none',
      'border:0',
      'z-index:2147483645',
      'background:#ffffff',
    ].join(';');

    const loaded = new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('iframe load timeout')), 20000);
      iframe.onload = () => {
        clearTimeout(t);
        resolve();
      };
      iframe.onerror = () => {
        clearTimeout(t);
        reject(new Error('iframe load error'));
      };
    });

    document.documentElement.appendChild(iframe);
    iframe.srcdoc = html;

    try {
      await loaded;
      await sleep(200);
      const idoc = iframe.contentDocument;
      const target = idoc?.querySelector('.dx-wrap') || idoc?.body;
      if (!target) throw new Error('iframe target 없음');

      scrubExternalResources(idoc);
      scrubExternalResources(target);

      // 캡처 폭에 맞춰 레이아웃 고정 (naturalW로 넓게 깔린 뒤 축소하면 글자 뭉개짐)
      if (target.classList?.contains('dx-wrap') || target.querySelector) {
        const wrap = idoc.querySelector('.dx-wrap') || target;
        wrap.style.width = width + 'px';
        wrap.style.minWidth = width + 'px';
        wrap.style.maxWidth = width + 'px';
      }

      const fullH = Math.max(target.scrollHeight, target.offsetHeight, 100);
      const fullW = width;
      iframe.style.width = width + 'px';
      iframe.style.height = fullH + 'px';
      await sleep(80);

      // PNG는 무손실이어도 scale<1 축소면 글자 깨짐 → 2x(레티나)로 캡처
      const dpr = Math.max(2, Math.min(3, window.devicePixelRatio || 2));
      const scale = dpr;
      log('captureFromHtml', { fullW, fullH, scale, textLen: (target.innerText || '').length });
      setStatus(`캡처 중… ${fullW}x${fullH} @${scale}x`);

      const canvas = await timed('html2canvas', () =>
        html2canvas(target, {
          backgroundColor: '#ffffff',
          scale,
          useCORS: false,
          allowTaint: false,
          logging: false,
          scrollX: 0,
          scrollY: 0,
          width: fullW,
          height: fullH,
          windowWidth: fullW,
          windowHeight: fullH,
          foreignObjectRendering: false,
          imageTimeout: 4000,
          onclone: (_doc, cloned) => scrubExternalResources(cloned),
        })
      );

      log('canvas', { w: canvas.width, h: canvas.height, scale });
      return { canvas, fullW, fullH, scale };
    } finally {
      iframe.remove();
    }
  }

  function getExtVersion() {
    try {
      return chrome.runtime.getManifest()?.version || '0';
    } catch (_) {
      return '0';
    }
  }

  async function finalizeCaptureCanvas(canvas, opts, pageInfo = {}) {
    const Seal = window.DoorayCaptureSeal;
    if (!Seal) throw new Error('capture-seal 미로드');
    const captureId = Seal.createCaptureId();
    const exportedAt = Seal.formatExportStamp();
    const sealed = await Seal.sealCanvas(canvas, {
      captureId,
      exportedAt,
      watermark: opts.watermark !== false,
      infoBar: opts.infoBar !== false,
      computeHash: opts.showHash !== false,
      extensionVersion: getExtVersion(),
      pageUrl: location.href,
      origin: location.origin,
      pageLabel: pageInfo.pageLabel || '',
      serviceName: Seal.EXT_NAME,
    });
    return sealed;
  }

  async function prepareExportHtml(chatRoot, meta) {
    const naturalWidth = Math.max(
      chatRoot.getBoundingClientRect().width,
      chatRoot.scrollWidth,
      560
    );
    const embedImages = !!meta.embedImages;

    const pageCss = await timed('collectPageCss', () => collectPageCssText());
    const clone = await timed('clone+fix', async () => cloneChatForExport(chatRoot));

    let pruned = 0;
    if (meta.loadMode === 'date' && meta.untilDate) {
      const r = await timed('prune', async () => pruneCloneBeforeDate(clone, meta.untilDate));
      pruned = r.removed;
      setStatus(
        `prune: removed=${pruned} kept=${(r.keptDays || []).join(',') || '-'} dropped=${(r.droppedDays || []).join(',') || '-'}`
      );
      const remain = clone.querySelectorAll('[data-logid]').length;
      if (remain === 0) {
        throw new Error(
          `기준일(${meta.untilDate}) 이후 메시지가 없습니다. ` +
            `기준일은 "이 날짜부터 오늘까지"입니다. 과거 날짜(예: 30일 전)로 다시 설정하세요.`
        );
      }
    }

    if (embedImages) {
      await timed('embedImages', () => embedImagesAsDataUrl(clone));
    } else {
      await timed('serverImageUrls', async () => applyServerImageUrls(clone));
    }
    fixChatImageSizing(clone);
    await timed('embedInlineBg', () => embedInlineBackgrounds(clone));
    if (embedImages) await timed('scrub', async () => scrubExternalResources(clone));

    const logCount = clone.querySelectorAll('[data-logid]').length;
    const buildMeta = {
      ...meta,
      naturalWidth,
      logCount,
      pruned,
      embedImages,
    };
    const html = await timed('buildHtml', async () => buildOfflineHtml(clone, pageCss, buildMeta));
    log('html size', {
      chars: html.length,
      kb: Math.round(html.length / 1024),
      logs: logCount,
      embedImages,
    });
    return { html, naturalWidth, logCount, pruned, exportRoot: clone, pageCss, buildMeta };
  }

  async function buildCaptureHtmlFromRoot(exportRoot, pageCss, buildMeta) {
    const capClone = exportRoot.cloneNode(true);
    await timed('embedImagesForPng', () => embedImagesAsDataUrl(capClone));
    fixChatImageSizing(capClone);
    await timed('embedInlineBgForPng', () => embedInlineBackgrounds(capClone));
    scrubExternalResources(capClone);
    return buildOfflineHtml(capClone, pageCss, { ...buildMeta, embedImages: true });
  }

  /** 인라인 style background url(...) — assetCache 공유 */
  async function embedInlineBackgrounds(root) {
    const nodes = [...root.querySelectorAll('[style*="url("]')];
    if (!nodes.length) return;
    log('inlineBg nodes', nodes.length);
    await Promise.all(
      nodes.map(async (el) => {
        const st = el.getAttribute('style') || '';
        const next = await replaceUrlsInCssText(st);
        if (next !== st) el.setAttribute('style', next);
      })
    );
  }

  async function replaceUrlsInCssText(text) {
    const re = /url\(\s*(['"]?)(?!data:)([^)'"]+?)\1\s*\)/gi;
    const matches = [];
    let m;
    while ((m = re.exec(text))) {
      matches.push({ start: m.index, end: m.index + m[0].length, raw: m[2].trim() });
    }
    if (!matches.length) return text;
    const parts = [];
    let last = 0;
    for (const item of matches) {
      parts.push(text.slice(last, item.start));
      try {
        const abs = new URL(item.raw, location.href).href;
        if (shouldInlineCssUrl(abs)) {
          const dataUrl = await cachedAsset(abs, async () => {
            const res = await fetch(abs, { credentials: 'include', cache: 'force-cache' });
            if (!res.ok) throw new Error(String(res.status));
            return blobToDataUrl(await res.blob());
          });
          parts.push(`url("${dataUrl}")`);
        } else {
          parts.push('none');
        }
      } catch (_) {
        parts.push('none');
      }
      last = item.end;
    }
    parts.push(text.slice(last));
    return parts.join('');
  }

  function requestApiExport(channelId, opts = {}) {
    apiResult = null;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('API export timeout')), 180000);
      const onMsg = (ev) => {
        const d = ev.data;
        if (!d || d.source !== 'dooray-export') return;
        if (d.type === 'DONE') {
          clearTimeout(timer);
          window.removeEventListener('message', onMsg);
          apiResult = d;
          resolve(d);
        } else if (d.type === 'ERROR') {
          clearTimeout(timer);
          window.removeEventListener('message', onMsg);
          reject(new Error(d.error));
        } else if (d.type === 'PROGRESS') {
          if (d.phase === 'logs') {
            setStatus(
              `API 로그 page ${d.page}: +${d.batch} (누적 ${d.total})` +
                (d.untilDate ? ` until=${d.untilDate}` : '')
            );
          } else if (d.phase === 'members') {
            setStatus(`API 멤버 ${d.done}/${d.total}`);
          }
        }
      };
      window.addEventListener('message', onMsg);
      window.postMessage(
        {
          source: 'dooray-export-ui',
          type: 'EXPORT',
          channelId,
          loadMode: opts.loadMode || 'all',
          untilDate: opts.untilDate || null,
        },
        '*'
      );
    });
  }

  async function runExport(opts) {
    debug = !!opts.debug;
    exportT0 = performance.now();
    assetCache.clear();
    avatarFallbackCache.clear();
    log('=== EXPORT START ===', opts);

    const channelId = String(opts.channelId || lastChannelId || '').trim();
    if (!/^\d+$/.test(channelId)) throw new Error('channelId 없음');

    const needDom = opts.html || opts.img || opts.pdf;
    const needApi = opts.md || opts.json;
    const collectedAt = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' });
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const base = `dooray-${channelId}-${ts}`;
    const saved = [];
    const hashNotes = [];

    const apiOpts = {
      loadMode: opts.loadMode || 'all',
      untilDate: opts.loadMode === 'date' ? opts.untilDate || null : null,
    };

    // 진행 단계 수 계산 (오버레이 프로그레스)
    const steps = [];
    if (needDom) {
      steps.push('과거 로딩');
      steps.push('HTML 준비');
      if (opts.html) steps.push('HTML 저장');
      if (opts.img || opts.pdf) steps.push('캡처');
      if (opts.img) steps.push('PNG 저장');
      if (opts.pdf) steps.push('PDF 저장');
    }
    if (needApi) steps.push(opts.md && opts.json ? 'API(MD/JSON)' : opts.md ? 'API(MD)' : 'API(JSON)');
    let stepIdx = 0;
    const bump = (label) => {
      stepIdx += 1;
      setExportPhase(stepIdx, steps.length, `[${stepIdx}/${steps.length}] ${label}`);
    };

    let exportHtml = null;
    let exportPrepared = null;
    let sealedCapture = null;

    if (needDom) {
      bump('과거 메시지 로딩…');
      const loaded = await timed('scrollLoadHistory', () => scrollLoadHistory(opts));
      const chatRoot = findChatRoot(loaded.area);
      log('chatRoot', chatRoot?.className, 'logs', countLogs(), 'oldest', loaded.oldest);

      if (opts.html || opts.img || opts.pdf) {
        bump('실화면 HTML 준비…');
        const prepared = await timed('prepareExportHtml', () =>
          prepareExportHtml(chatRoot, {
            channelId,
            collectedAt,
            logCount: countLogs(),
            loadMode: opts.loadMode,
            untilDate: opts.loadMode === 'date' ? opts.untilDate : null,
            embedImages: !!opts.embedImages,
          })
        );
        exportHtml = prepared.html;
        exportPrepared = prepared;
        log('prepared', {
          logs: prepared.logCount,
          pruned: prepared.pruned,
          embedImages: !!opts.embedImages,
        });
      }

      if (opts.html && exportHtml) {
        bump('HTML 파일 저장…');
        await timed('downloadHtml', async () => {
          downloadText(`${base}.html`, exportHtml, 'text/html;charset=utf-8');
        });
        saved.push('html');
      }

      if ((opts.img || opts.pdf) && exportPrepared) {
        bump('화면 캡처 중…');
        const captureHtml = opts.embedImages
          ? exportHtml
          : await timed('buildCaptureHtml', () =>
              buildCaptureHtmlFromRoot(
                exportPrepared.exportRoot,
                exportPrepared.pageCss,
                exportPrepared.buildMeta
              )
            );
        const captured = await timed('captureCanvas', () =>
          captureFromHtmlDoc(captureHtml, Math.max(560, opts.width || 560))
        );
        sealedCapture = await timed('sealCanvas', () =>
          finalizeCaptureCanvas(captured.canvas, opts)
        );
        log('sealed', {
          captureId: sealedCapture.captureId,
          imageHash: sealedCapture.imageHash,
          size: `${sealedCapture.canvas.width}x${sealedCapture.canvas.height}`,
        });
        if (opts.showHash !== false && sealedCapture.imageHash) {
          hashNotes.push(`imgSHA256=${sealedCapture.imageHash.slice(0, 16)}…`);
        }
      }

      if (opts.img && sealedCapture) {
        bump('PNG 저장…');
        const Seal = window.DoorayCaptureSeal;
        const parts = await timed('encodePng', () =>
          Seal.sliceCanvasToPngParts(sealedCapture.canvas)
        );
        for (const p of parts) downloadBlob(`${base}${p.nameSuffix}.png`, p.blob);
        saved.push(`png×${parts.length}`);
      }

      if (opts.pdf && sealedCapture) {
        bump('PDF 저장…');
        try {
          const pdfResult = await timed('buildPdf', () =>
            window.DoorayPdfExport.buildImagePdf({
              canvas: sealedCapture.canvas,
              meta: {
                ...sealedCapture.meta,
                imageHash: sealedCapture.imageHash,
                serviceName: window.DoorayCaptureSeal.EXT_NAME,
                extensionVersion: getExtVersion(),
              },
              restrictPermissions: opts.pdfRestrict !== false,
              layout: 'single',
            })
          );
          downloadBlob(
            `${base}.pdf`,
            new Blob([pdfResult.bytes], { type: 'application/pdf' })
          );
          saved.push('pdf');
          if (pdfResult.permissionsWarning) {
            log('pdf permissions', pdfResult.permissionsWarning);
            hashNotes.push(pdfResult.permissionsWarning);
          } else if (pdfResult.permissionsApplied) {
            hashNotes.push('pdf권한제한=on');
          }
          if (opts.showHash !== false && pdfResult.pdfHash) {
            hashNotes.push(`pdfSHA256=${pdfResult.pdfHash.slice(0, 16)}…`);
          }
        } catch (e) {
          throw new Error(`PDF 저장 실패: ${e.message || e}`);
        }
      }
    }

    if (needApi) {
      bump('API 수집 중…');
      await timed('apiExport', () => requestApiExport(channelId, apiOpts));
      if (opts.md && apiResult?.markdown) {
        downloadText(`${base}.md`, apiResult.markdown, 'text/markdown;charset=utf-8');
        saved.push('md');
      }
      if (opts.json && apiResult) {
        downloadText(`${base}.json`, apiResult.logsJson, 'application/json;charset=utf-8');
        downloadText(`${base}-members.json`, apiResult.membersJson, 'application/json;charset=utf-8');
        saved.push('json');
      }
    }

    if (overlayFill && overlayBar) {
      overlayBar.classList.add('determinate');
      overlayFill.style.width = '100%';
    }

    log('=== EXPORT DONE ===', {
      totalMs: Math.round(performance.now() - exportT0),
      assetCache: assetCache.size,
      apiCount: apiResult?.count,
      saved,
      captureId: sealedCapture?.captureId,
      imageHash: sealedCapture?.imageHash,
    });
    setStatus(
      `완료: ${base} (${saved.join(', ')}) · ${Math.round(performance.now() - exportT0)}ms` +
        (apiResult?.count != null ? ` · api=${apiResult.count}` : '') +
        ` · DOM logs=${countLogs()}` +
        (sealedCapture?.captureId ? ` · id=${sealedCapture.captureId.slice(0, 8)}` : '') +
        (hashNotes.length ? `\n${hashNotes.join('\n')}` : '')
    );
    chrome.runtime.sendMessage({ source: 'dooray-export-content', type: 'DONE' }).catch(() => {});
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg?.type) return;

    if (msg.type === 'GET_STATE') {
      detectChannelFromUrl();
      sendResponse({ channelId: lastChannelId, busy, status: lastStatus });
      window.postMessage({ source: 'dooray-export-ui', type: 'PING' }, '*');
      return;
    }

    if (msg.type === 'START_EXPORT') {
      if (busy) {
        sendResponse({ error: '이미 실행 중' });
        return;
      }
      pendingOpts = msg.opts || {};
      setBusy(true);
      runExport(pendingOpts)
        .catch((e) => {
          console.error('[DoorayExport]', e);
          setStatus(`에러: ${e.message || e}`);
          chrome.runtime
            .sendMessage({ source: 'dooray-export-content', type: 'ERROR', error: String(e.message || e) })
            .catch(() => {});
        })
        .finally(() => setBusy(false));
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'SET_FAB_VISIBLE') {
      applyFabVisible(msg.show !== false, true);
      sendResponse({ ok: true, showFab: msg.show !== false });
      return;
    }
  });

  function localYmd(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function todayYmd() {
    return localYmd(new Date());
  }

  function defaultUntilDate() {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return localYmd(d);
  }

  function clampUntilDate(ymd) {
    if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return defaultUntilDate();
    const today = todayYmd();
    // 기준일은 "과거로 얼마나 갈지" — 오늘보다 미래면 전부 prune되어 빈 캡처가 됨
    return ymdToTs(ymd) > ymdToTs(today) ? today : ymd;
  }

  function collectPanelOpts() {
    const root = panelEl;
    if (!root) return null;
    const loadMode =
      root.querySelector('input[name="dx-loadMode"]:checked')?.value || 'date';
    return {
      md: !!root.querySelector('#dx-opt-md')?.checked,
      html: !!root.querySelector('#dx-opt-html')?.checked,
      img: !!root.querySelector('#dx-opt-img')?.checked,
      pdf: !!root.querySelector('#dx-opt-pdf')?.checked,
      json: !!root.querySelector('#dx-opt-json')?.checked,
      debug: !!root.querySelector('#dx-opt-debug')?.checked,
      embedImages: !!root.querySelector('#dx-opt-embed-img')?.checked,
      watermark: !!root.querySelector('#dx-opt-watermark')?.checked,
      infoBar: !!root.querySelector('#dx-opt-infobar')?.checked,
      pdfRestrict: !!root.querySelector('#dx-opt-pdf-restrict')?.checked,
      showHash: !!root.querySelector('#dx-opt-hash')?.checked,
      width: Math.max(560, Number(root.querySelector('#dx-width')?.value) || 560),
      quality: Math.min(1, Math.max(0.5, (Number(root.querySelector('#dx-quality')?.value) || 100) / 100)),
      channelId: (root.querySelector('#dx-channel')?.value || lastChannelId || '').trim(),
      loadMode,
      untilDate: clampUntilDate(root.querySelector('#dx-untilDate')?.value || defaultUntilDate()),
    };
  }

  function syncPanelChannel() {
    const input = panelEl?.querySelector('#dx-channel');
    if (input && lastChannelId) input.value = lastChannelId;
  }

  function togglePanel(force) {
    ensureUi();
    const open = force == null ? !panelEl.classList.contains('open') : !!force;
    panelEl.classList.toggle('open', open);
    if (open) {
      syncPanelChannel();
      updatePanelStatus(lastStatus);
    }
  }

  function ensureUi() {
    if (document.getElementById('dooray-export-fab')) {
      panelEl = document.getElementById('dooray-export-panel');
      panelStatusEl = panelEl?.querySelector('.dx-status');
      return;
    }

    const fab = document.createElement('button');
    fab.id = 'dooray-export-fab';
    fab.type = 'button';
    fab.title = 'Dooray Export';
    fab.textContent = '⬇';
    fab.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (busy) return;
      togglePanel();
    });

    panelEl = document.createElement('div');
    panelEl.id = 'dooray-export-panel';
    panelEl.innerHTML = `
      <div class="dx-title">Dooray Chat Export <button type="button" class="dx-close" aria-label="닫기">×</button></div>
      <label class="dx-label">Channel ID <span class="dx-hint">(자동갱신)</span></label>
      <input id="dx-channel" type="text" placeholder="채팅방 열기" />
      <div class="dx-section">
        <div class="dx-label">저장 형식</div>
        <div class="dx-checks">
          <label><input type="checkbox" id="dx-opt-md" /> MD</label>
          <label><input type="checkbox" id="dx-opt-html" checked /> HTML</label>
          <label><input type="checkbox" id="dx-opt-img" checked /> PNG</label>
          <label><input type="checkbox" id="dx-opt-pdf" /> PDF</label>
          <label><input type="checkbox" id="dx-opt-json" /> JSON</label>
        </div>
      </div>
      <div class="dx-section">
        <div class="dx-label">로딩 범위 (HTML/PNG/PDF)</div>
        <label class="dx-radio"><input type="radio" name="dx-loadMode" value="loaded" /> 지금 로딩된 것만</label>
        <label class="dx-radio"><input type="radio" name="dx-loadMode" value="date" checked /> 특정 일자까지</label>
        <label class="dx-radio"><input type="radio" name="dx-loadMode" value="all" /> 과거 전부</label>
        <label class="dx-label" style="margin-top:8px">기준일 (이 날짜~오늘)</label>
        <input id="dx-untilDate" type="date" />
      </div>
      <div class="dx-opts">
        <label class="dx-label">이미지 포함</label>
        <label class="dx-radio"><input type="checkbox" id="dx-opt-embed-img" /> HTML 파일에 이미지 포함</label>
        <div class="dx-hint" style="margin:2px 0 8px;line-height:1.35">기본: 서버 이미지 URL 링크 · 체크 시 HTML에 이미지 파일 포함</div>
        <label class="dx-label">증거용 옵션 (PNG/PDF)</label>
        <label class="dx-radio"><input type="checkbox" id="dx-opt-watermark" checked /> 워터마크</label>
        <label class="dx-radio"><input type="checkbox" id="dx-opt-infobar" checked /> 하단 정보 바</label>
        <label class="dx-radio"><input type="checkbox" id="dx-opt-pdf-restrict" checked /> PDF 읽기 제한</label>
        <label class="dx-radio"><input type="checkbox" id="dx-opt-hash" checked /> 해시 표시</label>
        <div class="dx-hint" style="margin:4px 0 8px;line-height:1.35">PDF 읽기 제한은 일반 PDF 뷰어에서 편집·복사·인쇄·페이지 추출을 억제합니다. 모든 도구에서 강제되는 완전한 보안은 아닙니다.</div>
        <label class="dx-label">캡처 가로폭 <span id="dx-width-val">560</span>px</label>
        <input id="dx-width" type="range" min="560" max="900" step="10" value="560" />
        <label class="dx-label">PNG 품질 <span id="dx-quality-val">100</span>% <span class="dx-hint">(무손실)</span></label>
        <input id="dx-quality" type="range" min="50" max="100" step="5" value="100" />
        <label class="dx-radio"><input type="checkbox" id="dx-opt-fab" checked /> FAB 버튼 표시</label>
        <label class="dx-radio"><input type="checkbox" id="dx-opt-debug" checked /> 디버그 로그</label>
      </div>
      <button type="button" class="dx-primary" id="dx-export-btn">내보내기</button>
      <pre class="dx-status">대기 중</pre>
    `;

    panelEl.querySelector('.dx-close').addEventListener('click', () => togglePanel(false));
    panelEl.querySelector('#dx-untilDate').value = defaultUntilDate();
    panelEl.querySelector('#dx-untilDate').max = todayYmd();
    panelEl.querySelector('#dx-width').addEventListener('input', (ev) => {
      panelEl.querySelector('#dx-width-val').textContent = ev.target.value;
    });
    panelEl.querySelector('#dx-quality').addEventListener('input', (ev) => {
      panelEl.querySelector('#dx-quality-val').textContent = ev.target.value;
    });
    panelEl.querySelector('#dx-opt-fab').addEventListener('change', (ev) => {
      applyFabVisible(!!ev.target.checked, true);
    });
    panelEl.querySelector('#dx-export-btn').addEventListener('click', () => {
      const opts = collectPanelOpts();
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
        if (ymdToTs(opts.untilDate) > ymdToTs(todayYmd())) {
          setStatus(`기준일이 미래입니다. 오늘(${todayYmd()}) 이하로 설정하세요. (이 날짜부터 오늘까지 보관)`);
          return;
        }
      }
      if (busy) {
        setStatus('이미 실행 중');
        return;
      }
      togglePanel(false);
      setBusy(true);
      runExport(opts)
        .catch((e) => {
          console.error('[DoorayExport]', e);
          setStatus(`에러: ${e.message || e}`);
          chrome.runtime
            .sendMessage({ source: 'dooray-export-content', type: 'ERROR', error: String(e.message || e) })
            .catch(() => {});
        })
        .finally(() => setBusy(false));
    });

    panelStatusEl = panelEl.querySelector('.dx-status');
    document.documentElement.appendChild(fab);
    document.documentElement.appendChild(panelEl);
    ensureOverlay();
    syncPanelChannel();
    loadFabPref();
  }

  function applyFabVisible(show, persist) {
    const fab = document.getElementById('dooray-export-fab');
    if (fab) fab.classList.toggle('dx-fab-hidden', !show);
    const panelChk = panelEl?.querySelector('#dx-opt-fab');
    if (panelChk) panelChk.checked = !!show;
    if (persist) {
      chrome.storage.local.set({ showFab: !!show }).catch(() => {});
    }
    // FAB 숨기면 패널도 같이 닫음
    if (!show) togglePanel(false);
  }

  async function loadFabPref() {
    try {
      const { showFab } = await chrome.storage.local.get({ showFab: true });
      applyFabVisible(showFab !== false, false);
    } catch (_) {
      applyFabVisible(true, false);
    }
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.showFab) return;
    applyFabVisible(changes.showFab.newValue !== false, false);
  });

  // syncChannel 시 패널 input도 갱신 (syncPanelChannel)

  window.addEventListener('message', (ev) => {
    const d = ev.data;
    if (!d || d.source !== 'dooray-export') return;
    if (d.type === 'READY' || d.type === 'PONG' || d.type === 'CHANNEL') {
      if (d.channelId) syncChannel(d.channelId);
    }
  });

  detectChannelFromUrl();
  setTimeout(() => window.postMessage({ source: 'dooray-export-ui', type: 'PING' }, '*'), 500);
  ensureUi();
  log('content ready', location.href);
})();
