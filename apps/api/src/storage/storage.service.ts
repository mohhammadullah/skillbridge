import { createHash, createHmac, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { BadGatewayException, BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ConfigService } from "@nestjs/config";
import { MAX_ATTACHMENT_BYTES, sniffAttachmentType } from "./attachment-sniff";
import { MAX_IMAGE_BYTES, sniffImageType } from "./image-sniff";

export type StoredImage = {
  url: string;
  key: string;
  mimeType: string;
  sizeBytes: number;
};

const sha256Hex = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
const hmac = (key: string | Buffer, data: string) => createHmac("sha256", key).update(data, "utf8").digest();

function encodeKey(key: string): string {
  return key.split("/").map(encodeURIComponent).join("/");
}

/**
 * Object URL for the PUT request. Virtual-hosted endpoints
 * (`<bucket>.s3.<region>.amazonaws.com`) already carry the bucket in the
 * host; path-style endpoints (R2/MinIO/custom) need `/<bucket>/<key>`.
 */
export function buildS3ObjectUrl(endpoint: string, bucket: string, key: string): URL {
  const base = endpoint.replace(/\/+$/, "");
  const host = new URL(base).host;
  const encoded = encodeKey(key);
  return host.startsWith(`${bucket}.`) ? new URL(`${base}/${encoded}`) : new URL(`${base}/${encodeURIComponent(bucket)}/${encoded}`);
}

@Injectable()
export class StorageService {
  public constructor(private readonly config: ConfigService) {}

  public providerName(): string {
    return (this.config.get<string>("STORAGE_PROVIDER") ?? "").trim().toLowerCase();
  }

  public isConfigured(): boolean {
    const provider = this.providerName();
    if (provider === "local") return true;
    if (provider === "s3") return this.missingS3Vars().length === 0;
    return false;
  }

  private missingS3Vars(): string[] {
    const required = ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const;
    return required.filter((name) => !(this.config.get<string>(name) ?? "").trim());
  }

  private localUploadDir(): string {
    const configured = (this.config.get<string>("UPLOAD_DIR") ?? "").trim();
    return resolve(configured || "uploads");
  }

  private localPublicBase(): string {
    const base =
      (this.config.get<string>("STORAGE_PUBLIC_BASE_URL") ?? "").trim() ||
      (this.config.get<string>("PUBLIC_API_BASE_URL") ?? "").trim();
    if (base) return base.replace(/\/+$/, "");
    const port = this.config.get<number>("PORT", 3001);
    return `http://localhost:${port}`;
  }

  private async saveLocal(key: string, buffer: Buffer): Promise<string> {
    const dir = this.localUploadDir();
    await mkdir(join(dir, dirname(key)), { recursive: true });
    await writeFile(join(dir, key), buffer);
    return `${this.localPublicBase()}/uploads/${key}`;
  }

  private async saveS3(key: string, buffer: Buffer, mimeType: string): Promise<string> {
    const missing = this.missingS3Vars();
    if (missing.length) {
      throw new ServiceUnavailableException(`Image storage is not fully configured (missing: ${missing.join(", ")})`);
    }
    const bucket = (this.config.get<string>("S3_BUCKET") ?? "").trim();
    const region = (this.config.get<string>("S3_REGION") ?? "us-east-1").trim() || "us-east-1";
    const endpoint = ((this.config.get<string>("S3_ENDPOINT") ?? "").trim() || `https://${bucket}.s3.${region}.amazonaws.com`).replace(
      /\/+$/,
      "",
    );
    const accessKey = (this.config.get<string>("S3_ACCESS_KEY_ID") ?? "").trim();
    const secretKey = (this.config.get<string>("S3_SECRET_ACCESS_KEY") ?? "").trim();
    const url = buildS3ObjectUrl(endpoint, bucket, key);
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = sha256Hex(buffer);
    const canonicalHeaders = `content-type:${mimeType}\nhost:${url.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";
    const canonicalRequest = ["PUT", url.pathname, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
    const scope = `${dateStamp}/${region}/s3/aws4_request`;
    const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
    const kDate = hmac(`AWS4${secretKey}`, dateStamp);
    const kRegion = hmac(kDate, region);
    const kService = hmac(kRegion, "s3");
    const kSigning = hmac(kService, "aws4_request");
    const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");
    const authorization = `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    let response: Response;
    try {
      response = await fetch(url, {
        method: "PUT",
        headers: {
          authorization,
          "content-type": mimeType,
          "x-amz-content-sha256": payloadHash,
          "x-amz-date": amzDate,
        },
        body: new Uint8Array(buffer),
      });
    } catch {
      // Never leak network/client internals (endpoint, credentials) to callers.
      throw new BadGatewayException("Image storage upload failed");
    }
    if (!response.ok) {
      throw new BadGatewayException(`Image storage upload failed (status ${response.status})`);
    }
    const publicBase = (this.config.get<string>("S3_PUBLIC_BASE_URL") ?? "").trim().replace(/\/+$/, "");
    return publicBase ? `${publicBase}/${encodeKey(key)}` : url.toString();
  }

  public async saveImage(buffer: Buffer): Promise<StoredImage> {
    if (!buffer || buffer.length === 0) throw new BadRequestException("A file is required");
    if (buffer.length > MAX_IMAGE_BYTES) throw new BadRequestException("Image exceeds the 5 MB limit");
    const sniffed = sniffImageType(buffer);
    if (!sniffed) throw new BadRequestException("Only PNG, JPEG, WEBP or GIF images are allowed");

    const provider = this.providerName();
    const id = randomUUID();
    if (provider === "local") {
      const key = `${id}.${sniffed.ext}`;
      const url = await this.saveLocal(key, buffer);
      return { url, key, mimeType: sniffed.mimeType, sizeBytes: buffer.byteLength };
    }
    if (provider === "s3") {
      const prefix = (this.config.get<string>("S3_KEY_PREFIX") ?? "images/").trim();
      const key = `${prefix}${id}.${sniffed.ext}`;
      const url = await this.saveS3(key, buffer, sniffed.mimeType);
      return { url, key, mimeType: sniffed.mimeType, sizeBytes: buffer.byteLength };
    }
    throw new ServiceUnavailableException("Image storage is not configured on this server");
  }

  /**
   * Chat attachments (COMM-03). Content is stored under a server-generated
   * `chat/<uuid>.<ext>` key; the returned key is kept server-side only and
   * bytes are served back through the participant-checked API (never via a
   * client-facing object URL).
   */
  public async saveAttachment(buffer: Buffer): Promise<{ key: string; mimeType: string; sizeBytes: number }> {
    if (!buffer || buffer.length === 0) throw new BadRequestException("A file is required");
    if (buffer.length > MAX_ATTACHMENT_BYTES) throw new BadRequestException("Attachment exceeds the 10 MB limit");
    const sniffed = sniffAttachmentType(buffer);
    if (!sniffed) throw new BadRequestException("Only JPEG, PNG, WebP or PDF attachments are allowed");

    const provider = this.providerName();
    const id = randomUUID();
    if (provider === "local") {
      const key = `chat/${id}.${sniffed.ext}`;
      await this.saveLocal(key, buffer);
      return { key, mimeType: sniffed.mimeType, sizeBytes: buffer.byteLength };
    }
    if (provider === "s3") {
      const key = `chat/${id}.${sniffed.ext}`;
      await this.saveS3(key, buffer, sniffed.mimeType);
      return { key, mimeType: sniffed.mimeType, sizeBytes: buffer.byteLength };
    }
    throw new ServiceUnavailableException("Attachment storage is not configured on this server");
  }

  /** Read raw bytes for a stored key (server-side only; callers must authorize participants first). */
  public async readObject(key: string): Promise<Buffer> {
    const provider = this.providerName();
    if (provider === "local") {
      const dir = this.localUploadDir();
      const target = resolve(join(dir, key));
      if (!target.startsWith(dir)) throw new NotFoundException("File not found");
      try {
        return await readFile(target);
      } catch {
        throw new NotFoundException("File not found");
      }
    }
    if (provider === "s3") {
      const missing = this.missingS3Vars();
      if (missing.length) throw new ServiceUnavailableException(`Attachment storage is not fully configured (missing: ${missing.join(", ")})`);
      const bucket = (this.config.get<string>("S3_BUCKET") ?? "").trim();
      const region = (this.config.get<string>("S3_REGION") ?? "us-east-1").trim() || "us-east-1";
      const endpoint = ((this.config.get<string>("S3_ENDPOINT") ?? "").trim() || `https://${bucket}.s3.${region}.amazonaws.com`).replace(/\/+$/, "");
      // Reads go through the configured public base when present (Supabase-style
      // buckets deny unsigned S3-endpoint GETs but allow their REST public URL);
      // bytes are still only ever returned to authorized API callers server-side.
      const publicBase = (this.config.get<string>("S3_PUBLIC_BASE_URL") ?? "").trim().replace(/\/+$/, "");
      const url = publicBase ? new URL(`${publicBase}/${encodeKey(key)}`) : buildS3ObjectUrl(endpoint, bucket, key);
      let response: Response;
      try {
        response = await fetch(url);
      } catch {
        throw new BadGatewayException("Attachment storage read failed");
      }
      if (response.status === 404) throw new NotFoundException("File not found");
      if (!response.ok) throw new BadGatewayException(`Attachment storage read failed (status ${response.status})`);
      return Buffer.from(await response.arrayBuffer());
    }
    throw new ServiceUnavailableException("Attachment storage is not configured on this server");
  }
}
