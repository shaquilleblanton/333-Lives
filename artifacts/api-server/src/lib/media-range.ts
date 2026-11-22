import { Transform } from "node:stream";
import { HttpError } from "./params";
/** A single RFC7233 byte range, including suffix ranges used by native players. */
export function mediaRange(header: string | undefined, size: number | undefined) {
  if (!header || !size || !Number.isSafeInteger(size)) return undefined;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) throw new HttpError(416, "This media range is not available.");
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start) throw new HttpError(416, "This media range is not available.");
  return { start, end, length: end - start + 1, size };
}
/** Continue authenticating the whole ciphertext, while emitting only requested plaintext bytes. */
export function selectPlaintextRange(start: number, end: number) {
  let offset = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      const from = Math.max(0, start - offset), to = Math.min(chunk.length, end + 1 - offset);
      if (to > from) this.push(chunk.subarray(from, to));
      offset += chunk.length; done();
    },
  });
}
