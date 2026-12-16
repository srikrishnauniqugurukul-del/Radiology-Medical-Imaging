// tests/viewerMath.test.ts
import assert from 'node:assert/strict';
import {
  applyColorMap,
  applyRegionGrowing3D,
  applySpatialFilter,
  applyThresholdSegmentation,
  computeAbc2VolumeMl,
  computeAutoWindow,
  computeHistogram,
  computeLabelmapStats,
  computeMidlineShiftMm,
  computeRoiStats,
  computeStenosisPercent,
  exportSegmentationJson,
  extractCurvedMpr2D,
  extractObliqueSlice2D,
  extractSlice2D,
  getOrBuildVolume,
  getPlaneGeometry,
  interpolateAxialMaskSlices,
  sampleClosedSpline,
} from '../src/lib/dicomEngine';
import { VIEWER_TOOL_REGISTRY } from '../src/lib/viewerToolRegistry';

// 1. Strict CT (HU) vs MRI (SI) Separation
const ctVol = getOrBuildVolume('ct_brain_plain');
const mrVol = getOrBuildVolume('mri_brain_t2');
assert.equal(ctVol.isCT, true, 'CT volume must set isCT=true');
assert.equal(ctVol.modality, 'CT');
assert.equal(mrVol.isCT, false, 'MRI volume must set isCT=false (never HU)');
assert.equal(mrVol.modality, 'MR');

// 2. Plane Geometry & LPS Markers
const axial = getPlaneGeometry(ctVol, 'Axial');
const sag = getPlaneGeometry(ctVol, 'Sagittal');
const cor = getPlaneGeometry(ctVol, 'Coronal');
assert.equal(axial.markers.left, 'R');
assert.equal(axial.markers.right, 'L');
assert.equal(sag.markers.top, 'S');
assert.equal(cor.markers.top, 'S');

// 3. Slice, Oblique MPR, & Curved MPR Extraction
const sliceAx = extractSlice2D(ctVol, 'Axial', 32, 'MIP', 5);
assert.equal(sliceAx.values.length, ctVol.width * ctVol.height);
const oblique = extractObliqueSlice2D(ctVol, 'Axial', 32, 15, -10);
assert.equal(oblique.values.length, ctVol.width * ctVol.height);
const cpr = extractCurvedMpr2D(ctVol, [{ x: 30, y: 64 }, { x: 64, y: 50 }, { x: 96, y: 64 }]);
assert.equal(cpr.rows, ctVol.depth);
assert.equal(cpr.cols, 128);

// 4. LUT, Color Map, Histogram, Spatial Filter, Auto Windowing
const autoWin = computeAutoWindow(sliceAx.values, ctVol.isCT);
assert.ok(autoWin.ww >= 20, 'Auto WW should be positive');
const hist = computeHistogram(sliceAx.values, 28);
assert.equal(hist.length, 28);
const [r, g, b] = applyColorMap(0.5, 'hot_iron');
assert.ok(r >= 250 && g >= 0 && b >= 0);
const filtered = applySpatialFilter(sliceAx.values, sliceAx.cols, sliceAx.rows, true, true);
assert.equal(filtered.length, sliceAx.values.length);

// 5. Calibrated ROI Stats (Rect, Circle, Polygon)
const rectStats = computeRoiStats(sliceAx.values, sliceAx.cols, sliceAx.rows, 40, 40, 60, 60, 'rect', 2, 2);
assert.equal(Math.round(rectStats.areaMm2), 1600, '20px * 2mm = 40mm side -> 1600 mm²');
const circStats = computeRoiStats(sliceAx.values, sliceAx.cols, sliceAx.rows, 64, 64, 74, 64, 'circle', 2, 2);
assert.ok(Math.abs(circStats.areaMm2 - Math.PI * 20 * 20) < 5, 'Circle radius 10px * 2mm -> pi*400 mm²');
const polyStats = computeRoiStats(
  sliceAx.values,
  sliceAx.cols,
  sliceAx.rows,
  0, 0, 0, 0,
  'polygon',
  1,
  1,
  [{ x: 40, y: 40 }, { x: 50, y: 40 }, { x: 50, y: 50 }, { x: 40, y: 50 }],
);
assert.equal(Math.round(polyStats.areaMm2), 100);

// 6. 3D Segmentation Labelmap Engine
const mask = new Uint8Array(ctVol.width * ctVol.height * ctVol.depth);
const threshCount = applyThresholdSegmentation(ctVol, mask, 20, 60, 1, { plane: 'Axial', sliceIndex: 32 });
assert.ok(threshCount > 0, 'Threshold segmentation must capture brain parenchyma HU');
mask.fill(0);
const grown = applyRegionGrowing3D(ctVol, mask, 64, 64, 32, 15, 1);
assert.ok(grown > 0, 'Region growing must find connected voxels from seed');
// Test Z-interpolation across slice 28 and 34
mask.fill(0);
mask[28 * ctVol.width * ctVol.height + 64 * ctVol.width + 64] = 1;
mask[34 * ctVol.width * ctVol.height + 64 * ctVol.width + 64] = 1;
const interpAdded = interpolateAxialMaskSlices(ctVol, mask, 1);
assert.equal(interpAdded, 5, 'Should interpolate 5 intermediate slices (29..33) at voxel (64,64)');
const segStats = computeLabelmapStats(ctVol, mask, 1);
assert.equal(segStats.voxelCount, 7);
const segExport = exportSegmentationJson(ctVol, mask);
assert.equal(segExport.schema, 'BongoIQ-DICOM-SEG-Summary-v1');

// 7. Specialty Clinical Calculators
const shift = computeMidlineShiftMm({ x: 64, y: 20 }, { x: 64, y: 100 }, { x: 68, y: 60 }, 1.5, 1.5);
assert.ok(Math.abs(shift - 6.0) < 0.001, '4px orthogonal shift * 1.5mm/px = 6.0mm');
const abcVol = computeAbc2VolumeMl(40, 30, 20);
assert.ok(Math.abs(abcVol - 12.0) < 0.001, '(4cm * 3cm * 2cm)/2 = 12.0 mL');
const sten = computeStenosisPercent(10, 3);
assert.ok(Math.abs(sten - 70.0) < 0.001, 'Stenosis (1 - 3/10)*100 = 70%');
const splinePts = sampleClosedSpline([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], 4);
assert.equal(splinePts.length, 16);

// 8. Tool Registry Integrity Verification
const unsupportedTools = VIEWER_TOOL_REGISTRY.filter((t) => t.implementationStatus === 'unsupported');
assert.ok(unsupportedTools.length >= 4, 'Registry must explicitly list unsupported tools');
for (const u of unsupportedTools) {
  assert.ok(u.disabledReason && u.disabledReason.length > 10, `Unsupported tool ${u.id} must explain why it is disabled`);
}

console.log(`ALL ${VIEWER_TOOL_REGISTRY.length} REGISTRY ENTRIES & CLINICAL MATH ASSERTIONS PASSED.`);
