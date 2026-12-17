// src/types/codecs.d.ts
declare module 'jpeg-lossless-decoder-js' {
  export class Decoder {
    constructor();
    decode(buffer: ArrayBuffer | Uint8Array, byteOffset?: number, length?: number): ArrayBuffer | Uint8Array;
  }
  export namespace jpeg {
    export namespace lossless {
      export class Decoder {
        constructor();
        decode(buffer: ArrayBuffer | Uint8Array, byteOffset?: number, length?: number): ArrayBuffer | Uint8Array;
      }
    }
  }
}

declare module 'jpeg-js' {
  export interface RawImageData {
    width: number;
    height: number;
    data: Uint8Array;
  }
  export function decode(
    jpegData: ArrayBuffer | Uint8Array,
    opts?: {
      useTArray?: boolean;
      formatAsRGBA?: boolean;
      tolerantDecoding?: boolean;
      maxResolutionInMP?: number;
      maxMemoryUsageInMB?: number;
    },
  ): RawImageData;
  export function encode(
    imageData: { data: Uint8Array | Buffer; width: number; height: number },
    quality?: number,
  ): { data: Uint8Array; width: number; height: number };
}
