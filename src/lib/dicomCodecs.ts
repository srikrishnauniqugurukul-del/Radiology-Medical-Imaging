// src/lib/dicomCodecs.ts
import dicomParser from 'dicom-parser';
import * as jpegJs from 'jpeg-js';
import * as jpegLossless from 'jpeg-lossless-decoder-js';

export const TRANSFER_SYNTAX_NAMES: Record<string, string> = {
  '1.2.840.10008.1.2': 'Implicit VR Little Endian',
  '1.2.840.10008.1.2.1': 'Explicit VR Little Endian',
  '1.2.840.10008.1.2.1.99': 'Deflated Explicit VR Little Endian',
  '1.2.840.10008.1.2.2': 'Explicit VR Big Endian',
  '1.2.840.10008.1.2.5': 'RLE Lossless',
  '1.2.840.10008.1.2.4.50': 'JPEG Baseline (8-bit)',
  '1.2.840.10008.1.2.4.51': 'JPEG Extended (12-bit)',
  '1.2.840.10008.1.2.4.57': 'JPEG Lossless (Process 14)',
  '1.2.840.10008.1.2.4.70': 'JPEG Lossless SV1 (First-Order Prediction)',
  '1.2.840.10008.1.2.4.80': 'JPEG-LS Lossless',
  '1.2.840.10008.1.2.4.81': 'JPEG-LS Near-Lossless',
  '1.2.840.10008.1.2.4.90': 'JPEG 2000 Lossless',
  '1.2.840.10008.1.2.4.91': 'JPEG 2000 Lossy',
};

export function describeTransferSyntax(uid: string): string {
  const clean = (uid || '').trim();
  return TRANSFER_SYNTAX_NAMES[clean] || (clean ? `Transfer Syntax (${clean})` : 'Implicit/Explicit Little Endian');
}

export function isSupportedTransferSyntax(uid: string): { supported: boolean; reason?: string } {
  const clean = (uid || '').trim();
  if (!clean) return { supported: true };
  if (
    clean === '1.2.840.10008.1.2' ||
    clean === '1.2.840.10008.1.2.1' ||
    clean === '1.2.840.10008.1.2.2' ||
    clean === '1.2.840.10008.1.2.5' ||
    clean === '1.2.840.10008.1.2.4.50' ||
    clean === '1.2.840.10008.1.2.4.51' ||
    clean === '1.2.840.10008.1.2.4.57' ||
    clean === '1.2.840.10008.1.2.4.70'
  ) {
    return { supported: true };
  }
  return {
    supported: false,
    reason: `Unsupported DICOM Transfer Syntax: ${describeTransferSyntax(clean)} (${clean}). Supported: Uncompressed LE/BE, RLE Lossless, JPEG Baseline/Extended, and JPEG Lossless (.57/.70).`,
  };
}

// Decode DICOM Part 5 Annex G RLE Lossless byte stream for a single frame
export function decodeDicomRleFrame(
  compressed: Uint8Array,
  rows: number,
  columns: number,
  bitsAllocated: number,
  samplesPerPixel: number,
): Uint8Array {
  const view = new DataView(compressed.buffer, compressed.byteOffset, compressed.byteLength);
  const numSegments = view.getUint32(0, true);
  if (numSegments < 1 || numSegments > 15) {
    throw new Error(`Invalid RLE header segment count (${numSegments})`);
  }

  const offsets: number[] = [];
  for (let s = 0; s < numSegments; s++) {
    offsets.push(view.getUint32((s + 1) * 4, true));
  }

  const pixelCount = rows * columns;
  const bytesPerSample = Math.max(1, Math.ceil(bitsAllocated / 8));
  const out = new Uint8Array(pixelCount * bytesPerSample * samplesPerPixel);

  for (let segIdx = 0; segIdx < numSegments; segIdx++) {
    const start = offsets[segIdx];
    const end = segIdx + 1 < numSegments ? offsets[segIdx + 1] : compressed.length;
    const decodedSeg = new Uint8Array(pixelCount);
    let inPos = start;
    let outPos = 0;

    while (inPos < end && outPos < pixelCount) {
      const nByte = compressed[inPos++];
      const n = nByte > 127 ? nByte - 256 : nByte;
      if (n >= 0 && n <= 127) {
        const count = n + 1;
        for (let k = 0; k < count && inPos < end && outPos < pixelCount; k++) {
          decodedSeg[outPos++] = compressed[inPos++];
        }
      } else if (n >= -127 && n <= -1) {
        const count = -n + 1;
        const val = inPos < end ? compressed[inPos++] : 0;
        for (let k = 0; k < count && outPos < pixelCount; k++) {
          decodedSeg[outPos++] = val;
        }
      }
      // n === -128 -> no-op per DICOM Annex G
    }

    // Interleave decoded byte plane into output buffer (Little Endian for 16-bit: MSB seg 0, LSB seg 1)
    if (bytesPerSample === 2 && samplesPerPixel === 1) {
      const byteOffsetInSample = segIdx === 0 ? 1 : 0; // seg 0 = high byte, seg 1 = low byte
      for (let i = 0; i < pixelCount; i++) {
        out[i * 2 + byteOffsetInSample] = decodedSeg[i];
      }
    } else {
      const sampleIndex = Math.floor(segIdx / bytesPerSample);
      const byteOffsetInSample = bytesPerSample === 1 ? 0 : segIdx % bytesPerSample === 0 ? 1 : 0;
      for (let i = 0; i < pixelCount; i++) {
        const dst = (i * samplesPerPixel + sampleIndex) * bytesPerSample + byteOffsetInSample;
        if (dst < out.length) out[dst] = decodedSeg[i];
      }
    }
  }

  return out;
}

function readEncapsulatedFrameBytes(dataSet: dicomParser.DataSet, pixelElement: dicomParser.Element, frameIndex = 0): Uint8Array {
  if (!pixelElement.encapsulatedPixelData) {
    throw new Error('Expected encapsulated pixel data element');
  }
  const fragments = pixelElement.fragments || [];
  if (fragments.length === 0) {
    throw new Error('Encapsulated DICOM contains zero pixel fragments');
  }
  // If basic offset table is populated or single frame, read via dicomParser helper
  if (pixelElement.basicOffsetTable && pixelElement.basicOffsetTable.length > frameIndex) {
    return dicomParser.readEncapsulatedImageFrame(dataSet, pixelElement, frameIndex);
  }
  // Single frame or 1-fragment-per-frame fallback
  if (fragments.length > frameIndex && frameIndex > 0) {
    return dicomParser.readEncapsulatedPixelDataFromFragments(dataSet, pixelElement, frameIndex, 1);
  }
  return dicomParser.readEncapsulatedPixelDataFromFragments(dataSet, pixelElement, 0, fragments.length);
}

export interface DecodedFrameResult {
  values: Int16Array;
  rgbBytes?: Uint8Array; // Optional RGBA/RGB for color US / Secondary Capture
  minVal: number;
  maxVal: number;
}

export function decodeDicomPixelFrame(
  dataSet: dicomParser.DataSet,
  rawBytes: Uint8Array,
  transferSyntaxUid: string,
  frameIndex = 0,
): DecodedFrameResult {
  const pixelElement = dataSet.elements['x7fe00010'];
  if (!pixelElement) {
    throw new Error('Missing DICOM PixelData element (7FE0,0010)');
  }

  const rows = dataSet.uint16('x00280010') || 0;
  const columns = dataSet.uint16('x00280011') || 0;
  if (rows <= 0 || columns <= 0) {
    throw new Error('Invalid image matrix dimensions (Rows/Columns missing)');
  }

  const samplesPerPixel = dataSet.uint16('x00280002') || 1;
  const bitsAllocated = dataSet.uint16('x00280100') || 16;
  const bitsStored = dataSet.uint16('x00280101') || bitsAllocated;
  const pixelRep = dataSet.uint16('x00280103') || 0; // 0 = unsigned, 1 = signed two's complement
  const photometric = (dataSet.string('x00280004') || 'MONOCHROME2').trim().toUpperCase();
  const slope = parseFloat(dataSet.string('x00281053') || '1');
  const intercept = parseFloat(dataSet.string('x00281052') || '0');
  const safeSlope = Number.isFinite(slope) && slope !== 0 ? slope : 1;
  const safeIntercept = Number.isFinite(intercept) ? intercept : 0;

  const pixelCount = rows * columns;
  const out = new Int16Array(pixelCount);
  const tsClean = (transferSyntaxUid || '').trim();

  const syntaxCheck = isSupportedTransferSyntax(tsClean);
  if (!syntaxCheck.supported) {
    throw new Error(syntaxCheck.reason || `Unsupported transfer syntax ${tsClean}`);
  }

  let decodedRaw: Uint8Array | null = null;
  let littleEndian = tsClean !== '1.2.840.10008.1.2.2';

  if (pixelElement.encapsulatedPixelData || tsClean === '1.2.840.10008.1.2.5' || tsClean.startsWith('1.2.840.10008.1.2.4.')) {
    const frameBytes = readEncapsulatedFrameBytes(dataSet, pixelElement, frameIndex);

    if (tsClean === '1.2.840.10008.1.2.5') {
      // RLE Lossless
      decodedRaw = decodeDicomRleFrame(frameBytes, rows, columns, bitsAllocated, samplesPerPixel);
      littleEndian = true;
    } else if (tsClean === '1.2.840.10008.1.2.4.57' || tsClean === '1.2.840.10008.1.2.4.70') {
      // JPEG Lossless
      type DecoderConstructor = new () => { decode: (b: Uint8Array) => ArrayBuffer | Uint8Array };
      const mod = jpegLossless as unknown as {
        Decoder?: DecoderConstructor;
        default?: { Decoder?: DecoderConstructor };
        jpeg?: { lossless?: { Decoder?: DecoderConstructor } };
      };
      const DecoderCtor = mod.Decoder || mod.default?.Decoder || mod.jpeg?.lossless?.Decoder;
      if (!DecoderCtor) {
        throw new Error('JPEG Lossless decoder unavailable in runtime');
      }
      const decoder = new DecoderCtor();
      const buf = decoder.decode(frameBytes);
      const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
      decodedRaw = u8;
      // Note: jpeg-lossless-decoder-js outputs host-endian uint16/uint8 buffer matching ArrayBuffer
      if (bitsAllocated > 8 && u8.byteLength >= pixelCount * 2) {
        const u16 = new Uint16Array(u8.buffer, u8.byteOffset, pixelCount);
        let minVal = Infinity;
        let maxVal = -Infinity;
        const mask = bitsStored < 16 ? (1 << bitsStored) - 1 : 0xffff;
        for (let i = 0; i < pixelCount; i++) {
          let rawVal = u16[i] & mask;
          if (pixelRep === 1 && bitsStored < 16 && (rawVal & (1 << (bitsStored - 1))) !== 0) {
            rawVal = rawVal - (1 << bitsStored);
          } else if (pixelRep === 1 && bitsStored === 16 && rawVal >= 32768) {
            rawVal -= 65536;
          }
          const scaled = Math.round(rawVal * safeSlope + safeIntercept);
          out[i] = scaled;
          if (scaled < minVal) minVal = scaled;
          if (scaled > maxVal) maxVal = scaled;
        }
        return { values: out, minVal, maxVal };
      }
    } else if (tsClean === '1.2.840.10008.1.2.4.50' || tsClean === '1.2.840.10008.1.2.4.51') {
      // JPEG Baseline / Extended via pure-JS jpeg-js
      const decoded = jpegJs.decode(frameBytes, { useTArray: true, formatAsRGBA: true });
      const rgba = decoded.data;
      const limit = Math.min(pixelCount, Math.floor(rgba.length / 4));
      let minVal = Infinity;
      let maxVal = -Infinity;
      const isColor = samplesPerPixel >= 3 || photometric === 'RGB' || photometric.startsWith('YBR');
      for (let i = 0; i < limit; i++) {
        const r = rgba[i * 4];
        const g = rgba[i * 4 + 1];
        const b = rgba[i * 4 + 2];
        const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        const scaled = Math.round(lum * safeSlope + safeIntercept);
        out[i] = scaled;
        if (scaled < minVal) minVal = scaled;
        if (scaled > maxVal) maxVal = scaled;
      }
      return {
        values: out,
        rgbBytes: isColor ? rgba : undefined,
        minVal: Number.isFinite(minVal) ? minVal : 0,
        maxVal: Number.isFinite(maxVal) ? maxVal : 255,
      };
    } else {
      throw new Error(`Compressed DICOM syntax ${describeTransferSyntax(tsClean)} could not be decoded`);
    }
  } else {
    // Uncompressed PixelData
    const bytesPerSample = Math.max(1, Math.ceil(bitsAllocated / 8));
    const frameByteLen = pixelCount * samplesPerPixel * bytesPerSample;
    const frameOffset = pixelElement.dataOffset + frameIndex * frameByteLen;
    if (frameOffset >= rawBytes.byteLength) {
      throw new Error(`Frame #${frameIndex + 1} out of pixel buffer bounds`);
    }
    const avail = Math.min(frameByteLen, rawBytes.byteLength - frameOffset);
    decodedRaw = rawBytes.subarray(frameOffset, frameOffset + avail);
  }

  // Convert uncompressed or RLE byte buffer to calibrated Int16Array
  const u8 = decodedRaw ?? new Uint8Array(0);
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let minVal = Infinity;
  let maxVal = -Infinity;

  if (samplesPerPixel >= 3) {
    const planarConfig = dataSet.uint16('x00280006') || 0;
    const rgba = new Uint8Array(pixelCount * 4);
    for (let i = 0; i < pixelCount; i++) {
      let r = 0, g = 0, b = 0;
      if (planarConfig === 0) {
        if (i * 3 + 2 < u8.length) {
          r = u8[i * 3];
          g = u8[i * 3 + 1];
          b = u8[i * 3 + 2];
        }
      } else {
        if (i + 2 * pixelCount < u8.length) {
          r = u8[i];
          g = u8[pixelCount + i];
          b = u8[2 * pixelCount + i];
        }
      }
      rgba[i * 4] = r;
      rgba[i * 4 + 1] = g;
      rgba[i * 4 + 2] = b;
      rgba[i * 4 + 3] = 255;
      const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      out[i] = lum;
      if (lum < minVal) minVal = lum;
      if (lum > maxVal) maxVal = lum;
    }
    return {
      values: out,
      rgbBytes: rgba,
      minVal: Number.isFinite(minVal) ? minVal : 0,
      maxVal: Number.isFinite(maxVal) ? maxVal : 255,
    };
  }

  if (bitsAllocated === 16) {
    const mask = bitsStored < 16 ? (1 << bitsStored) - 1 : 0xffff;
    const signBit = 1 << (bitsStored - 1);
    for (let i = 0; i < pixelCount && i * 2 + 1 < view.byteLength; i++) {
      let rawVal = view.getUint16(i * 2, littleEndian) & mask;
      if (pixelRep === 1) {
        if (bitsStored === 16 && rawVal >= 32768) {
          rawVal -= 65536;
        } else if (bitsStored < 16 && (rawVal & signBit) !== 0) {
          rawVal -= 1 << bitsStored;
        }
      }
      const scaled = Math.round(rawVal * safeSlope + safeIntercept);
      out[i] = scaled;
      if (scaled < minVal) minVal = scaled;
      if (scaled > maxVal) maxVal = scaled;
    }
  } else {
    for (let i = 0; i < pixelCount && i < view.byteLength; i++) {
      const rawVal = pixelRep === 1 ? view.getInt8(i) : view.getUint8(i);
      const scaled = Math.round(rawVal * safeSlope + safeIntercept);
      out[i] = scaled;
      if (scaled < minVal) minVal = scaled;
      if (scaled > maxVal) maxVal = scaled;
    }
  }

  return {
    values: out,
    minVal: Number.isFinite(minVal) ? minVal : 0,
    maxVal: Number.isFinite(maxVal) ? maxVal : 1000,
  };
}

// Compute spatial slice coordinate along imaging slice normal using ImageOrientationPatient & ImagePositionPatient
export function computeSliceNormalCoordinate(
  orientationStr: string,
  positionStr: string,
): number | null {
  const orient = orientationStr.split('\\').map((v) => parseFloat(v));
  const pos = positionStr.split('\\').map((v) => parseFloat(v));
  if (orient.length < 6 || pos.length < 3) return null;
  if (!orient.slice(0, 6).every(Number.isFinite) || !pos.slice(0, 3).every(Number.isFinite)) return null;

  const rx = orient[0], ry = orient[1], rz = orient[2];
  const cx = orient[3], cy = orient[4], cz = orient[5];
  // Slice normal = rowCosine x colCosine
  const nx = ry * cz - rz * cy;
  const ny = rz * cx - rx * cz;
  const nz = rx * cy - ry * cx;
  return pos[0] * nx + pos[1] * ny + pos[2] * nz;
}

// In-place Part 10 PHI Tag Anonymizer (preserves exact byte offsets, VR headers & pixel data)
export function anonymizeDicomPart10Bytes(
  sourceBytes: Uint8Array,
  pseudoId = `ANON-${Math.floor(100000 + Math.random() * 899999)}`,
): { bytes: Uint8Array; pseudoId: string; scrubbedTags: string[] } {
  const copy = new Uint8Array(sourceBytes);
  const dataSet = dicomParser.parseDicom(copy);
  const scrubbedTags: string[] = [];

  const overwriteAsciiTag = (tag: string, replacement: string) => {
    const el = dataSet.elements[tag];
    if (!el || el.length <= 0 || el.dataOffset + el.length > copy.length) return false;
    const textBytes = new TextEncoder().encode(replacement);
    for (let i = 0; i < el.length; i++) {
      copy[el.dataOffset + i] = i < textBytes.length ? textBytes[i] : 0x20; // space pad per DICOM PS3.5
    }
    return true;
  };

  if (overwriteAsciiTag('x00100010', `ANON^${pseudoId}`)) scrubbedTags.push('PatientName (0010,0010)');
  if (overwriteAsciiTag('x00100020', pseudoId)) scrubbedTags.push('PatientID (0010,0020)');
  if (overwriteAsciiTag('x00100030', '19000101')) scrubbedTags.push('PatientBirthDate (0010,0030)');
  if (overwriteAsciiTag('x00101010', '000Y')) scrubbedTags.push('PatientAge (0010,1010)');
  if (overwriteAsciiTag('x00102154', '0000000000')) scrubbedTags.push('PatientPhone (0010,2154)');
  if (overwriteAsciiTag('x00080080', 'DEIDENTIFIED_CENTER')) scrubbedTags.push('InstitutionName (0008,0080)');
  if (overwriteAsciiTag('x00080090', 'ANON^PHYSICIAN')) scrubbedTags.push('ReferringPhysician (0008,0090)');
  if (overwriteAsciiTag('x00081070', 'ANON^OPERATOR')) scrubbedTags.push('OperatorsName (0008,1070)');

  return { bytes: copy, pseudoId, scrubbedTags };
}
