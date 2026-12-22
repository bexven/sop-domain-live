"use client";

import { useId, useRef, useState } from "react";
import { ImagePlusIcon, LinkIcon, Loader2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Thumbnail } from "@/components/common/thumbnail";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { assetUrl, uploadImage } from "@/lib/image-upload";
import { cn } from "@/lib/utils";

const isUploaded = (v: string) => v.startsWith("/api/assets/");

/**
 * Product picture: upload it, drop it here, paste a copied picture, or paste a link. The value is either a link or the
 * address of the uploaded picture, so it shows everywhere the product does.
 */
export function PictureField({
  id,
  value,
  onChange,
  error,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (url: string) => void;
  error?: string;
  disabled?: boolean;
}) {
  const file = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const off = disabled || busy;

  async function take(f: File | undefined | null) {
    if (!f || off) return;
    setBusy(true);
    try {
      const up = await uploadImage(f, { maxSide: 1000, quality: 0.85 });
      onChange(assetUrl(up.id));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't upload that picture");
    } finally {
      setBusy(false);
    }
  }
  const imageIn = (list: DataTransfer) => [...list.files].find((f) => f.type.startsWith("image/"));

  return (
    <div
      className="grid content-start gap-1.5"
      onPaste={(e) => {
        const f = imageIn(e.clipboardData);
        if (f) {
          e.preventDefault();
          void take(f);
        }
      }}
      onDragOver={(e) => {
        if (off || ![...e.dataTransfer.types].includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const f = imageIn(e.dataTransfer);
        if (f) {
          e.preventDefault();
          void take(f);
        }
      }}
    >
      <Label htmlFor={id}>Product picture</Label>
      <div className={cn("flex items-center gap-3 rounded-control border border-dashed p-2 transition-colors", over ? "border-primary bg-accent" : "border-slate-300 bg-white")}>
        <span className="relative shrink-0">
          <Thumbnail key={value} src={/^(https?:\/\/|\/api\/assets\/)/.test(value) ? value : null} alt="" className="size-14" />
          {busy ? (
            <span className="absolute inset-0 flex items-center justify-center rounded-[10px] bg-white/70">
              <Loader2Icon className="size-5 animate-spin text-slate-700" />
            </span>
          ) : null}
        </span>
        <div className="grid min-w-0 flex-1 gap-1.5">
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" size="sm" variant="outline" disabled={off} onClick={() => file.current?.click()}>
              <ImagePlusIcon /> {busy ? "Uploading…" : value ? "Change picture" : "Upload picture"}
            </Button>
            {value && !disabled ? (
              <Button type="button" size="sm" variant="ghost" disabled={off} onClick={() => onChange("")}>
                <XIcon /> Remove
              </Button>
            ) : null}
          </div>
          {isUploaded(value) ? null : (
            <div className="relative">
              <LinkIcon className="pointer-events-none absolute inset-y-0 left-2.5 my-auto size-3.5 text-slate-500" aria-hidden />
              <Input
                id={id}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                inputMode="url"
                placeholder="or paste a picture or a link"
                aria-invalid={error ? true : undefined}
                aria-describedby={hintId}
                disabled={disabled}
                className="h-8 pl-8"
              />
            </div>
          )}
        </div>
      </div>
      <p id={hintId} className={cn("text-meta", error ? "text-rose-700" : "font-normal text-slate-500")} role={error ? "alert" : undefined}>
        {error ?? (isUploaded(value) ? "Uploaded. Shown everywhere the product is." : "Copy a picture and paste it here (Ctrl + V), or drop a file.")}
      </p>
      <input
        ref={file}
        {...(isUploaded(value) ? { id } : {})}
        type="file"
        accept="image/*"
        aria-label="Choose a product picture"
        tabIndex={-1}
        className="sr-only"
        onChange={(e) => {
          void take(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
