/**
 * Dooray 메신저 채널 전체 로그 수집 → MD + PNG
 *
 * Usage:
 *   node export-channel.js <channelId> [channelId...]
 *   DOORAY_BASE=https://snu.gov-dooray.com node export-channel.js 3839168814954083603
 *
 * 사전: node save-auth.js 로 storage/auth.json 생성
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BASE = process.env.DOORAY_BASE || 'https://snu.gov-dooray.com';
const AUTH = process.env.DOORAY_AUTH || path.join(__dirname, 'storage', 'auth.json');
const OUT_ROOT = process.env.DOORAY_OUT || path.join(__dirname, 'out');
const LIMIT = Number(process.env.DOORAY_LIMIT || 50);
const PAGE_DELAY_MS = Number(process.env.DOORAY_DELAY_MS || 200);
const API_VER = '0.2.0';

const TYPE = {
  0: 'text',
  4: 'file',
  5: 'sticker',
  6: 'system',
};

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function fmtKst(ms) {
  return new Date(ms).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).replace(' ', ' ');
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function escapeMd(s) {
  return String(s ?? '').replace(/\r\n/g, '\n');
}

function mentionToText(text) {
  // [@이름](dooray://.../members/ID "member") → @이름
  return String(text ?? '').replace(
    /\[@([^\]]+)\]\(dooray:\/\/[^)]+\)/g,
    '@$1'
  );
}

async function apiGet(page, urlPath) {
  return page.evaluate(async (u) => {
    const res = await fetch(u, {
      method: 'GET',
      credentials: 'include',
      headers: { accept: 'application/json, text/plain, */*' },
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch (_) {}
    return { ok: res.ok, status: res.status, text, json };
  }, urlPath.startsWith('http') ? urlPath : `${BASE}${urlPath}`);
}

async function apiPost(page, urlPath, body) {
  return page.evaluate(
    async ({ u, body }) => {
      const res = await fetch(u, {
        method: 'POST',
        credentials: 'include',
        headers: {
          accept: 'application/json, text/plain, */*',
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      });
      const text = await res.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch (_) {}
      return { ok: res.ok, status: res.status, text, json };
    },
    { u: urlPath.startsWith('http') ? urlPath : `${BASE}${urlPath}`, body }
  );
}

async function fetchAllLogs(page, channelId) {
  const all = [];
  const rawPages = [];
  let url = `/messenger/v1/api/channel/${channelId}/logs?limit=${LIMIT}&setLastChannel=true&v=${API_VER}`;
  let pageNo = 0;

  for (;;) {
    pageNo += 1;
    const res = await apiGet(page, url);
    if (!res.ok || !res.json?.header?.isSuccessful) {
      throw new Error(
        `logs failed page=${pageNo} status=${res.status} body=${res.text?.slice(0, 500)}`
      );
    }

    const content = res.json.result.content;
    const logs = content.logs || [];
    rawPages.push({ page: pageNo, url, fetchedAt: new Date().toISOString(), body: res.json });
    // API는 보통 오래된→최신 또는 최신→오래된. seq 기준으로 정렬할 거라 일단 쌓음
    all.push(...logs);

    console.log(
      `  page ${pageNo}: +${logs.length} (total ${all.length}) hasPrev=${content.hasPrev} seqRange=${
        logs.length ? `${logs[0].seq}..${logs[logs.length - 1].seq}` : '-'
      }`
    );

    if (!content.hasPrev || logs.length === 0) break;

    const oldestSeq = Math.min(...logs.map((l) => l.seq));
    url = `/messenger/v1/api/channel/${channelId}/logs?limit=${LIMIT}&setLastChannel=true&seq=${oldestSeq}&direction=prev&v=${API_VER}`;
    await sleep(PAGE_DELAY_MS);
  }

  // seq 오름차순 유니크
  const byId = new Map();
  for (const log of all) byId.set(log.id, log);
  const sorted = [...byId.values()].sort((a, b) => a.seq - b.seq);
  return { logs: sorted, rawPages };
}

async function fetchMembers(page, ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  const map = new Map();
  const CHUNK = 50;
  for (let i = 0; i < unique.length; i += CHUNK) {
    const idList = unique.slice(i, i + CHUNK);
    const res = await apiPost(page, '/wapi/mediator/v1/members/fetch', { idList });
    if (!res.ok || !res.json?.header?.isSuccessful) {
      console.warn(`  members fetch warn status=${res.status}`);
      continue;
    }
    for (const m of res.json.result || []) {
      map.set(m.id, {
        id: m.id,
        name: m.name,
        email: m.emailAddress || m.externalEmailAddress || '',
        department: m.department || '',
        rank: m.rank || '',
        userCode: m.userCode || '',
      });
    }
    await sleep(100);
  }
  return map;
}

function senderLabel(members, senderId) {
  const m = members.get(senderId);
  if (!m) return senderId || '(unknown)';
  const bits = [m.name];
  if (m.department) bits.push(m.department);
  if (m.rank) bits.push(m.rank);
  return `${bits.join(' / ')} (${m.email || m.id})`;
}

function renderLogBody(log) {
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
          parts.push(
            a.actions.map((x) => `[${x.text || x.name}] ${x.value || ''}`).join(' | ')
          );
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
  return escapeMd(text);
}

function buildMarkdown({ channelId, collectedAt, logs, members, rawHash }) {
  const lines = [];
  lines.push(`# Dooray Channel ${channelId}`);
  lines.push('');
  lines.push(`- 수집시각(KST): ${collectedAt}`);
  lines.push(`- 메시지 수: ${logs.length}`);
  lines.push(`- seq 범위: ${logs[0]?.seq ?? '-'} ~ ${logs[logs.length - 1]?.seq ?? '-'}`);
  lines.push(`- raw.jsonl SHA-256: \`${rawHash}\``);
  lines.push(`- 첨부파일: 미다운로드 (메타만 기록)`);
  lines.push('');
  lines.push('## 참여자 (메시지에 등장)');
  lines.push('');
  const seen = new Set();
  for (const log of logs) {
    if (!log.senderId || seen.has(log.senderId)) continue;
    seen.add(log.senderId);
    const m = members.get(log.senderId);
    if (m) {
      lines.push(`- ${m.name} | ${m.department} | ${m.rank} | ${m.email} | id=${m.id}`);
    } else {
      lines.push(`- (미해석) id=${log.senderId}`);
    }
  }
  lines.push('');
  lines.push('## 대화');
  lines.push('');

  for (const log of logs) {
    const type = TYPE[log.type] || `type${log.type}`;
    const when = fmtKst(log.sentAt);
    const who = senderLabel(members, log.senderId);
    lines.push(`### ${when} | seq=${log.seq} | ${type}`);
    lines.push(`- id: \`${log.id}\``);
    lines.push(`- sender: ${who}`);
    lines.push('');
    lines.push(renderLogBody(log));
    lines.push('');
    lines.push('---');
    lines.push('');
  }
  return lines.join('\n');
}

function buildHtml({ channelId, collectedAt, logs, members }) {
  const rows = logs
    .map((log) => {
      const type = TYPE[log.type] || `type${log.type}`;
      const when = fmtKst(log.sentAt);
      const who = senderLabel(members, log.senderId);
      const body = renderLogBody(log)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      return `<article class="msg" data-seq="${log.seq}">
  <header><time>${when}</time> <span class="type">${type}</span> <span class="seq">#${log.seq}</span></header>
  <div class="who">${who.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>
  <pre class="body">${body}</pre>
</article>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8"/>
<title>Dooray ${channelId}</title>
<style>
  body { font-family: "Malgun Gothic", "Apple SD Gothic Neo", sans-serif; margin: 24px; color: #111; background: #f7f7f5; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  .meta { color: #555; font-size: 13px; margin-bottom: 24px; }
  .msg { background: #fff; border: 1px solid #ddd; border-radius: 6px; padding: 12px 14px; margin: 0 0 10px; page-break-inside: avoid; }
  .msg header { font-size: 12px; color: #666; margin-bottom: 4px; }
  .who { font-weight: 700; font-size: 13px; margin-bottom: 6px; }
  .body { white-space: pre-wrap; word-break: break-word; font-family: inherit; font-size: 13px; margin: 0; line-height: 1.45; }
  .type { background: #eee; padding: 1px 6px; border-radius: 3px; }
</style>
</head>
<body>
<h1>Dooray Channel ${channelId}</h1>
<div class="meta">수집: ${collectedAt} · 메시지 ${logs.length}건 · 첨부 미포함</div>
${rows}
</body>
</html>`;
}

async function screenshotHtml(context, htmlPath, pngDir) {
  fs.mkdirSync(pngDir, { recursive: true });
  const page = await context.newPage();
  await page.setViewportSize({ width: 1200, height: 1600 });
  await page.goto('file:///' + htmlPath.replace(/\\/g, '/'), { waitUntil: 'load' });

  const totalHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  const viewport = 1600;
  const overlap = 80;
  let top = 0;
  let idx = 1;
  const files = [];

  while (top < totalHeight) {
    await page.evaluate((y) => window.scrollTo(0, y), top);
    await sleep(100);
    const file = path.join(pngDir, `page-${String(idx).padStart(3, '0')}.png`);
    await page.screenshot({ path: file, fullPage: false });
    files.push(file);
    idx += 1;
    top += viewport - overlap;
    if (idx > 500) break; // safety
  }

  // 전체 한 장도 (너무 길면 스킵)
  if (totalHeight <= 30000) {
    const full = path.join(pngDir, 'full.png');
    await page.screenshot({ path: full, fullPage: true });
    files.push(full);
  }

  await page.close();
  return files;
}

async function exportChannel(page, context, channelId) {
  const collectedAt = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' });
  const outDir = path.join(OUT_ROOT, channelId);
  fs.mkdirSync(outDir, { recursive: true });

  console.log(`\n=== channel ${channelId} ===`);
  const { logs, rawPages } = await fetchAllLogs(page, channelId);

  const senderIds = logs.flatMap((l) => [l.senderId, l.creatorId].filter(Boolean));
  console.log(`  resolving ${new Set(senderIds).size} members...`);
  const members = await fetchMembers(page, senderIds);

  const rawPath = path.join(outDir, 'raw.jsonl');
  const rawLines = rawPages.map((p) => JSON.stringify(p)).join('\n') + '\n';
  fs.writeFileSync(rawPath, rawLines, 'utf8');
  const rawHash = sha256(rawLines);

  const md = buildMarkdown({ channelId, collectedAt, logs, members, rawHash });
  const mdPath = path.join(outDir, 'chat.md');
  fs.writeFileSync(mdPath, md, 'utf8');

  const membersPath = path.join(outDir, 'members.json');
  fs.writeFileSync(
    membersPath,
    JSON.stringify(Object.fromEntries(members), null, 2),
    'utf8'
  );

  const html = buildHtml({ channelId, collectedAt, logs, members });
  const htmlPath = path.join(outDir, 'chat.html');
  fs.writeFileSync(htmlPath, html, 'utf8');

  console.log('  screenshots...');
  const pngDir = path.join(outDir, 'screenshots');
  const pngs = await screenshotHtml(context, htmlPath, pngDir);

  const meta = {
    channelId,
    base: BASE,
    collectedAt,
    messageCount: logs.length,
    seqFrom: logs[0]?.seq ?? null,
    seqTo: logs[logs.length - 1]?.seq ?? null,
    rawSha256: rawHash,
    outputs: {
      md: mdPath,
      html: htmlPath,
      raw: rawPath,
      members: membersPath,
      screenshots: pngs,
    },
  };
  fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify(meta, null, 2), 'utf8');
  console.log(`  done: ${logs.length} msgs → ${outDir}`);
  return meta;
}

async function main() {
  const channelIds = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  if (!channelIds.length) {
    console.error('Usage: node export-channel.js <channelId> [channelId...]');
    process.exit(1);
  }
  if (!fs.existsSync(AUTH)) {
    console.error(`auth missing: ${AUTH}\n먼저: node save-auth.js`);
    process.exit(1);
  }

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ storageState: AUTH });
  const page = await context.newPage();
  await page.goto(`${BASE}/messenger?pt=c`, { waitUntil: 'domcontentloaded' });
  await sleep(1500);

  // 세션 체크
  const probe = await apiGet(
    page,
    `/messenger/v1/api/channel/${channelIds[0]}/logs?limit=1&setLastChannel=false&v=${API_VER}`
  );
  if (!probe.ok || probe.status === 401 || probe.json?.header?.isSuccessful === false) {
    console.error('세션 만료/실패. node save-auth.js 다시 실행.');
    console.error(probe.status, probe.text?.slice(0, 300));
    await browser.close();
    process.exit(1);
  }

  for (const id of channelIds) {
    await exportChannel(page, context, id);
  }

  await browser.close();
  console.log('\nall done');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
