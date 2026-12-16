// src/components/viewer/types.ts
import type { ImageDisplaySettings, PlaneType, ProjectionMode } from '../../lib/dicomEngine';

export type LayoutMode = '1x1' | '1x2' | '2x1' | '2x2' | '2x3' | '3x3' | 'mpr3' | 'mpr3d';
export type CineMode = 'loop' | 'sweep' | 'reverse';

export interface KeyImageRecord {
  id: string;
  plane: PlaneType;
  sliceIndex: number;
  caption: string;
  createdAt: string;
  ww: number;
  wl: number;
}

export interface AnnotationStyle {
  color?: string;
  hidden?: boolean;
  locked?: boolean;
  note?: string;
  selectedForReport?: boolean;
}

export interface ViewportTileConfig {
  id: string;
  plane: PlaneType;
  seriesIndex: number;
  isPrior?: boolean;
  is3D?: boolean;
  isCPR?: boolean;
}

export interface PresentationStatePayload {
  ww: number;
  wl: number;
  invert: boolean;
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  projection: ProjectionMode;
  slabThickness: number;
  imageSettings: ImageDisplaySettings;
  layout: LayoutMode;
}
