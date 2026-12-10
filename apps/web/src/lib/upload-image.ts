export type UploadedImage = {
  url: string;
  key: string;
  mimeType: string;
  sizeBytes: number;
};

/** Upload a single image file through the authenticated BFF proxy. Returns the public URL. */
export async function uploadImage(file: File): Promise<UploadedImage> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch("/api/uploads/images", { method: "POST", body: form });
  const payload = (await response.json().catch(() => null)) as (UploadedImage & { message?: string }) | null;
  if (!response.ok || !payload?.url) {
    throw new Error(payload?.message ?? "Image upload failed");
  }
  return payload;
}
