"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/shared/api-error";
import { ConfirmActionButton } from "./confirm-action-button";

// Mirrors the server's first-pass checks so the user gets instant feedback.
// The server still decodes and re-encodes every image; these are not security checks.
const acceptedPhotoTypes = ["image/jpeg", "image/png", "image/webp"] as const;
const maxPhotoBytes = 2_000_000;

const checkPhotoFile = (file: Pick<File, "type" | "size">): string | null => {
  if (!acceptedPhotoTypes.includes(file.type as (typeof acceptedPhotoTypes)[number])) {
    return "Choose a JPG, PNG, or WebP image.";
  }
  if (file.size > maxPhotoBytes) {
    return "The image must be 2 MB or smaller.";
  }
  return null;
};

const initialsOf = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

// Shows an object URL for a Blob and revokes it when the Blob changes or the
// component unmounts.
const useObjectUrl = (blob: Blob | null | undefined): string | null => {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  return url;
};

const messageOf = (error: unknown, fallback: string): string =>
  error instanceof ApiError ? error.message : fallback;

type PhotoBoxProps = Readonly<{
  name: string;
  // Include the photo file ID in the key, so a new photo is fetched instead of a cached one.
  queryKey: readonly unknown[];
  photoFileId: string | null;
  fetchPhoto: () => Promise<Blob>;
  // Omit to hide the add/change action.
  upload?: ((file: File) => Promise<unknown>) | undefined;
  // Omit to hide the remove action.
  remove?: (() => Promise<unknown>) | undefined;
  onChanged: () => Promise<void>;
}>;

// Displays a private photo from an authenticated endpoint (<img src> cannot
// send the bearer token, so the image is fetched as a Blob) with optional
// upload and remove actions.
const PhotoBox = ({
  name,
  queryKey,
  photoFileId,
  fetchPhoto,
  upload,
  remove,
  onChanged,
}: PhotoBoxProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const photoQuery = useQuery({
    enabled: photoFileId !== null,
    queryKey,
    queryFn: fetchPhoto,
    staleTime: 5 * 60_000,
  });
  const objectUrl = useObjectUrl(photoFileId ? photoQuery.data : undefined);

  const uploadMutation = useMutation({
    mutationFn: (file: File) => (upload ? upload(file) : Promise.resolve(null)),
    onSuccess: async () => {
      setError(null);
      await onChanged();
    },
    onError: (mutationError) => setError(messageOf(mutationError, "The photo could not be uploaded.")),
  });

  const removeMutation = useMutation({
    mutationFn: () => (remove ? remove() : Promise.resolve(null)),
    onSuccess: async () => {
      setError(null);
      await onChanged();
    },
    onError: (mutationError) => setError(messageOf(mutationError, "The photo could not be removed.")),
  });

  const onFileChosen = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const problem = checkPhotoFile(file);
    if (problem) {
      setError(problem);
      return;
    }
    uploadMutation.mutate(file);
  };

  const busy = uploadMutation.isPending || removeMutation.isPending;

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex h-32 w-28 items-center justify-center overflow-hidden border border-border bg-muted">
        {objectUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- blob URL from an authenticated fetch; next/image cannot load it
          <img alt={`Photo of ${name}`} className="h-full w-full object-cover" src={objectUrl} />
        ) : (
          <span aria-hidden className="text-2xl font-semibold text-muted-foreground">
            {photoFileId && photoQuery.isPending ? "…" : initialsOf(name)}
          </span>
        )}
      </div>
      {upload || (remove && photoFileId) ? (
        <div className="flex gap-1">
          {upload ? (
            <>
              <input
                accept={acceptedPhotoTypes.join(",")}
                className="hidden"
                onChange={onFileChosen}
                ref={inputRef}
                type="file"
              />
              <Button
                disabled={busy}
                onClick={() => inputRef.current?.click()}
                size="sm"
                type="button"
                variant="outline"
              >
                {uploadMutation.isPending ? "Uploading…" : photoFileId ? "Change photo" : "Add photo"}
              </Button>
            </>
          ) : null}
          {remove && photoFileId ? (
            <ConfirmActionButton
              disabled={busy}
              onConfirm={() => removeMutation.mutate()}
              size="sm"
              type="button"
              variant="destructive"
            >
              Remove
            </ConfirmActionButton>
          ) : null}
        </div>
      ) : null}
      {upload ? (
        <p className="text-center text-xs text-muted-foreground">JPG, PNG or WebP, up to 2 MB</p>
      ) : null}
      {photoQuery.isError ? <p className="text-xs text-red-700">Photo could not be loaded.</p> : null}
      {error ? (
        <p className="max-w-48 text-center text-xs text-red-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
};

export { PhotoBox, acceptedPhotoTypes, checkPhotoFile, initialsOf, useObjectUrl };
export type { PhotoBoxProps };
