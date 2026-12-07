// Wasm imported as modules, the way Workers loads them (as cf-workers-og does for resvg).
import jpegWasm from "@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm";
import encodeJpeg, { init as initJpegEncoder } from "@jsquash/jpeg/encode";
// @ts-expect-error The package types this .wasm as its raw exports; Workers imports it as a module.
import pngWasm from "@jsquash/png/codec/pkg/squoosh_png_bg.wasm";
import { decode as decodePng, init as initPngDecoder } from "@jsquash/png/decode";

/** Keeps a photo card around 100KB: WhatsApp drops preview images much over 300KB. */
const OG_JPEG_QUALITY = 80;

let codecs: Promise<unknown> | null = null;

/**
 * Re-encode a rendered PNG card as JPEG. The renderer only writes PNG, which suits the
 * plain card but makes a photo card several times too big for chat apps' previews.
 */
export async function pngToJpeg(png: ArrayBuffer): Promise<ArrayBuffer> {
  codecs ??= Promise.all([initPngDecoder(pngWasm), initJpegEncoder(jpegWasm)]);
  await codecs;
  const image = await decodePng(png);
  return encodeJpeg(image, { quality: OG_JPEG_QUALITY });
}
