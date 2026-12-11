import { createHash, createHmac, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { BadGatewayException, BadRequestException, Injectable, ServiceUnavailableException } from "@nestjs/common";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ConfigService } from "@nestjs/config";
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
    await mkdir(dir, { recursive: true });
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
}
