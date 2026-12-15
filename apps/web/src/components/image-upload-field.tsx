"use client";

import { useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { uploadImage } from "@/lib/upload-image";

type Props = {
  id?: string;
  label: string;
  /** Current image URL (from a previous upload or pasted manually). */
  value: string;
  onChange: (url: string) => void;
};

/**
 * URL field + genuine file upload. The file is sent to the authenticated
 * upload endpoint (type/size/content validated server-side); the returned
 * stored URL fills the field. Pasting an existing HTTPS URL still works.
 */
export function ImageUploadField({ id, label, value, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const uploaded = await uploadImage(file);
      onChange(uploaded.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Image upload failed");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex flex-wrap gap-2">
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://… or upload an image file"
          className="min-w-0 flex-1"
        />
        <Button type="button" variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
          {busy ? "Uploading…" : "Upload image"}
        </Button>
        <input
          ref={inputRef}
          type="file"
          aria-label={`Upload image for ${label}`}
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => void pick(e.target.files?.[0])}
        />
      </div>
      <p className="text-xs text-muted-foreground">PNG, JPEG, WEBP or GIF up to 5 MB. The file is stored on the server and its URL is filled in above.</p>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {value ? (
        // Plain <img>: uploaded URLs may live on the API/storage origin.
        <img src={value} alt="" className="max-h-40 rounded-xl border border-border object-contain" />
      ) : null}
    </div>
  );
}
