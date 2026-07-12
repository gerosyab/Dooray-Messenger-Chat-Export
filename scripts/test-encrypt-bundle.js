const fs = require('fs');
const s = fs.readFileSync('extension/pdf-encrypt.bundle.js', 'utf8');
console.log('len', s.length);
const i = s.lastIndexOf('return');
console.log('last return at', i);
console.log(s.slice(Math.max(0, s.length - 300)));
globalThis.PDFLib = {
  PDFDocument: 1,
  PDFName: 1,
  PDFHexString: 1,
  PDFString: 1,
  PDFDict: 1,
  PDFArray: 1,
  PDFRawStream: 1,
  PDFNumber: 1,
};
try {
  eval(s);
  console.log('PdfEncrypt', typeof PdfEncrypt, PdfEncrypt && Object.keys(PdfEncrypt));
} catch (e) {
  console.error('eval err', e);
}
