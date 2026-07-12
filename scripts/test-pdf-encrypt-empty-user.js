const fs = require('fs');
const { PDFDocument } = require('pdf-lib');

async function main() {
  globalThis.PDFLib = require('pdf-lib');
  eval(fs.readFileSync('extension/pdf-encrypt.bundle.js', 'utf8'));
  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 200]);
  page.drawText('hi');
  const bytes = await doc.save({ useObjectStreams: false });
  const enc = await PdfEncrypt.encryptPDF(bytes, '', {
    ownerPassword: 'owner-secret-random',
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
  console.log('ok', bytes.length, '->', enc.length);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
