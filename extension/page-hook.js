/**
 * MAIN world: fetch 훅으로 channelId 추적 + export 실행
 */
(() => {
  if (window.__DOORAY_EXPORT_HOOK__) return;
  window.__DOORAY_EXPORT_HOOK__ = true;

  const STATE = {
    lastChannelId: null,
    channelIds: new Set(),
    myMemberId: null,
  };

  // logs 외 channel API도 방 전환 시 잡히게
  const CHANNEL_RE = /\/messenger\/v1\/api\/channel\/(\d+)(?:\/|\?|$)/;
  const TYPE = { 0: 'text', 4: 'file', 5: 'sticker', 6: 'system' };

  function noteChannel(id) {
    if (!id || !/^\d+$/.test(id)) return;
    if (STATE.lastChannelId === id) return;
    STATE.lastChannelId = id;
    STATE.channelIds.add(id);
    window.postMessage(
      { source: 'dooray-export', type: 'CHANNEL', channelId: id, all: [...STATE.channelIds] },
      '*'
    );
  }

  function noteUrl(url) {
    const m = String(url).match(CHANNEL_RE);
    if (m) noteChannel(m[1]);
  }

  const origFetch = window.fetch;
  window.fetch = function hookedFetch(input, init) {
    try {
      const url = typeof input === 'string' ? input : input?.url;
      if (url) noteUrl(url);
    } catch (_) {}
    return origFetch.apply(this, arguments);
  };

  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    try {
      if (url) noteUrl(url);
    } catch (_) {}
    return origOpen.call(this, method, url, ...rest);
  };

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function fmtKst(ms) {
    return new Date(ms).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' });
  }

  function fmtTime(ms) {
    return new Date(ms).toLocaleString('ko-KR', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }

  function mentionToText(text) {
    return String(text ?? '').replace(/\[@([^\]]+)\]\(dooray:\/\/[^)]+\)/g, '@$1');
  }

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function progress(payload) {
    window.postMessage({ source: 'dooray-export', type: 'PROGRESS', ...payload }, '*');
  }

  function done(payload) {
    window.postMessage({ source: 'dooray-export', type: 'DONE', ...payload }, '*');
  }

  function fail(error) {
    window.postMessage({ source: 'dooray-export', type: 'ERROR', error: String(error) }, '*');
  }

  async function apiGet(path) {
    const res = await origFetch(path, {
      method: 'GET',
      credentials: 'include',
      headers: { accept: 'application/json, text/plain, */*' },
    });
    const json = await res.json();
    return { ok: res.ok, status: res.status, json };
  }

  async function apiPost(path, body) {
    const res = await origFetch(path, {
      method: 'POST',
      credentials: 'include',
      headers: {
        accept: 'application/json, text/plain, */*',
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    return { ok: res.ok, status: res.status, json };
  }

  async function detectMyMemberId() {
    if (STATE.myMemberId) return STATE.myMemberId;
    const keys = ['memberId', 'organizationMemberId', 'userId', 'me'];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        const v = localStorage.getItem(k);
        if (!v) continue;
        if (/^\d{15,}$/.test(v) && /member|user|me/i.test(k)) {
          STATE.myMemberId = v;
          return v;
        }
        if (v.startsWith('{') || v.startsWith('[')) {
          try {
            const obj = JSON.parse(v);
            for (const key of keys) {
              const id = obj?.[key] || obj?.result?.[key] || obj?.member?.[key];
              if (id && /^\d{15,}$/.test(String(id))) {
                STATE.myMemberId = String(id);
                return STATE.myMemberId;
              }
            }
          } catch (_) {}
        }
      }
    } catch (_) {}
    return null;
  }

  async function fetchAllLogs(channelId, { limit = 100, untilDate = null, loadMode = 'all' } = {}) {
    const all = [];
    let url = `/messenger/v1/api/channel/${channelId}/logs?limit=${limit}&setLastChannel=false&v=0.2.0`;
    let pageNo = 0;
    const untilTs =
      loadMode === 'date' && untilDate && /^\d{4}-\d{2}-\d{2}$/.test(untilDate)
        ? Date.parse(`${untilDate}T00:00:00+09:00`)
        : null;

    for (;;) {
      pageNo += 1;
      const res = await apiGet(url);
      if (!res.ok || !res.json?.header?.isSuccessful) {
        throw new Error(`logs failed page=${pageNo} status=${res.status}`);
      }
      const content = res.json.result.content;
      const logs = content.logs || [];
      all.push(...logs);

      let oldestSent = null;
      for (const l of logs) {
        if (l.sentAt == null) continue;
        if (oldestSent == null || l.sentAt < oldestSent) oldestSent = l.sentAt;
      }

      progress({
        phase: 'logs',
        page: pageNo,
        batch: logs.length,
        total: all.length,
        hasPrev: content.hasPrev,
        oldestSent,
        untilDate: untilDate || null,
      });

      // date 모드: 가장 과거 sentAt 이 기준일 자정 이하면 중단 (당일 포함)
      if (untilTs != null && oldestSent != null && oldestSent <= untilTs) {
        break;
      }

      if (!content.hasPrev || logs.length === 0) break;
      const oldestSeq = Math.min(...logs.map((l) => l.seq));
      url = `/messenger/v1/api/channel/${channelId}/logs?limit=${limit}&setLastChannel=false&seq=${oldestSeq}&direction=prev&v=0.2.0`;
    }

    const byId = new Map();
    for (const log of all) byId.set(log.id, log);
    let merged = [...byId.values()].sort((a, b) => a.seq - b.seq);

    // date 모드: untilDate 미만 메시지 제거 (HTML prune과 동일 의미)
    if (untilTs != null) {
      merged = merged.filter((l) => l.sentAt == null || l.sentAt >= untilTs);
    }
    return merged;
  }

  async function fetchMembers(ids) {
    const unique = [...new Set(ids.filter(Boolean))];
    const map = new Map();
    // 병렬 배치 (최대 3)
    const batches = [];
    for (let i = 0; i < unique.length; i += 50) {
      batches.push(unique.slice(i, i + 50));
    }
    for (let i = 0; i < batches.length; i += 3) {
      const slice = batches.slice(i, i + 3);
      await Promise.all(
        slice.map(async (idList, j) => {
          const res = await apiPost('/wapi/mediator/v1/members/fetch', { idList });
          if (!res.ok || !res.json?.header?.isSuccessful) return;
          for (const m of res.json.result || []) {
            map.set(m.id, {
              id: m.id,
              name: m.name,
              email: m.emailAddress || m.externalEmailAddress || '',
              department: m.department || '',
              rank: m.rank || '',
            });
          }
          progress({
            phase: 'members',
            done: Math.min((i + j + 1) * 50, unique.length),
            total: unique.length,
          });
        })
      );
    }
    return map;
  }

  function memberName(members, senderId) {
    return members.get(senderId)?.name || senderId || '(unknown)';
  }

  function senderLabel(members, senderId) {
    const m = members.get(senderId);
    if (!m) return senderId || '(unknown)';
    const bits = [m.name];
    if (m.department) bits.push(m.department);
    if (m.rank) bits.push(m.rank);
    return `${bits.join(' / ')} (${m.email || m.id})`;
  }

  function renderBodyText(log) {
    const t = TYPE[log.type] || `type${log.type}`;
    if (t === 'file') {
      const f = log.file || {};
      return `[파일] ${f.fileName || log.text || '(unnamed)'} (${f.mimeType || ''}, ${f.fileSize ?? '?'} bytes) — 첨부 미다운로드`;
    }
    if (t === 'sticker') {
      try {
        const s = JSON.parse(log.text);
        return `[스티커] pack=${s.stickerPackId} id=${s.stickerId}`;
      } catch {
        return `[스티커] ${log.text}`;
      }
    }
    let text = mentionToText(log.text || '');
    if (log.attachments?.length) {
      const extra = log.attachments
        .map((a) => {
          const parts = [];
          if (a.title) parts.push(a.title);
          if (a.text) parts.push(a.text);
          if (a.titleLink) parts.push(a.titleLink);
          if (a.actions?.length) {
            parts.push(a.actions.map((x) => `[${x.text || x.name}] ${x.value || ''}`).join(' | '));
          }
          if (a.fields?.length) {
            parts.push(a.fields.map((f) => `${f.title}: ${f.value}`).join('\n'));
          }
          return parts.filter(Boolean).join('\n');
        })
        .filter(Boolean)
        .join('\n---\n');
      if (extra) text = text ? `${text}\n\n${extra}` : extra;
    }
    return text;
  }

  function buildMarkdown(channelId, logs, members) {
    const collectedAt = fmtKst(Date.now());
    const lines = [];
    lines.push(`# Dooray Channel ${channelId}`);
    lines.push('');
    lines.push(`- 수집시각(KST): ${collectedAt}`);
    lines.push(`- 메시지 수: ${logs.length}`);
    lines.push(`- seq 범위: ${logs[0]?.seq ?? '-'} ~ ${logs[logs.length - 1]?.seq ?? '-'}`);
    lines.push(`- 첨부파일: 미다운로드 (메타만 기록)`);
    lines.push('');
    lines.push('## 참여자 (메시지에 등장)');
    lines.push('');
    const seen = new Set();
    for (const log of logs) {
      if (!log.senderId || seen.has(log.senderId)) continue;
      seen.add(log.senderId);
      const m = members.get(log.senderId);
      if (m) lines.push(`- ${m.name} | ${m.department} | ${m.rank} | ${m.email} | id=${m.id}`);
      else lines.push(`- (미해석) id=${log.senderId}`);
    }
    lines.push('');
    lines.push('## 대화');
    lines.push('');
    for (const log of logs) {
      const type = TYPE[log.type] || `type${log.type}`;
      lines.push(`### ${fmtKst(log.sentAt)} | seq=${log.seq} | ${type}`);
      lines.push(`- id: \`${log.id}\``);
      lines.push(`- sender: ${senderLabel(members, log.senderId)}`);
      lines.push('');
      lines.push(renderBodyText(log));
      lines.push('');
      lines.push('---');
      lines.push('');
    }
    return lines.join('\n');
  }

  async function runExport(channelId, opts = {}) {
    progress({ phase: 'start', channelId, loadMode: opts.loadMode, untilDate: opts.untilDate });
    const logs = await fetchAllLogs(channelId, {
      limit: 100,
      untilDate: opts.untilDate || null,
      loadMode: opts.loadMode || 'all',
    });
    const senderIds = logs.flatMap((l) => [l.senderId, l.creatorId].filter(Boolean));
    const members = await fetchMembers(senderIds);
    const markdown = buildMarkdown(channelId, logs, members);
    const membersObj = Object.fromEntries(members);
    done({
      channelId,
      count: logs.length,
      markdown,
      membersJson: JSON.stringify(membersObj, null, 2),
      logsJson: JSON.stringify(logs),
      untilDate: opts.untilDate || null,
      loadMode: opts.loadMode || 'all',
    });
  }

  window.addEventListener('message', (ev) => {
    const d = ev.data;
    if (!d || d.source !== 'dooray-export-ui') return;
    if (d.type === 'PING') {
      window.postMessage(
        {
          source: 'dooray-export',
          type: 'PONG',
          channelId: STATE.lastChannelId,
          all: [...STATE.channelIds],
        },
        '*'
      );
      return;
    }
    if (d.type === 'EXPORT') {
      const id = String(d.channelId || STATE.lastChannelId || '').trim();
      if (!/^\d+$/.test(id)) {
        fail('channelId 없음. 채팅방을 한 번 열어주세요.');
        return;
      }
      runExport(id, {
        loadMode: d.loadMode || 'all',
        untilDate: d.untilDate || null,
      }).catch(fail);
    }
  });

  // SPA 방 전환: history / hash 변화도 감시
  function scanLocation() {
    const href = location.href;
    const m =
      href.match(/\/messenger\/popup\/(\d+)/) ||
      href.match(/[?&#](?:channelId|channel|c)=(\d+)/i) ||
      href.match(/\/channels?\/(\d+)/i);
    if (m) noteChannel(m[1]);
  }
  const _push = history.pushState;
  const _replace = history.replaceState;
  history.pushState = function () {
    const r = _push.apply(this, arguments);
    setTimeout(scanLocation, 0);
    return r;
  };
  history.replaceState = function () {
    const r = _replace.apply(this, arguments);
    setTimeout(scanLocation, 0);
    return r;
  };
  window.addEventListener('popstate', scanLocation);
  window.addEventListener('hashchange', scanLocation);
  setInterval(scanLocation, 1500);
  scanLocation();

  window.postMessage(
    { source: 'dooray-export', type: 'READY', channelId: STATE.lastChannelId },
    '*'
  );
})();
