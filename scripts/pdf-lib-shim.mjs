/** Browser shim: map pdf-lib imports to global PDFLib (loaded via pdf-lib.min.js). */
const lib = globalThis.PDFLib;
if (!lib) {
  throw new Error('PDFLib global missing — load pdf-lib.min.js first');
}
export const PDFDocument = lib.PDFDocument;
export const PDFName = lib.PDFName;
export const PDFDict = lib.PDFDict;
export const PDFHexString = lib.PDFHexString;
export const PDFString = lib.PDFString;
export const PDFNumber = lib.PDFNumber;
export const PDFArray = lib.PDFArray;
export const PDFRawStream = lib.PDFRawStream;
export const decodePDFRawStream = lib.decodePDFRawStream;
export default lib;
