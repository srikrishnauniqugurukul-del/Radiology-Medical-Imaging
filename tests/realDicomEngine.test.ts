// tests/realDicomEngine.test.ts
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import * as jpegJs from 'jpeg-js';
import {
  buildSeriesVolumesFromParsedDicoms,
  parseDicomFiles,
  parseSingleDicomBytes,
} from '../src/lib/dicomEngine';
import {
  anonymizeDicomPart10Bytes,
  computeSliceNormalCoordinate,
  describeTransferSyntax,
  isSupportedTransferSyntax,
} from '../src/lib/dicomCodecs';
import {
  readEncryptedDicomInstance,
  validateDicomBufferOnServer,
  writeEncryptedDicomInstance,
} from '../src/lib/dicomServerStore';

// Helper: construct a compliant Explicit VR Little Endian DICOM Part 10 binary in memory
interface DicomFixtureSpec {
  transferSyntaxUid?: string;
  patientName?: string;
  patientId?: string;
  patientBirthDate?: string;
  studyDate?: string;
  studyDescription?: string;
  studyUid?: string;
  seriesUid?: string;
  sopUid?: string;
  modality?: string;
  seriesNumber?: number;
  seriesDescription?: string;
  instanceNumber?: number;
  sliceLocation?: number;
  imagePosition?: string;
  imageOrientation?: string;
  sliceThickness?: number;
  pixelSpacing?: string;
  imagerPixelSpacing?: string;
  photometric?: string;
  rows?: number;
  columns?: number;
  bitsAllocated?: number;
  bitsStored?: number;
  pixelRep?: number;
  samplesPerPixel?: number;
  rescaleSlope?: number;
  rescaleIntercept?: number;
  ww?: number;
  wl?: number;
  pixelBytes?: Uint8Array;
  encapsulatedFragments?: Uint8Array[];
  omitPixelData?: boolean;
}

function encodeAsciiTag(group: number, elem: number, vr: string, text: string): Uint8Array {
  const padded = text.length % 2 === 1 ? `${text} ` : text;
  const bytes = new TextEncoder().encode(padded);
  const out = new Uint8Array(8 + bytes.length);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, group, true);
  dv.setUint16(2, elem, true);
  out[4] = vr.charCodeAt(0);
  out[5] = vr.charCodeAt(1);
  dv.setUint16(6, bytes.length, true);
  out.set(bytes, 8);
  return out;
}

function encodeUidTag(group: number, elem: number, uid: string): Uint8Array {
  const raw = new TextEncoder().encode(uid);
  const needPad = raw.length % 2 === 1;
  const len = raw.length + (needPad ? 1 : 0);
  const out = new Uint8Array(8 + len);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, group, true);
  dv.setUint16(2, elem, true);
  out[4] = 'U'.charCodeAt(0);
  out[5] = 'I'.charCodeAt(0);
  dv.setUint16(6, len, true);
  out.set(raw, 8);
  if (needPad) out[8 + raw.length] = 0x00;
  return out;
}

function encodeUsTag(group: number, elem: number, val: number): Uint8Array {
  const out = new Uint8Array(10);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, group, true);
  dv.setUint16(2, elem, true);
  out[4] = 'U'.charCodeAt(0);
  out[5] = 'S'.charCodeAt(0);
  dv.setUint16(6, 2, true);
  dv.setUint16(8, val, true);
  return out;
}

function encodeLongExplicitTag(group: number, elem: number, vr: string, payload: Uint8Array): Uint8Array {
  const pad = payload.length % 2 === 1 ? 1 : 0;
  const out = new Uint8Array(12 + payload.length + pad);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, group, true);
  dv.setUint16(2, elem, true);
  out[4] = vr.charCodeAt(0);
  out[5] = vr.charCodeAt(1);
  dv.setUint16(6, 0, true);
  dv.setUint32(8, payload.length + pad, true);
  out.set(payload, 12);
  return out;
}

function encodeEncapsulatedPixelData(fragments: Uint8Array[]): Uint8Array {
  // Header: (7FE0,0010) VR=OB reserved=0 length=0xFFFFFFFF
  const parts: Uint8Array[] = [];
  const head = new Uint8Array(12);
  const hdv = new DataView(head.buffer);
  hdv.setUint16(0, 0x7fe0, true);
  hdv.setUint16(2, 0x0010, true);
  head[4] = 'O'.charCodeAt(0);
  head[5] = 'B'.charCodeAt(0);
  hdv.setUint16(6, 0, true);
  hdv.setUint32(8, 0xffffffff, true);
  parts.push(head);

  // Empty Basic Offset Table Item (FFFE,E000) length=0
  const bot = new Uint8Array(8);
  const bdv = new DataView(bot.buffer);
  bdv.setUint16(0, 0xfffe, true);
  bdv.setUint16(2, 0xe000, true);
  bdv.setUint32(4, 0, true);
  parts.push(bot);

  for (const frag of fragments) {
    const pad = frag.length % 2 === 1 ? 1 : 0;
    const item = new Uint8Array(8 + frag.length + pad);
    const idv = new DataView(item.buffer);
    idv.setUint16(0, 0xfffe, true);
    idv.setUint16(2, 0xe000, true);
    idv.setUint32(4, frag.length + pad, true);
    item.set(frag, 8);
    parts.push(item);
  }

  // Sequence Delimitation Item (FFFE,E0DD) length=0
  const delim = new Uint8Array(8);
  const ddv = new DataView(delim.buffer);
  ddv.setUint16(0, 0xfffe, true);
  ddv.setUint16(2, 0xe0dd, true);
  ddv.setUint32(4, 0, true);
  parts.push(delim);

  const total = parts.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function buildDicomPart10Fixture(spec: DicomFixtureSpec): Uint8Array {
  const ts = spec.transferSyntaxUid || '1.2.840.10008.1.2.1';
  const rows = spec.rows ?? 8;
  const cols = spec.columns ?? 8;

  // Group 0002 Meta Information
  const metaChunks = [
    encodeUidTag(0x0002, 0x0002, '1.2.840.10008.5.1.4.1.1.2'),
    encodeUidTag(0x0002, 0x0003, spec.sopUid || '1.2.826.0.1.3680043.8.498.1001'),
    encodeUidTag(0x0002, 0x0010, ts),
  ];
  const metaLen = metaChunks.reduce((acc, c) => acc + c.length, 0);
  const groupLenTag = new Uint8Array(12);
  const gdv = new DataView(groupLenTag.buffer);
  gdv.setUint16(0, 0x0002, true);
  gdv.setUint16(2, 0x0000, true);
  groupLenTag[4] = 'U'.charCodeAt(0);
  groupLenTag[5] = 'L'.charCodeAt(0);
  gdv.setUint16(6, 4, true);
  gdv.setUint32(8, metaLen, true);

  const datasetChunks: Uint8Array[] = [
    encodeAsciiTag(0x0008, 0x0018, 'UI', spec.sopUid || '1.2.826.0.1.3680043.8.498.1001'),
    encodeAsciiTag(0x0008, 0x0020, 'DA', spec.studyDate || '20261217'),
    encodeAsciiTag(0x0008, 0x0060, 'CS', spec.modality || 'CT'),
    encodeAsciiTag(0x0008, 0x1030, 'LO', spec.studyDescription || 'CT Brain Verification'),
    encodeAsciiTag(0x0008, 0x103e, 'LO', spec.seriesDescription || 'Axial 5mm'),
    encodeAsciiTag(0x0010, 0x0010, 'PN', spec.patientName || 'DOE^JOHN            '),
    encodeAsciiTag(0x0010, 0x0020, 'LO', spec.patientId || 'PT-998877  '),
    encodeAsciiTag(0x0010, 0x0030, 'DA', spec.patientBirthDate || '19800514'),
    encodeAsciiTag(0x0018, 0x0050, 'DS', String(spec.sliceThickness ?? 5.0)),
    ...(spec.imagerPixelSpacing ? [encodeAsciiTag(0x0018, 0x1164, 'DS', spec.imagerPixelSpacing)] : []),
    encodeUidTag(0x0020, 0x000d, spec.studyUid || '1.2.826.0.1.3680043.8.498.900'),
    encodeUidTag(0x0020, 0x000e, spec.seriesUid || '1.2.826.0.1.3680043.8.498.901'),
    encodeAsciiTag(0x0020, 0x0011, 'IS', String(spec.seriesNumber ?? 1)),
    encodeAsciiTag(0x0020, 0x0013, 'IS', String(spec.instanceNumber ?? 1)),
    encodeAsciiTag(0x0020, 0x0032, 'DS', spec.imagePosition || '0\\0\\0'),
    encodeAsciiTag(0x0020, 0x0037, 'DS', spec.imageOrientation || '1\\0\\0\\0\\1\\0'),
    ...(spec.sliceLocation !== undefined ? [encodeAsciiTag(0x0020, 0x1041, 'DS', String(spec.sliceLocation))] : []),
    encodeUsTag(0x0028, 0x0002, spec.samplesPerPixel ?? 1),
    encodeAsciiTag(0x0028, 0x0004, 'CS', spec.photometric || 'MONOCHROME2'),
    encodeUsTag(0x0028, 0x0010, rows),
    encodeUsTag(0x0028, 0x0011, cols),
    ...(spec.pixelSpacing ? [encodeAsciiTag(0x0028, 0x0030, 'DS', spec.pixelSpacing)] : []),
    encodeUsTag(0x0028, 0x0100, spec.bitsAllocated ?? 16),
    encodeUsTag(0x0028, 0x0101, spec.bitsStored ?? spec.bitsAllocated ?? 16),
    encodeUsTag(0x0028, 0x0102, (spec.bitsStored ?? spec.bitsAllocated ?? 16) - 1),
    encodeUsTag(0x0028, 0x0103, spec.pixelRep ?? 0),
    ...(spec.ww !== undefined ? [encodeAsciiTag(0x0028, 0x1051, 'DS', String(spec.ww))] : []),
    ...(spec.wl !== undefined ? [encodeAsciiTag(0x0028, 0x1050, 'DS', String(spec.wl))] : []),
    ...(spec.rescaleIntercept !== undefined ? [encodeAsciiTag(0x0028, 0x1052, 'DS', String(spec.rescaleIntercept))] : []),
    ...(spec.rescaleSlope !== undefined ? [encodeAsciiTag(0x0028, 0x1053, 'DS', String(spec.rescaleSlope))] : []),
  ];

  if (!spec.omitPixelData) {
    if (spec.encapsulatedFragments) {
      datasetChunks.push(encodeEncapsulatedPixelData(spec.encapsulatedFragments));
    } else {
      const px = spec.pixelBytes || new Uint8Array(rows * cols * 2);
      datasetChunks.push(encodeLongExplicitTag(0x7fe0, 0x0010, 'OW', px));
    }
  }

  const preamble = new Uint8Array(132);
  preamble.set(new TextEncoder().encode('DICM'), 128);

  const allParts = [preamble, groupLenTag, ...metaChunks, ...datasetChunks];
  const totalLen = allParts.reduce((a, b) => a + b.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of allParts) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

// Helper: RLE-encode an array of uncompressed 16-bit LE pixel samples (MSB segment + LSB segment) per Part 5 Annex G
function encodeDicomRle16Bit(u16Pixels: Uint16Array): Uint8Array {
  const n = u16Pixels.length;
  const msb = new Uint8Array(n);
  const lsb = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    msb[i] = (u16Pixels[i] >> 8) & 0xff;
    lsb[i] = u16Pixels[i] & 0xff;
  }

  const rleLiteralEncode = (plane: Uint8Array): Uint8Array => {
    // Simple literal packet run (chunks up to 128 bytes)
    const chunks: number[] = [];
    for (let i = 0; i < plane.length; i += 128) {
      const count = Math.min(128, plane.length - i);
      chunks.push(count - 1);
      for (let j = 0; j < count; j++) chunks.push(plane[i + j]);
    }
    return new Uint8Array(chunks);
  };

  const encMsb = rleLiteralEncode(msb);
  const encLsb = rleLiteralEncode(lsb);
  const header = new Uint8Array(64);
  const hdv = new DataView(header.buffer);
  hdv.setUint32(0, 2, true); // 2 byte-plane segments
  hdv.setUint32(4, 64, true);
  hdv.setUint32(8, 64 + encMsb.length, true);

  const out = new Uint8Array(64 + encMsb.length + encLsb.length);
  out.set(header, 0);
  out.set(encMsb, 64);
  out.set(encLsb, 64 + encMsb.length);
  return out;
}

async function runTests() {
  // 1. Real CT Uncompressed Part 10: RescaleSlope/Intercept HU Calibration & Metadata
  const ctPixels = new Uint16Array(8 * 8);
  ctPixels.fill(0); // air = 0 * 1 - 1024 = -1024 HU
  ctPixels[3 * 8 + 3] = 1824; // bone = 1824 * 1 - 1024 = +800 HU
  const ctBytes = buildDicomPart10Fixture({
    modality: 'CT',
    pixelSpacing: '0.5\\0.5',
    sliceThickness: 2.5,
    rescaleSlope: 1,
    rescaleIntercept: -1024,
    ww: 400,
    wl: 40,
    pixelBytes: new Uint8Array(ctPixels.buffer),
  });
  const parsedCt = parseSingleDicomBytes(ctBytes, 'ct_slice1.dcm');
  assert.equal(parsedCt.valid, true, 'Valid CT Part 10 must parse');
  assert.equal(parsedCt.modality, 'CT');
  assert.equal(parsedCt.studyDate, '20261217');
  assert.equal(parsedCt.pixelData?.[0], -1024, 'CT air pixel must calibrate to -1024 HU');
  assert.equal(parsedCt.pixelData?.[3 * 8 + 3], 800, 'CT bone pixel must calibrate to +800 HU');
  assert.equal(parsedCt.pixelSpacingX, 0.5);
  assert.equal(parsedCt.transferSyntaxUid, '1.2.840.10008.1.2.1');

  // 2. Multi-Series MRI Grouping + Spatial Z-Position Ordering (scrambled InstanceNumber)
  const mrAxialZ10 = buildDicomPart10Fixture({
    modality: 'MR',
    studyUid: '1.2.826.9000',
    seriesUid: '1.2.826.9000.1',
    sopUid: '1.2.826.9000.1.1',
    seriesNumber: 1,
    seriesDescription: 'T2 Axial Brain',
    instanceNumber: 1, // deliberately scrambled InstanceNumber
    imagePosition: '0\\0\\10',
    imageOrientation: '1\\0\\0\\0\\1\\0',
    pixelSpacing: '0.8\\0.8',
    pixelBytes: new Uint8Array(new Uint16Array(64).fill(300).buffer),
  });
  const mrAxialZ0 = buildDicomPart10Fixture({
    modality: 'MR',
    studyUid: '1.2.826.9000',
    seriesUid: '1.2.826.9000.1',
    sopUid: '1.2.826.9000.1.2',
    seriesNumber: 1,
    seriesDescription: 'T2 Axial Brain',
    instanceNumber: 3, // lowest Z coordinate despite highest InstanceNumber
    imagePosition: '0\\0\\0',
    imageOrientation: '1\\0\\0\\0\\1\\0',
    pixelSpacing: '0.8\\0.8',
    pixelBytes: new Uint8Array(new Uint16Array(64).fill(100).buffer),
  });
  const mrAxialZ5 = buildDicomPart10Fixture({
    modality: 'MR',
    studyUid: '1.2.826.9000',
    seriesUid: '1.2.826.9000.1',
    sopUid: '1.2.826.9000.1.3',
    seriesNumber: 1,
    seriesDescription: 'T2 Axial Brain',
    instanceNumber: 2,
    imagePosition: '0\\0\\5',
    imageOrientation: '1\\0\\0\\0\\1\\0',
    pixelSpacing: '0.8\\0.8',
    pixelBytes: new Uint8Array(new Uint16Array(64).fill(200).buffer),
  });
  const mrCoronal = buildDicomPart10Fixture({
    modality: 'MR',
    studyUid: '1.2.826.9000',
    seriesUid: '1.2.826.9000.2',
    sopUid: '1.2.826.9000.2.1',
    seriesNumber: 2,
    seriesDescription: 'T1 Coronal Brain',
    instanceNumber: 1,
    imagePosition: '0\\0\\0',
    imageOrientation: '1\\0\\0\\0\\0\\-1', // Coronal cosines
    pixelSpacing: '0.9\\0.9',
    pixelBytes: new Uint8Array(new Uint16Array(64).fill(450).buffer),
  });

  const seriesGroups = buildSeriesVolumesFromParsedDicoms([
    parseSingleDicomBytes(mrAxialZ10, 'ax10.dcm'),
    parseSingleDicomBytes(mrAxialZ0, 'ax0.dcm'),
    parseSingleDicomBytes(mrAxialZ5, 'ax5.dcm'),
    parseSingleDicomBytes(mrCoronal, 'cor1.dcm'),
  ]);
  assert.equal(seriesGroups.length, 2, 'Should group into 2 independent MRI series');
  assert.equal(seriesGroups[0].plane, 'Axial');
  assert.equal(seriesGroups[1].plane, 'Coronal');
  assert.equal(seriesGroups[0].sliceCount, 3);
  assert.equal(seriesGroups[0].volume.data[0], 100, 'First spatial slice must be Z=0 (pixel=100)');
  assert.equal(seriesGroups[0].volume.data[64], 200, 'Second spatial slice must be Z=5 (pixel=200)');
  assert.equal(seriesGroups[0].volume.data[128], 300, 'Third spatial slice must be Z=10 (pixel=300)');
  assert.equal(seriesGroups[0].volume.sliceThickness, 5, 'Should compute true inter-slice spacing of 5mm');
  assert.equal(computeSliceNormalCoordinate('1\\0\\0\\0\\1\\0', '0\\0\\12.5'), 12.5);

  // 3. X-Ray MONOCHROME1 + ImagerPixelSpacing fallback
  const xrayBytes = buildDicomPart10Fixture({
    modality: 'DX',
    photometric: 'MONOCHROME1',
    imagerPixelSpacing: '0.14\\0.14',
    pixelBytes: new Uint8Array(new Uint16Array(64).fill(1500).buffer),
  });
  const parsedXray = parseSingleDicomBytes(xrayBytes, 'chest_dx.dcm');
  assert.equal(parsedXray.valid, true);
  assert.equal(parsedXray.photometricInterpretation, 'MONOCHROME1');
  assert.equal(parsedXray.pixelSpacingX, 0.14, 'ImagerPixelSpacing must populate spacing when PixelSpacing absent');

  // 4. Compressed RLE Lossless (1.2.840.10008.1.2.5) decoding round-trip
  const rleInput = new Uint16Array(64);
  for (let i = 0; i < 64; i++) rleInput[i] = 500 + i * 7;
  const rleFrame = encodeDicomRle16Bit(rleInput);
  const rleDcm = buildDicomPart10Fixture({
    transferSyntaxUid: '1.2.840.10008.1.2.5',
    encapsulatedFragments: [rleFrame],
  });
  const parsedRle = parseSingleDicomBytes(rleDcm, 'rle_ct.dcm');
  assert.equal(parsedRle.valid, true, `RLE Lossless must decode cleanly: ${parsedRle.error}`);
  assert.equal(parsedRle.pixelData?.[0], 500);
  assert.equal(parsedRle.pixelData?.[63], 500 + 63 * 7);

  // 5. Compressed JPEG Baseline (1.2.840.10008.1.2.4.50) decoding round-trip
  const rawRgba = new Uint8Array(8 * 8 * 4);
  for (let i = 0; i < 64; i++) {
    rawRgba[i * 4] = 180;
    rawRgba[i * 4 + 1] = 180;
    rawRgba[i * 4 + 2] = 180;
    rawRgba[i * 4 + 3] = 255;
  }
  const jpegEncoded = jpegJs.encode({ data: rawRgba, width: 8, height: 8 }, 95);
  const jpegDcm = buildDicomPart10Fixture({
    transferSyntaxUid: '1.2.840.10008.1.2.4.50',
    bitsAllocated: 8,
    bitsStored: 8,
    encapsulatedFragments: [new Uint8Array(jpegEncoded.data)],
  });
  const parsedJpeg = parseSingleDicomBytes(jpegDcm, 'jpeg_baseline.dcm');
  assert.equal(parsedJpeg.valid, true, `JPEG Baseline must decode cleanly: ${parsedJpeg.error}`);
  assert.ok((parsedJpeg.pixelData?.[20] ?? 0) > 150, 'Decoded JPEG luminance pixel should match source intensity');

  // 6. In-Place Part 10 PHI Anonymizer
  const anon = anonymizeDicomPart10Bytes(ctBytes, 'ANON-777');
  const reparsedAnon = parseSingleDicomBytes(anon.bytes, 'anon_ct.dcm');
  assert.equal(reparsedAnon.valid, true, 'Anonymized Part 10 file must remain valid DICOM');
  assert.ok(reparsedAnon.patientId.startsWith('ANON-777'), 'Patient ID must be scrubbed');
  assert.ok(!reparsedAnon.patientName.includes('DOE'), 'Patient Name PHI must be scrubbed');
  assert.equal(reparsedAnon.pixelData?.[3 * 8 + 3], 800, 'Pixel data HU must remain untouched by anonymizer');

  // 7. Corrupted & Unsupported Transfer Syntax Validation (Server + Client)
  const badSmall = validateDicomBufferOnServer(Buffer.from('NOT_A_DICOM'), 'bad.dcm');
  assert.equal(badSmall.valid, false);
  assert.match(badSmall.error || '', /<132 bytes/);

  const missingPx = buildDicomPart10Fixture({ omitPixelData: true });
  const badNoPx = validateDicomBufferOnServer(Buffer.from(missingPx), 'nopx.dcm');
  assert.equal(badNoPx.valid, false);
  assert.match(badNoPx.error || '', /Missing PixelData/);

  const j2kCheck = isSupportedTransferSyntax('1.2.840.10008.1.2.4.90');
  assert.equal(j2kCheck.supported, false);
  assert.equal(describeTransferSyntax('1.2.840.10008.1.2.4.90'), 'JPEG 2000 Lossless');
  const j2kBytes = buildDicomPart10Fixture({
    transferSyntaxUid: '1.2.840.10008.1.2.4.90',
    encapsulatedFragments: [new Uint8Array([0xff, 0x4f, 0xff, 0x51])],
  });
  const badJ2k = parseSingleDicomBytes(j2kBytes, 'j2k.dcm');
  assert.equal(badJ2k.valid, false);
  assert.match(badJ2k.error || '', /Unsupported DICOM Transfer Syntax/);

  // 8. ZIP Archive Import with JSZip + File polyfill
  const zip = new JSZip();
  zip.file('CT/slice1.dcm', ctBytes);
  zip.file('CT/corrupt.dcm', new Uint8Array([1, 2, 3, 4]));
  const zipBuf = await zip.generateAsync({ type: 'uint8array' });
  const fakeZipFile = {
    name: 'study_archive.zip',
    async arrayBuffer() {
      return zipBuf.buffer.slice(zipBuf.byteOffset, zipBuf.byteOffset + zipBuf.byteLength);
    },
  } as unknown as File;
  const zipRes = await parseDicomFiles([fakeZipFile], { anonymize: true });
  assert.equal(zipRes.corrupted, 1, 'Corrupted entry inside ZIP must be reported');
  assert.equal(zipRes.seriesGroups.length, 1, 'Valid CT slice inside ZIP must import');
  assert.equal(zipRes.seriesGroups[0].instances[0].anonymized, true);

  // 9. AES-256-GCM Server Vault Encrypt/Decrypt Round-Trip + Clean Removal
  const testStudyId = 999991;
  const enc = await writeEncryptedDicomInstance(testStudyId, 1, Buffer.from(ctBytes));
  const dec = await readEncryptedDicomInstance(enc.storageKey, enc.ivHex, enc.authTagHex);
  assert.equal(Buffer.compare(dec, Buffer.from(ctBytes)), 0, 'Decrypted DICOM must match original bytes bit-for-bit');
  const testVaultDir = path.resolve(process.cwd(), '.dicom_vault', `study_${testStudyId}`);
  await fs.promises.rm(testVaultDir, { recursive: true, force: true });

  console.log('ALL REAL CLINICAL DICOM ENGINE, MULTI-SYNTAX, SPATIAL SORT, ANONYMIZER & ENCRYPTED VAULT TESTS PASSED.');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
