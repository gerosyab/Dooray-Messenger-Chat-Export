var PdfEncrypt = (() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __commonJS = (cb, mod) => function __require() {
    try {
      return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
    } catch (e) {
      throw mod = 0, e;
    }
  };
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // node_modules/@pdfsmaller/pdf-encrypt/dist/crypto-rc4.js
  var require_crypto_rc4 = __commonJS({
    "node_modules/@pdfsmaller/pdf-encrypt/dist/crypto-rc4.js"(exports, module) {
      function md52(data) {
        const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
        const S = [
          7,
          12,
          17,
          22,
          7,
          12,
          17,
          22,
          7,
          12,
          17,
          22,
          7,
          12,
          17,
          22,
          5,
          9,
          14,
          20,
          5,
          9,
          14,
          20,
          5,
          9,
          14,
          20,
          5,
          9,
          14,
          20,
          4,
          11,
          16,
          23,
          4,
          11,
          16,
          23,
          4,
          11,
          16,
          23,
          4,
          11,
          16,
          23,
          6,
          10,
          15,
          21,
          6,
          10,
          15,
          21,
          6,
          10,
          15,
          21,
          6,
          10,
          15,
          21
        ];
        const K = new Uint32Array([
          3614090360,
          3905402710,
          606105819,
          3250441966,
          4118548399,
          1200080426,
          2821735955,
          4249261313,
          1770035416,
          2336552879,
          4294925233,
          2304563134,
          1804603682,
          4254626195,
          2792965006,
          1236535329,
          4129170786,
          3225465664,
          643717713,
          3921069994,
          3593408605,
          38016083,
          3634488961,
          3889429448,
          568446438,
          3275163606,
          4107603335,
          1163531501,
          2850285829,
          4243563512,
          1735328473,
          2368359562,
          4294588738,
          2272392833,
          1839030562,
          4259657740,
          2763975236,
          1272893353,
          4139469664,
          3200236656,
          681279174,
          3936430074,
          3572445317,
          76029189,
          3654602809,
          3873151461,
          530742520,
          3299628645,
          4096336452,
          1126891415,
          2878612391,
          4237533241,
          1700485571,
          2399980690,
          4293915773,
          2240044497,
          1873313359,
          4264355552,
          2734768916,
          1309151649,
          4149444226,
          3174756917,
          718787259,
          3951481745
        ]);
        let a0 = 1732584193;
        let b0 = 4023233417;
        let c0 = 2562383102;
        let d0 = 271733878;
        const msgLen = bytes.length;
        const msgBitLen = msgLen * 8;
        const msgLenPadded = msgLen + 9 + 63 & ~63;
        const msg = new Uint8Array(msgLenPadded);
        msg.set(bytes);
        msg[msgLen] = 128;
        const dataView = new DataView(msg.buffer);
        dataView.setUint32(msgLenPadded - 8, msgBitLen, true);
        dataView.setUint32(msgLenPadded - 4, 0, true);
        for (let offset = 0; offset < msgLenPadded; offset += 64) {
          const chunk = new Uint32Array(msg.buffer, offset, 16);
          let a = a0, b = b0, c = c0, d = d0;
          for (let i = 0; i < 64; i++) {
            let f, g;
            if (i < 16) {
              f = b & c | ~b & d;
              g = i;
            } else if (i < 32) {
              f = d & b | ~d & c;
              g = (5 * i + 1) % 16;
            } else if (i < 48) {
              f = b ^ c ^ d;
              g = (3 * i + 5) % 16;
            } else {
              f = c ^ (b | ~d);
              g = 7 * i % 16;
            }
            f = f + a + K[i] + chunk[g] >>> 0;
            a = d;
            d = c;
            c = b;
            b = b + (f << S[i] | f >>> 32 - S[i]) >>> 0;
          }
          a0 = a0 + a >>> 0;
          b0 = b0 + b >>> 0;
          c0 = c0 + c >>> 0;
          d0 = d0 + d >>> 0;
        }
        const result = new Uint8Array(16);
        const view = new DataView(result.buffer);
        view.setUint32(0, a0, true);
        view.setUint32(4, b0, true);
        view.setUint32(8, c0, true);
        view.setUint32(12, d0, true);
        return result;
      }
      var RC42 = class {
        constructor(key) {
          this.s = new Uint8Array(256);
          this.i = 0;
          this.j = 0;
          for (let i = 0; i < 256; i++) {
            this.s[i] = i;
          }
          let j = 0;
          for (let i = 0; i < 256; i++) {
            j = j + this.s[i] + key[i % key.length] & 255;
            [this.s[i], this.s[j]] = [this.s[j], this.s[i]];
          }
        }
        /**
         * Encrypt/decrypt data
         * @param {Uint8Array} data - Data to encrypt or decrypt
         * @returns {Uint8Array} - Encrypted/decrypted data
         */
        process(data) {
          const result = new Uint8Array(data.length);
          for (let k = 0; k < data.length; k++) {
            this.i = this.i + 1 & 255;
            this.j = this.j + this.s[this.i] & 255;
            [this.s[this.i], this.s[this.j]] = [this.s[this.j], this.s[this.i]];
            const t = this.s[this.i] + this.s[this.j] & 255;
            result[k] = data[k] ^ this.s[t];
          }
          return result;
        }
      };
      function hexToBytes2(hex) {
        const bytes = new Uint8Array(hex.length / 2);
        for (let i = 0; i < bytes.length; i++) {
          bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
        }
        return bytes;
      }
      function bytesToHex2(bytes) {
        return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
      }
      module.exports = { md5: md52, RC4: RC42, hexToBytes: hexToBytes2, bytesToHex: bytesToHex2 };
    }
  });

  // node_modules/@pdfsmaller/pdf-encrypt/dist/crypto-aes.js
  var require_crypto_aes = __commonJS({
    "node_modules/@pdfsmaller/pdf-encrypt/dist/crypto-aes.js"(exports, module) {
      function concat2(...arrays) {
        const totalLength = arrays.reduce((sum, arr) => sum + arr.length, 0);
        const result = new Uint8Array(totalLength);
        let offset = 0;
        for (const arr of arrays) {
          result.set(arr, offset);
          offset += arr.length;
        }
        return result;
      }
      async function sha2562(data) {
        const hash = await crypto.subtle.digest("SHA-256", data);
        return new Uint8Array(hash);
      }
      async function sha3842(data) {
        const hash = await crypto.subtle.digest("SHA-384", data);
        return new Uint8Array(hash);
      }
      async function sha5122(data) {
        const hash = await crypto.subtle.digest("SHA-512", data);
        return new Uint8Array(hash);
      }
      async function aes128CbcEncrypt(data, key, iv) {
        const cryptoKey = await crypto.subtle.importKey("raw", key, "AES-CBC", false, ["encrypt"]);
        const encrypted = await crypto.subtle.encrypt({ name: "AES-CBC", iv }, cryptoKey, data);
        return new Uint8Array(encrypted).slice(0, data.byteLength);
      }
      async function aes256CbcEncrypt2(data, key, iv) {
        const cryptoKey = await crypto.subtle.importKey("raw", key, "AES-CBC", false, ["encrypt"]);
        const encrypted = await crypto.subtle.encrypt({ name: "AES-CBC", iv }, cryptoKey, data);
        return new Uint8Array(encrypted);
      }
      async function aes256CbcEncryptNoPad2(data, key, iv) {
        const cryptoKey = await crypto.subtle.importKey("raw", key, "AES-CBC", false, ["encrypt"]);
        const encrypted = await crypto.subtle.encrypt({ name: "AES-CBC", iv }, cryptoKey, data);
        return new Uint8Array(encrypted).slice(0, data.byteLength);
      }
      async function aes256EcbEncryptBlock2(block, key) {
        const iv = new Uint8Array(16);
        const cryptoKey = await crypto.subtle.importKey("raw", key, "AES-CBC", false, ["encrypt"]);
        const encrypted = await crypto.subtle.encrypt({ name: "AES-CBC", iv }, cryptoKey, block);
        return new Uint8Array(encrypted).slice(0, 16);
      }
      async function importAES256Key2(key) {
        return await crypto.subtle.importKey("raw", key, "AES-CBC", false, ["encrypt"]);
      }
      async function aes256CbcEncryptWithKey2(data, cryptoKey, iv) {
        const encrypted = await crypto.subtle.encrypt({ name: "AES-CBC", iv }, cryptoKey, data);
        return new Uint8Array(encrypted);
      }
      async function computeHash2B2(password, salt, userKey) {
        const input = concat2(password, salt, userKey);
        let K = await sha2562(input);
        let i = 0;
        let E;
        while (true) {
          const block = concat2(password, K, userKey);
          const K1 = new Uint8Array(block.length * 64);
          for (let j = 0; j < 64; j++) {
            K1.set(block, j * block.length);
          }
          const aesKey = K.slice(0, 16);
          const aesIV = K.slice(16, 32);
          E = await aes128CbcEncrypt(K1, aesKey, aesIV);
          let byteSum = 0;
          for (let j = 0; j < 16; j++) {
            byteSum += E[j];
          }
          const hashSelect = byteSum % 3;
          if (hashSelect === 0) {
            K = await sha2562(E);
          } else if (hashSelect === 1) {
            K = await sha3842(E);
          } else {
            K = await sha5122(E);
          }
          i++;
          if (i >= 64 && E[E.length - 1] <= i - 32) {
            break;
          }
        }
        return K.slice(0, 32);
      }
      module.exports = { sha256: sha2562, sha384: sha3842, sha512: sha5122, aes128CbcEncrypt, aes256CbcEncrypt: aes256CbcEncrypt2, aes256CbcEncryptNoPad: aes256CbcEncryptNoPad2, aes256EcbEncryptBlock: aes256EcbEncryptBlock2, importAES256Key: importAES256Key2, aes256CbcEncryptWithKey: aes256CbcEncryptWithKey2, computeHash2B: computeHash2B2, concat: concat2 };
    }
  });

  // node_modules/@pdfsmaller/pdf-encrypt/dist/pdf-encrypt.mjs
  var pdf_encrypt_exports = {};
  __export(pdf_encrypt_exports, {
    encryptPDF: () => encryptPDF
  });

  // scripts/pdf-lib-shim.mjs
  var lib = globalThis.PDFLib;
  if (!lib) {
    throw new Error("PDFLib global missing \u2014 load pdf-lib.min.js first");
  }
  var PDFDocument = lib.PDFDocument;
  var PDFName = lib.PDFName;
  var PDFDict = lib.PDFDict;
  var PDFHexString = lib.PDFHexString;
  var PDFString = lib.PDFString;
  var PDFNumber = lib.PDFNumber;
  var PDFArray = lib.PDFArray;
  var PDFRawStream = lib.PDFRawStream;
  var decodePDFRawStream = lib.decodePDFRawStream;

  // node_modules/@pdfsmaller/pdf-encrypt/dist/pdf-encrypt.mjs
  var import_crypto_rc4 = __toESM(require_crypto_rc4(), 1);
  var import_crypto_aes = __toESM(require_crypto_aes(), 1);
  var PADDING = new Uint8Array([
    40,
    191,
    78,
    94,
    78,
    117,
    138,
    65,
    100,
    0,
    78,
    86,
    255,
    250,
    1,
    8,
    46,
    46,
    0,
    182,
    208,
    104,
    62,
    128,
    47,
    12,
    169,
    254,
    100,
    83,
    105,
    122
  ]);
  var PERM_FLAGS = {
    PRINT: 4,
    // Bit 3
    MODIFY: 8,
    // Bit 4
    COPY: 16,
    // Bit 5
    ANNOTATE: 32,
    // Bit 6
    FILL_FORMS: 256,
    // Bit 9
    EXTRACT: 512,
    // Bit 10
    ASSEMBLE: 1024,
    // Bit 11
    PRINT_HIGH_QUALITY: 2048
    // Bit 12
  };
  function buildPermissions(options) {
    let P = 4294963200 | 192;
    if (options.allowPrinting !== false) P |= PERM_FLAGS.PRINT;
    if (options.allowModifying !== false) P |= PERM_FLAGS.MODIFY;
    if (options.allowCopying !== false) P |= PERM_FLAGS.COPY;
    if (options.allowAnnotating !== false) P |= PERM_FLAGS.ANNOTATE;
    if (options.allowFillingForms !== false) P |= PERM_FLAGS.FILL_FORMS;
    if (options.allowExtraction !== false) P |= PERM_FLAGS.EXTRACT;
    if (options.allowAssembly !== false) P |= PERM_FLAGS.ASSEMBLE;
    if (options.allowHighQualityPrint !== false) P |= PERM_FLAGS.PRINT_HIGH_QUALITY;
    return P | 0;
  }
  function padPassword(password) {
    const pwdBytes = new TextEncoder().encode(password);
    const padded = new Uint8Array(32);
    if (pwdBytes.length >= 32) {
      padded.set(pwdBytes.slice(0, 32));
    } else {
      padded.set(pwdBytes);
      padded.set(PADDING.slice(0, 32 - pwdBytes.length), pwdBytes.length);
    }
    return padded;
  }
  function computeEncryptionKeyRC4(userPassword, ownerKey, permissions, fileId) {
    const paddedPwd = padPassword(userPassword);
    const hashInput = new Uint8Array(paddedPwd.length + ownerKey.length + 4 + fileId.length);
    let offset = 0;
    hashInput.set(paddedPwd, offset);
    offset += paddedPwd.length;
    hashInput.set(ownerKey, offset);
    offset += ownerKey.length;
    hashInput[offset++] = permissions & 255;
    hashInput[offset++] = permissions >> 8 & 255;
    hashInput[offset++] = permissions >> 16 & 255;
    hashInput[offset++] = permissions >> 24 & 255;
    hashInput.set(fileId, offset);
    let hash = (0, import_crypto_rc4.md5)(hashInput);
    for (let i = 0; i < 50; i++) {
      hash = (0, import_crypto_rc4.md5)(hash.slice(0, 16));
    }
    return hash.slice(0, 16);
  }
  function computeOwnerKeyRC4(ownerPassword, userPassword) {
    const paddedOwner = padPassword(ownerPassword || userPassword);
    let hash = (0, import_crypto_rc4.md5)(paddedOwner);
    for (let i = 0; i < 50; i++) {
      hash = (0, import_crypto_rc4.md5)(hash);
    }
    const paddedUser = padPassword(userPassword);
    let result = new Uint8Array(paddedUser);
    for (let i = 0; i < 20; i++) {
      const key = new Uint8Array(hash.length);
      for (let j = 0; j < hash.length; j++) {
        key[j] = hash[j] ^ i;
      }
      const rc4 = new import_crypto_rc4.RC4(key.slice(0, 16));
      result = rc4.process(result);
    }
    return result;
  }
  function computeUserKeyRC4(encryptionKey, fileId) {
    const hashInput = new Uint8Array(PADDING.length + fileId.length);
    hashInput.set(PADDING);
    hashInput.set(fileId, PADDING.length);
    const hash = (0, import_crypto_rc4.md5)(hashInput);
    const rc4 = new import_crypto_rc4.RC4(encryptionKey);
    let result = rc4.process(hash);
    for (let i = 1; i <= 19; i++) {
      const key = new Uint8Array(encryptionKey.length);
      for (let j = 0; j < encryptionKey.length; j++) {
        key[j] = encryptionKey[j] ^ i;
      }
      const rc4iter = new import_crypto_rc4.RC4(key);
      result = rc4iter.process(result);
    }
    const finalResult = new Uint8Array(32);
    finalResult.set(result);
    return finalResult;
  }
  function encryptObjectRC4(data, objectNum, generationNum, encryptionKey) {
    const keyInput = new Uint8Array(encryptionKey.length + 5);
    keyInput.set(encryptionKey);
    keyInput[encryptionKey.length] = objectNum & 255;
    keyInput[encryptionKey.length + 1] = objectNum >> 8 & 255;
    keyInput[encryptionKey.length + 2] = objectNum >> 16 & 255;
    keyInput[encryptionKey.length + 3] = generationNum & 255;
    keyInput[encryptionKey.length + 4] = generationNum >> 8 & 255;
    const objectKey = (0, import_crypto_rc4.md5)(keyInput);
    const rc4 = new import_crypto_rc4.RC4(objectKey.slice(0, Math.min(encryptionKey.length + 5, 16)));
    return rc4.process(data);
  }
  function saslPrepPassword(password) {
    const bytes = new TextEncoder().encode(password);
    return bytes.length > 127 ? bytes.slice(0, 127) : bytes;
  }
  function randomBytes(n) {
    const bytes = new Uint8Array(n);
    crypto.getRandomValues(bytes);
    return bytes;
  }
  async function computeUandUE(password, fileKey) {
    const validationSalt = randomBytes(8);
    const keySalt = randomBytes(8);
    const hash = await (0, import_crypto_aes.computeHash2B)(password, validationSalt, new Uint8Array(0));
    const U = new Uint8Array(48);
    U.set(hash, 0);
    U.set(validationSalt, 32);
    U.set(keySalt, 40);
    const ueKey = await (0, import_crypto_aes.computeHash2B)(password, keySalt, new Uint8Array(0));
    const zeroIV = new Uint8Array(16);
    const UE = await (0, import_crypto_aes.aes256CbcEncryptNoPad)(fileKey, ueKey, zeroIV);
    return { U, UE };
  }
  async function computeOandOE(password, fileKey, U) {
    const validationSalt = randomBytes(8);
    const keySalt = randomBytes(8);
    const hash = await (0, import_crypto_aes.computeHash2B)(password, validationSalt, U);
    const O = new Uint8Array(48);
    O.set(hash, 0);
    O.set(validationSalt, 32);
    O.set(keySalt, 40);
    const oeKey = await (0, import_crypto_aes.computeHash2B)(password, keySalt, U);
    const zeroIV = new Uint8Array(16);
    const OE = await (0, import_crypto_aes.aes256CbcEncryptNoPad)(fileKey, oeKey, zeroIV);
    return { O, OE };
  }
  async function computePerms(permissions, fileKey, encryptMetadata) {
    const block = new Uint8Array(16);
    block[0] = permissions & 255;
    block[1] = permissions >> 8 & 255;
    block[2] = permissions >> 16 & 255;
    block[3] = permissions >> 24 & 255;
    block[4] = 255;
    block[5] = 255;
    block[6] = 255;
    block[7] = 255;
    block[8] = encryptMetadata ? 84 : 70;
    block[9] = 97;
    block[10] = 100;
    block[11] = 98;
    const rand = randomBytes(4);
    block[12] = rand[0];
    block[13] = rand[1];
    block[14] = rand[2];
    block[15] = rand[3];
    return await (0, import_crypto_aes.aes256EcbEncryptBlock)(block, fileKey);
  }
  async function encryptObjectAES256(data, cryptoKey) {
    const iv = randomBytes(16);
    const encrypted = await (0, import_crypto_aes.aes256CbcEncryptWithKey)(data, cryptoKey, iv);
    const result = new Uint8Array(16 + encrypted.length);
    result.set(iv, 0);
    result.set(encrypted, 16);
    return result;
  }
  function encryptStringsRC4(obj, objectNum, generationNum, encryptionKey) {
    if (!obj) return;
    if (obj instanceof PDFString) {
      const originalBytes = obj.asBytes();
      const encrypted = encryptObjectRC4(originalBytes, objectNum, generationNum, encryptionKey);
      obj.value = Array.from(encrypted).map((b) => String.fromCharCode(b)).join("");
    } else if (obj instanceof PDFHexString) {
      const originalBytes = obj.asBytes();
      const encrypted = encryptObjectRC4(originalBytes, objectNum, generationNum, encryptionKey);
      obj.value = (0, import_crypto_rc4.bytesToHex)(encrypted);
    } else if (obj instanceof PDFDict) {
      for (const [key, value] of obj.entries()) {
        const keyName = key.asString();
        if (keyName !== "/Length" && keyName !== "/Filter" && keyName !== "/DecodeParms") {
          encryptStringsRC4(value, objectNum, generationNum, encryptionKey);
        }
      }
    } else if (obj instanceof PDFArray) {
      for (const element of obj.asArray()) {
        encryptStringsRC4(element, objectNum, generationNum, encryptionKey);
      }
    }
  }
  async function encryptStringsAES256(obj, objectNum, generationNum, cryptoKey) {
    if (!obj) return;
    if (obj instanceof PDFString) {
      const originalBytes = obj.asBytes();
      const encrypted = await encryptObjectAES256(originalBytes, cryptoKey);
      obj.value = Array.from(encrypted).map((b) => String.fromCharCode(b)).join("");
    } else if (obj instanceof PDFHexString) {
      const originalBytes = obj.asBytes();
      const encrypted = await encryptObjectAES256(originalBytes, cryptoKey);
      obj.value = (0, import_crypto_rc4.bytesToHex)(encrypted);
    } else if (obj instanceof PDFDict) {
      for (const [key, value] of obj.entries()) {
        const keyName = key.asString();
        if (keyName !== "/Length" && keyName !== "/Filter" && keyName !== "/DecodeParms") {
          await encryptStringsAES256(value, objectNum, generationNum, cryptoKey);
        }
      }
    } else if (obj instanceof PDFArray) {
      for (const element of obj.asArray()) {
        await encryptStringsAES256(element, objectNum, generationNum, cryptoKey);
      }
    }
  }
  async function encryptPDF(pdfBytes, userPassword, options = {}) {
    const algorithm = options.algorithm || "AES-256";
    const ownerPassword = options.ownerPassword || userPassword;
    if (algorithm === "AES-256") {
      return encryptPDF_AES256(pdfBytes, userPassword, ownerPassword, options);
    } else if (algorithm === "RC4") {
      return encryptPDF_RC4(pdfBytes, userPassword, ownerPassword, options);
    } else {
      throw new Error(`Unsupported algorithm: ${algorithm}. Use 'AES-256' or 'RC4'.`);
    }
  }
  async function encryptPDF_AES256(pdfBytes, userPassword, ownerPassword, options) {
    try {
      const pdfDoc = await PDFDocument.load(pdfBytes, {
        ignoreEncryption: true,
        updateMetadata: false
      });
      const context = pdfDoc.context;
      const permissions = buildPermissions(options);
      let fileId = getOrCreateFileId(context);
      const fileKey = randomBytes(32);
      const userPwdBytes = saslPrepPassword(userPassword);
      const ownerPwdBytes = saslPrepPassword(ownerPassword);
      const { U, UE } = await computeUandUE(userPwdBytes, fileKey);
      const { O, OE } = await computeOandOE(ownerPwdBytes, fileKey, U);
      const Perms = await computePerms(permissions, fileKey, true);
      const cryptoKey = await (0, import_crypto_aes.importAES256Key)(fileKey);
      const indirectObjects = context.enumerateIndirectObjects();
      for (const [ref, obj] of indirectObjects) {
        const objectNum = ref.objectNumber;
        const generationNum = ref.generationNumber || 0;
        if (obj instanceof PDFDict) {
          const filter = obj.get(PDFName.of("Filter"));
          if (filter && filter.asString() === "/Standard") continue;
        }
        if (obj instanceof PDFRawStream && obj.dict) {
          const type = obj.dict.get(PDFName.of("Type"));
          if (type) {
            const typeName = type.toString();
            if (typeName === "/XRef" || typeName === "/Sig") continue;
          }
        }
        if (obj instanceof PDFRawStream) {
          const streamData = obj.contents;
          const encrypted = await encryptObjectAES256(streamData, cryptoKey);
          obj.contents = encrypted;
          if (obj.dict) {
            await encryptStringsAES256(obj.dict, objectNum, generationNum, cryptoKey);
          }
        }
        if (!(obj instanceof PDFRawStream)) {
          await encryptStringsAES256(obj, objectNum, generationNum, cryptoKey);
        }
      }
      const stdCF = context.obj({
        Type: PDFName.of("CryptFilter"),
        CFM: PDFName.of("AESV3"),
        Length: PDFNumber.of(32),
        AuthEvent: PDFName.of("DocOpen")
      });
      const cfDict = context.obj({});
      cfDict.set(PDFName.of("StdCF"), stdCF);
      const encryptDict = context.obj({
        Filter: PDFName.of("Standard"),
        V: PDFNumber.of(5),
        R: PDFNumber.of(6),
        Length: PDFNumber.of(256),
        P: PDFNumber.of(permissions),
        O: PDFHexString.of((0, import_crypto_rc4.bytesToHex)(O)),
        U: PDFHexString.of((0, import_crypto_rc4.bytesToHex)(U)),
        OE: PDFHexString.of((0, import_crypto_rc4.bytesToHex)(OE)),
        UE: PDFHexString.of((0, import_crypto_rc4.bytesToHex)(UE)),
        Perms: PDFHexString.of((0, import_crypto_rc4.bytesToHex)(Perms)),
        StmF: PDFName.of("StdCF"),
        StrF: PDFName.of("StdCF"),
        CF: cfDict
      });
      encryptDict.set(PDFName.of("EncryptMetadata"), context.obj(true));
      const encryptRef = context.register(encryptDict);
      const trailer = context.trailerInfo;
      trailer.Encrypt = encryptRef;
      if (!trailer.ID) {
        const idHex1 = PDFHexString.of((0, import_crypto_rc4.bytesToHex)(fileId));
        const idHex2 = PDFHexString.of((0, import_crypto_rc4.bytesToHex)(fileId));
        trailer.ID = [idHex1, idHex2];
      }
      const encryptedBytes = await pdfDoc.save({ useObjectStreams: false });
      return encryptedBytes;
    } catch (error) {
      if (error.message && error.message.startsWith("Unsupported")) throw error;
      throw new Error(`Failed to encrypt PDF (AES-256): ${error.message}`);
    }
  }
  async function encryptPDF_RC4(pdfBytes, userPassword, ownerPassword, options) {
    try {
      const pdfDoc = await PDFDocument.load(pdfBytes, {
        ignoreEncryption: true,
        updateMetadata: false
      });
      const context = pdfDoc.context;
      const permissions = buildPermissions(options);
      let fileId = getOrCreateFileId(context);
      const ownerKey = computeOwnerKeyRC4(ownerPassword, userPassword);
      const encryptionKey = computeEncryptionKeyRC4(userPassword, ownerKey, permissions, fileId);
      const userKey = computeUserKeyRC4(encryptionKey, fileId);
      const indirectObjects = context.enumerateIndirectObjects();
      for (const [ref, obj] of indirectObjects) {
        const objectNum = ref.objectNumber;
        const generationNum = ref.generationNumber || 0;
        if (obj instanceof PDFDict) {
          const filter = obj.get(PDFName.of("Filter"));
          if (filter && filter.asString() === "/Standard") continue;
        }
        if (obj instanceof PDFRawStream && obj.dict) {
          const type = obj.dict.get(PDFName.of("Type"));
          if (type) {
            const typeName = type.toString();
            if (typeName === "/XRef" || typeName === "/Sig") continue;
          }
        }
        if (obj instanceof PDFRawStream) {
          const streamData = obj.contents;
          const encrypted = encryptObjectRC4(streamData, objectNum, generationNum, encryptionKey);
          obj.contents = encrypted;
          if (obj.dict) {
            encryptStringsRC4(obj.dict, objectNum, generationNum, encryptionKey);
          }
        }
        if (!(obj instanceof PDFRawStream)) {
          encryptStringsRC4(obj, objectNum, generationNum, encryptionKey);
        }
      }
      const encryptDict = context.obj({
        Filter: PDFName.of("Standard"),
        V: PDFNumber.of(2),
        R: PDFNumber.of(3),
        Length: PDFNumber.of(128),
        P: PDFNumber.of(permissions),
        O: PDFHexString.of((0, import_crypto_rc4.bytesToHex)(ownerKey)),
        U: PDFHexString.of((0, import_crypto_rc4.bytesToHex)(userKey))
      });
      const encryptRef = context.register(encryptDict);
      const trailer = context.trailerInfo;
      trailer.Encrypt = encryptRef;
      if (!trailer.ID) {
        const idHex1 = PDFHexString.of((0, import_crypto_rc4.bytesToHex)(fileId));
        const idHex2 = PDFHexString.of((0, import_crypto_rc4.bytesToHex)(fileId));
        trailer.ID = [idHex1, idHex2];
      }
      const encryptedBytes = await pdfDoc.save({ useObjectStreams: false });
      return encryptedBytes;
    } catch (error) {
      throw new Error(`Failed to encrypt PDF (RC4): ${error.message}`);
    }
  }
  function getOrCreateFileId(context) {
    const trailer = context.trailerInfo;
    const idArray = trailer.ID;
    if (idArray && Array.isArray(idArray) && idArray.length > 0) {
      const idString = idArray[0].toString();
      const hexStr = idString.replace(/^<|>$/g, "");
      return (0, import_crypto_rc4.hexToBytes)(hexStr);
    }
    const fileId = randomBytes(16);
    const idHex1 = PDFHexString.of((0, import_crypto_rc4.bytesToHex)(fileId));
    const idHex2 = PDFHexString.of((0, import_crypto_rc4.bytesToHex)(fileId));
    trailer.ID = [idHex1, idHex2];
    return fileId;
  }
  return __toCommonJS(pdf_encrypt_exports);
})();
/*! Bundled license information:

@pdfsmaller/pdf-encrypt/dist/crypto-rc4.js:
  (**
   * pdf-encrypt-lite - Ultra-lightweight PDF encryption library
   * Powers PDFSmaller.com's PDF encryption tool
   * 
   * @author PDFSmaller.com (https://pdfsmaller.com)
   * @license MIT
   * @see https://pdfsmaller.com/protect-pdf - Try it online!
   * 
   * This minimal cryptographic implementation was built to solve the "impossible" 
   * problem of real PDF encryption within Cloudflare Workers' 1MB limit.
   * Total size: ~7KB for complete PDF encryption!
   *)

@pdfsmaller/pdf-encrypt/dist/crypto-aes.js:
  (**
   * AES-256 cryptographic utilities for PDF encryption (R=6)
   * Uses Web Crypto API — works in browsers, Cloudflare Workers, Deno, Node 18+
   *
   * @author PDFSmaller.com (https://pdfsmaller.com)
   * @license MIT
   *
   * Implements Algorithm 2.B from ISO 32000-2:2020
   * Verified against mozilla/pdf.js (the reference implementation)
   *)

@pdfsmaller/pdf-encrypt/dist/pdf-encrypt.mjs:
  (**
   * @pdfsmaller/pdf-encrypt — PDF encryption with AES-256 and RC4 support
   * Powers PDFSmaller.com's Protect PDF tool
   *
   * @author PDFSmaller.com (https://pdfsmaller.com)
   * @license MIT
   * @see https://pdfsmaller.com/protect-pdf - Try it online!
   *
   * Implements:
   *   - AES-256 (V=5, R=6) per ISO 32000-2:2020 — Algorithms 2.B, 8, 9, 10
   *   - RC4 128-bit (V=2, R=3) per ISO 32000-1:2008 — Algorithms 2, 3, 4
   *
   * Verified against mozilla/pdf.js and Adobe Acrobat
   *)
*/
