/**
 * 이미지 기반 PDF 생성.
 *
 * PDF 본문은 텍스트가 아니라 최종 캡처 이미지(워터마크/정보바 포함)를 넣는다.
 * PDF 권한 제한은 일반 PDF 뷰어가 지켜주는 권한 설정에 가깝다.
 * 일부 PDF 편집/변환 도구는 이 제한을 무시하거나 제거할 수 있다. 완전한 보안이 아니다.
 *
 * 해시는 추적 및 단순 변조 확인용이며, 전자서명 수준의 무결성 보장은 아니다.
 * PDF 파일 자체 해시를 PDF 메타데이터에 넣으면 자기참조로 값이 바뀌므로 넣지 않는다.
 */
(() => {
  const PDF_MAX_PT = 14400; // PDF 페이지 한 변 상한(포인트)

  function randomOwnerPassword() {
    // 하드코딩 금지 — 매 생성마다 랜덤
    if (crypto?.randomUUID) {
      return `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, '');
    }
    const a = new Uint8Array(32);
    crypto.getRandomValues(a);
    return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function canvasToJpegBytes(canvas, quality = 0.92) {
    const Seal = window.DoorayCaptureSeal;
    const blob = await Seal.canvasToBlob(canvas, 'image/jpeg', quality);
    return new Uint8Array(await blob.arrayBuffer());
  }

  /**
   * @param {object} args
   * @param {HTMLCanvasElement} args.canvas - 워터마크/정보바 적용된 최종 캔버스
   * @param {object} args.meta
   * @param {boolean} [args.restrictPermissions=true]
   * @param {'single'|'a4-split'} [args.layout='single'] - a4-split은 추후 확장용 훅
   */
  async function buildImagePdf(args) {
    const {
      canvas,
      meta = {},
      restrictPermissions = true,
      layout = 'single',
    } = args;

    if (!window.PDFLib?.PDFDocument) {
      throw new Error('pdf-lib 미로드');
    }
    if (layout !== 'single') {
      // 추후 A4 분할 모드 확장 지점
      console.warn('[DoorayPdfExport] layout=', layout, '→ 현재는 single만 지원, single로 진행');
    }

    const { PDFDocument } = window.PDFLib;
    const Seal = window.DoorayCaptureSeal;

    let pageW = canvas.width;
    let pageH = canvas.height;
    const fit = Math.min(1, PDF_MAX_PT / Math.max(pageW, 1), PDF_MAX_PT / Math.max(pageH, 1));
    if (fit < 1) {
      pageW = Math.max(1, Math.floor(pageW * fit));
      pageH = Math.max(1, Math.floor(pageH * fit));
    }

    let jpegBytes;
    try {
      jpegBytes = await canvasToJpegBytes(canvas, 0.92);
    } catch (e) {
      throw new Error(`PDF용 이미지 인코딩 실패: ${e.message || e}`);
    }

    let pdfDoc;
    try {
      pdfDoc = await PDFDocument.create();
      const jpg = await pdfDoc.embedJpg(jpegBytes);
      const page = pdfDoc.addPage([pageW, pageH]);
      page.drawImage(jpg, { x: 0, y: 0, width: pageW, height: pageH });

      pdfDoc.setTitle(`${meta.serviceName || 'Dooray Chat Export'} capture`);
      pdfDoc.setAuthor(meta.serviceName || 'Dooray Chat Export');
      pdfDoc.setSubject(
        [
          `captureId=${meta.captureId || ''}`,
          `exportedAt=${meta.exportedAt || ''}`,
          meta.imageHash ? `imageSHA256=${meta.imageHash}` : '',
          `ext=${meta.extensionVersion || ''}`,
        ]
          .filter(Boolean)
          .join(' | ')
      );
      pdfDoc.setKeywords([
        'Dooray Chat Export',
        meta.captureId || '',
        meta.imageHash || '',
      ].filter(Boolean));
      pdfDoc.setProducer('Dooray Chat Export (image-based PDF)');
      pdfDoc.setCreator(`Dooray Chat Export v${meta.extensionVersion || '?'}`);
    } catch (e) {
      throw new Error(
        `PDF 생성 실패(캡처가 너무 길거나 메모리가 부족할 수 있음): ${e.message || e}`
      );
    }

    let pdfBytes = await pdfDoc.save({ useObjectStreams: false });
    let permissionsApplied = false;
    let permissionsWarning = '';

    /*
     * PDF 읽기 제한은 일반 PDF 뷰어에서 편집/복사/인쇄/페이지 추출을 억제하기 위한 설정이다.
     * 모든 도구에서 강제되는 완전한 보안 기능은 아니다.
     * user password 없음(열람 자유) + owner password만 랜덤 생성.
     */
    if (restrictPermissions) {
      try {
        const encryptFn = window.PdfEncrypt?.encryptPDF;
        if (typeof encryptFn !== 'function') {
          permissionsWarning =
            'PDF 권한 제한 라이브러리 미지원 — PDF는 생성됐으나 권한 제한은 적용되지 않았습니다.';
        } else {
          const ownerPassword = randomOwnerPassword();
          const encrypted = await encryptFn(new Uint8Array(pdfBytes), '', {
            ownerPassword,
            algorithm: 'RC4',
            allowPrinting: false,
            allowModifying: false,
            allowCopying: false,
            allowAnnotating: false,
            allowFillingForms: false,
            allowExtraction: false,
            allowAssembly: false,
            allowHighQualityPrint: false,
          });
          pdfBytes = encrypted;
          permissionsApplied = true;
        }
      } catch (e) {
        permissionsWarning = `PDF 권한 제한 적용 실패(PDF는 저장됨): ${e.message || e}`;
        console.warn('[DoorayPdfExport]', permissionsWarning);
      }
    }

    // PDF 파일 bytes 해시 — 메타데이터에 넣지 않음(자기참조). 호출측 로그/UI용.
    const pdfHash = await Seal.sha256Hex(pdfBytes);

    return {
      bytes: pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes),
      pdfHash,
      imageHash: meta.imageHash || null,
      permissionsApplied,
      permissionsWarning,
      pageSize: { width: pageW, height: pageH, scaled: fit < 1 },
    };
  }

  window.DoorayPdfExport = {
    buildImagePdf,
    randomOwnerPassword,
    PDF_MAX_PT,
  };
})();
