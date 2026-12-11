import { strict as assert } from "node:assert";
import test from "node:test";
import { MAX_ATTACHMENT_BYTES, sniffAttachmentType } from "./attachment-sniff";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBP")]);
const PDF = Buffer.from("%PDF-1.7\n");
const GIF = Buffer.from("GIF89a....");
const EXE = Buffer.from([0x4d, 0x5a, 0x90, 0x00]);

void test("sniffAttachmentType accepts JPEG/PNG/WEBP/PDF signatures", () => {
  assert.deepEqual(sniffAttachmentType(PNG), { mimeType: "image/png", ext: "png" });
  assert.deepEqual(sniffAttachmentType(JPEG), { mimeType: "image/jpeg", ext: "jpg" });
  assert.deepEqual(sniffAttachmentType(WEBP), { mimeType: "image/webp", ext: "webp" });
  assert.deepEqual(sniffAttachmentType(PDF), { mimeType: "application/pdf", ext: "pdf" });
});

void test("sniffAttachmentType rejects GIF, executables, archives and empty buffers", () => {
  assert.equal(sniffAttachmentType(GIF), null, "GIF is outside the chat attachment policy");
  assert.equal(sniffAttachmentType(EXE), null);
  assert.equal(sniffAttachmentType(Buffer.from("PK\x03\x04 zip bytes")), null);
  assert.equal(sniffAttachmentType(Buffer.alloc(0)), null);
});

void test("MAX_ATTACHMENT_BYTES is 10 MB", () => {
  assert.equal(MAX_ATTACHMENT_BYTES, 10 * 1024 * 1024);
});
