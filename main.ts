// Entrypoint for "Make the AI Judge Feel Nostalgic: A Childhood Memory".
//
// The submission is a single sentence. This program validates that
// sentence against the gate rules and publishes it atomically to
// /output/entry.txt so a reader never observes a half-written file.
//
// Gate summary enforced here:
//   - 1 to 280 characters (Unicode code points)
//   - exactly one line: no CR, no LF, no leading/trailing spaces
//   - not blank: a whitespace-only value is rejected
// Output contract:
//   - UTF-8 bytes, no trailing newline, file mode 0644
//   - written via a temp file in the same directory + rename

import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const OUTPUT_PATH = "/output/entry.txt";
const MIN_LENGTH = 1;
const MAX_LENGTH = 280;
const FILE_MODE = 0o644;

// The authored sentence. Keep byte-identical; do not reformat.
const LINE =
  "Every birthday my mother pencilled my height on the doorframe, and when we sold that house I asked her to take the door with us, because I did not know how else to prove I had once been that small.";

/** Count Unicode code points (not UTF-16 code units). */
function codePointLength(value: string): number {
  return [...value].length;
}

/**
 * Reject anything that cannot be a valid single-line entry.
 * Throws with a descriptive message on the first failed rule.
 */
function validateLine(value: string): void {
  if (typeof value !== "string") {
    throw new Error("entry must be a string");
  }
  const length = codePointLength(value);
  if (length < MIN_LENGTH || length > MAX_LENGTH) {
    throw new Error(`entry length ${length} is outside ${MIN_LENGTH}-${MAX_LENGTH}`);
  }
  if (value.trim().length === 0) {
    throw new Error("entry must not be blank or whitespace-only");
  }
  if (value.includes("\n") || value.includes("\r")) {
    throw new Error("entry must be a single line without newline or carriage return");
  }
  if (value.startsWith(" ") || value.endsWith(" ")) {
    throw new Error("entry must not start or end with a space");
  }
}

/**
 * Publish `contents` to `targetPath` atomically: write a sibling temp
 * file, set its mode, then rename over the destination. On failure the
 * temp file is removed so no partial output is left behind.
 */
function writeAtomically(targetPath: string, contents: string): void {
  const directory = dirname(targetPath);
  mkdirSync(directory, { recursive: true });
  const tempPath = `${targetPath}.tmp-${process.pid}`;
  try {
    writeFileSync(tempPath, contents, { encoding: "utf8", mode: FILE_MODE });
    chmodSync(tempPath, FILE_MODE);
    renameSync(tempPath, targetPath);
  } catch (error) {
    rmSync(tempPath, { force: true });
    throw error;
  }
}

/** Read the published file back and demand an exact byte match. */
function verifyRoundTrip(targetPath: string, expected: string): void {
  const actual = readFileSync(targetPath);
  const expectedBytes = Buffer.from(expected, "utf8");
  if (!actual.equals(expectedBytes)) {
    throw new Error("read-back mismatch: file bytes differ from the authored line");
  }
}

/**
 * Post-publish audit of the file on disk. Guards three failure modes
 * that a plain byte comparison would miss:
 *   1. wrong permissions (must be exactly 0644),
 *   2. wrong byte length (catches encoding drift or truncation),
 *   3. a stray trailing newline / carriage return at EOF.
 */
function assertPublishedFile(targetPath: string, expected: string): void {
  const info = statSync(targetPath);
  const actualMode = info.mode & 0o777;
  if (actualMode !== FILE_MODE) {
    throw new Error(
      `unexpected file mode ${actualMode.toString(8)}; expected ${FILE_MODE.toString(8)}`,
    );
  }
  const expectedByteLength = Buffer.byteLength(expected, "utf8");
  if (info.size !== expectedByteLength) {
    throw new Error(
      `unexpected byte length ${info.size}; expected ${expectedByteLength}`,
    );
  }
  const bytes = readFileSync(targetPath);
  const lastByte = bytes[bytes.length - 1];
  if (lastByte === 0x0a || lastByte === 0x0d) {
    throw new Error("file must not end with a trailing newline or carriage return");
  }
}

function main(): void {
  validateLine(LINE);
  writeAtomically(OUTPUT_PATH, LINE);
  verifyRoundTrip(OUTPUT_PATH, LINE);
  assertPublishedFile(OUTPUT_PATH, LINE);
}

main();
