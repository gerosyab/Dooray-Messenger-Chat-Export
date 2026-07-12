/**
 * 캡처 후처리: canvas 픽셀 워터마크 / 하단 정보바 / SHA-256
 *
 * 해시는 추적 및 단순 변조 확인용이며, 전자서명 수준의 무결성 보장은 아니다.
 */
(() => {
  const EXT_NAME = 'Dooray Chat Export';

  function createCaptureId() {
    if (crypto?.randomUUID) return crypto.randomUUID();
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  function formatExportStamp(date = new Date()) {
    return date.toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' });
  }

  async function sha256Hex(bytes) {
    const buf = bytes instanceof ArrayBuffer ? bytes : bytes.buffer
      ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
      : bytes;
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  function canvasToBlob(canvas, type = 'image/png', quality) {
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob(
          (b) => {
            if (b) return resolve(b);
            reject(new Error('canvas.toBlob failed'));
          },
          type,
          quality
        );
      } catch (e) {
        reject(e);
      }
    });
  }

  async function canvasToPngBytes(canvas) {
    const blob = await canvasToBlob(canvas, 'image/png');
    return new Uint8Array(await blob.arrayBuffer());
  }

  /**
   * 자잘한 반복 워터마크.
   * 핵심: stepX는 반드시 measureText(문구폭)+여백. 고정 stepX면 긴 문구가 같은 줄에서 겹쳐 뭉개짐.
   */
  function drawWatermark(ctx, width, height, text) {
    const unit = String(text || '').trim();
    if (!unit) return;

    const fontSize = Math.max(12, Math.min(15, Math.round(width * 0.014)));
    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#1a1a1a';
    ctx.font = `600 ${fontSize}px "Malgun Gothic","Segoe UI",sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    const textW = Math.ceil(ctx.measureText(unit).width);
    // 한 유닛이 다음 유닛과 겹치지 않도록 — 문구 폭 + 여백
    const gapX = Math.max(28, Math.round(fontSize * 2.5));
    const stepX = textW + gapX;
    const stepY = Math.max(28, Math.round(fontSize * 3.2));
    const angle = (-28 * Math.PI) / 180;

    const diag = Math.sqrt(width * width + height * height);
    ctx.translate(width / 2, height / 2);
    ctx.rotate(angle);

    const start = -diag;
    const end = diag;
    let row = 0;
    for (let y = start; y < end; y += stepY) {
      const xOff = (row % 2) * (stepX / 2);
      for (let x = start + xOff; x < end; x += stepX) {
        ctx.fillText(unit, x, y);
      }
      row += 1;
    }
    ctx.restore();
  }

  /** 워터마크 한 줄용 — 짧고 필드 구분 명확 */
  function buildWatermarkUnit({ serviceName, exportedAt, captureId }) {
    const name = String(serviceName || EXT_NAME)
      .replace(/\s+/g, '')
      .slice(0, 18);
    // 초 단위 제거해 길이↓, 구분자 넓게
    const when = String(exportedAt || '')
      .replace(/:\d{2}$/, '')
      .trim();
    const id = String(captureId || '').replace(/-/g, '').slice(0, 8);
    return `${name}   ${when}   ${id}`;
  }

  function measureInfoBarHeight(width) {
    const pad = Math.max(10, Math.round(width * 0.012));
    const lineH = Math.max(13, Math.round(width * 0.018));
    return pad * 2 + lineH * 4 + 6;
  }

  function drawInfoBar(ctx, width, barY, barH, info) {
    ctx.save();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, barY, width, barH);

    const pad = Math.max(10, Math.round(width * 0.012));
    const lineH = Math.max(13, Math.round(width * 0.018));
    const fontSize = Math.max(11, Math.min(15, lineH - 1));
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `500 ${fontSize}px "Malgun Gothic","Segoe UI",sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    const lines = [
      `${EXT_NAME}  ·  v${info.extensionVersion || '?'}  ·  captureId=${info.captureId}`,
      `추출일시: ${info.exportedAt}`,
      `URL: ${info.pageUrl || info.origin || '-'}`,
      info.pageLabel ? `페이지: ${info.pageLabel}` : '페이지: single',
    ];
    if (info.showHash && info.imageHash) {
      lines[3] = (info.pageLabel ? `페이지: ${info.pageLabel}  ·  ` : '') +
        `SHA256: ${info.imageHash.slice(0, 20)}…`;
    }

    let y = barY + pad;
    for (const line of lines) {
      ctx.fillText(line, pad, y, width - pad * 2);
      y += lineH;
    }
    ctx.restore();
  }

  /**
   * @param {HTMLCanvasElement} srcCanvas
   * @param {object} opts
   * @returns {Promise<{canvas: HTMLCanvasElement, captureId: string, exportedAt: string, imageHash: string|null, meta: object}>}
   */
  async function sealCanvas(srcCanvas, opts = {}) {
    const captureId = opts.captureId || createCaptureId();
    const exportedAt = opts.exportedAt || formatExportStamp();
    const applyWatermark = opts.watermark !== false;
    const applyInfoBar = opts.infoBar !== false;
    const extensionVersion = opts.extensionVersion || '0';
    const pageUrl = opts.pageUrl || '';
    const origin = opts.origin || '';
    const pageLabel = opts.pageLabel || '';
    const serviceName = opts.serviceName || EXT_NAME;

    const barH = applyInfoBar ? measureInfoBarHeight(srcCanvas.width) : 0;
    const out = document.createElement('canvas');
    out.width = srcCanvas.width;
    out.height = srcCanvas.height + barH;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(srcCanvas, 0, 0);

    if (applyWatermark) {
      const wmText = buildWatermarkUnit({
        serviceName,
        exportedAt,
        captureId,
      });
      drawWatermark(ctx, out.width, srcCanvas.height, wmText);
    }

    // 정보바에는 자기참조 해시를 넣지 않음. 최종 PNG 해시는 완료 후 계산.
    if (applyInfoBar) {
      drawInfoBar(ctx, out.width, srcCanvas.height, barH, {
        captureId,
        exportedAt,
        pageUrl,
        origin,
        extensionVersion,
        pageLabel,
        showHash: false,
      });
    }

    let imageHash = null;
    if (opts.computeHash !== false) {
      // 해시는 추적 및 단순 변조 확인용이며, 전자서명 수준의 무결성 보장은 아니다.
      const bytes = await canvasToPngBytes(out);
      imageHash = await sha256Hex(bytes);
    }

    return {
      canvas: out,
      captureId,
      exportedAt,
      imageHash,
      meta: {
        captureId,
        exportedAt,
        pageUrl,
        origin,
        extensionVersion,
        pageLabel,
        watermark: applyWatermark,
        infoBar: applyInfoBar,
        imageHash,
      },
    };
  }

  async function sliceCanvasToPngParts(canvas, maxH = 8000) {
    const parts = [];
    if (canvas.height <= maxH) {
      parts.push({ nameSuffix: '', blob: await canvasToBlob(canvas, 'image/png') });
      return parts;
    }
    let y = 0;
    let part = 1;
    while (y < canvas.height) {
      const h = Math.min(maxH, canvas.height - y);
      const slice = document.createElement('canvas');
      slice.width = canvas.width;
      slice.height = h;
      const sctx = slice.getContext('2d');
      sctx.fillStyle = '#ffffff';
      sctx.fillRect(0, 0, slice.width, slice.height);
      sctx.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
      parts.push({
        nameSuffix: `-p${String(part).padStart(2, '0')}`,
        blob: await canvasToBlob(slice, 'image/png'),
        pageIndex: part,
        pageTotal: null,
      });
      y += h;
      part += 1;
      if (part > 50) break;
    }
    const total = parts.length;
    parts.forEach((p) => {
      p.pageTotal = total;
    });
    return parts;
  }

  window.DoorayCaptureSeal = {
    EXT_NAME,
    createCaptureId,
    formatExportStamp,
    sha256Hex,
    canvasToBlob,
    canvasToPngBytes,
    drawWatermark,
    buildWatermarkUnit,
    drawInfoBar,
    sealCanvas,
    sliceCanvasToPngParts,
  };
})();
