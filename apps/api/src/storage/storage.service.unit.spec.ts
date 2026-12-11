/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import { MAX_IMAGE_BYTES, sniffImageType } from "./image-sniff";
import { buildS3ObjectUrl, StorageService } from "./storage.service";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP = Buffer.concat([Buffer.from("RIFF", "ascii"), Buffer.from([0x24, 0x00, 0x00, 0x00]), Buffer.from("WEBPVP8 ", "ascii")]);
const GIF = Buffer.from("GIF89a", "ascii");

function fakeService(values: Record<string, unknown>) {
  const config = {
    get: (key: string, fallback?: unknown) => (key in values ? values[key] : fallback),
  } as any;
  return new StorageService(config);
}

test("sniffImageType detects supported signatures and rejects others", () => {
  assert.deepEqual(sniffImageType(PNG), { mimeType: "image/png", ext: "png" });
  assert.deepEqual(sniffImageType(JPEG), { mimeType: "image/jpeg", ext: "jpg" });
  assert.deepEqual(sniffImageType(WEBP), { mimeType: "image/webp", ext: "webp" });
  assert.deepEqual(sniffImageType(GIF), { mimeType: "image/gif", ext: "gif" });
  assert.equal(sniffImageType(Buffer.from("MZ executable bytes")), null);
  assert.equal(sniffImageType(Buffer.alloc(0)), null);
});

test("saveImage rejects non-image content and oversize files", async () => {
  const svc = fakeService({ STORAGE_PROVIDER: "local" });
  await assert.rejects(() => svc.saveImage(Buffer.from("<script>alert(1)</script>")), BadRequestException);
  const oversize = Buffer.concat([PNG, Buffer.alloc(MAX_IMAGE_BYTES)]);
  await assert.rejects(() => svc.saveImage(oversize), BadRequestException);
  await assert.rejects(() => svc.saveImage(Buffer.alloc(0)), BadRequestException);
});

test("saveImage fails closed when no provider is configured", async () => {
  const svc = fakeService({});
  await assert.rejects(() => svc.saveImage(PNG), ServiceUnavailableException);
  assert.equal(svc.isConfigured(), false);
});

test("saveImage with local provider writes the file and returns a public URL", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sb-uploads-"));
  const svc = fakeService({ STORAGE_PROVIDER: "local", UPLOAD_DIR: dir, STORAGE_PUBLIC_BASE_URL: "https://api.example.test/" });
  const saved = await svc.saveImage(PNG);
  assert.match(saved.key, /^[0-9a-f-]{36}\.png$/);
  assert.equal(saved.url, `https://api.example.test/uploads/${saved.key}`);
  assert.equal(saved.mimeType, "image/png");
  assert.equal(saved.sizeBytes, PNG.byteLength);
  assert.equal(existsSync(join(dir, saved.key)), true);
  assert.deepEqual(readdirSync(dir), [saved.key]);
});

test("buildS3ObjectUrl: virtual-hosted endpoint keeps bucket in host", () => {
  const url = buildS3ObjectUrl("https://my-bucket.s3.eu-west-1.amazonaws.com", "my-bucket", "images/a b.png");
  assert.equal(url.pathname, "/images/a%20b.png");
});

test("buildS3ObjectUrl: path-style endpoint inserts the bucket segment", () => {
  const url = buildS3ObjectUrl("https://acct123.r2.cloudflarestorage.com", "my-bucket", "images/id.png");
  assert.equal(url.pathname, "/my-bucket/images/id.png");
  const trailing = buildS3ObjectUrl("https://minio.local:9000/", "my-bucket", "images/id.png");
  assert.equal(trailing.pathname, "/my-bucket/images/id.png");
});

test("s3 provider reports missing configuration by variable name only", async () => {
  const svc = fakeService({ STORAGE_PROVIDER: "s3" });
  assert.equal(svc.isConfigured(), false);
  await assert.rejects(() => svc.saveImage(PNG), (err: unknown) => {
    assert.ok(err instanceof ServiceUnavailableException);
    assert.match((err as Error).message, /S3_BUCKET/);
    assert.match((err as Error).message, /S3_ACCESS_KEY_ID/);
    return true;
  });
});
