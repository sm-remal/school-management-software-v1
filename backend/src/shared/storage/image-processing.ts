import sharp from "sharp";
import { AppError } from "../../utility/AppError";

// Decodes the upload with Sharp (rejecting anything that is not a real JPEG,
// PNG, or WebP image, whatever its name or declared type), then re-encodes it
// as a fresh WebP. Re-encoding drops EXIF/GPS metadata and any data hidden
// after the image, and applies the camera orientation.

const acceptedFormats = new Set(["jpeg", "png", "webp"]);

// Keep libvips from holding stored files open (on Windows an open handle
// blocks deleting a replaced photo). Uploads are processed from memory anyway.
sharp.cache({ files: 0 });

type ProcessedImage = Readonly<{
  content: Buffer;
  mimeType: "image/webp";
  extension: "webp";
  width: number;
  height: number;
}>;

const invalidImage = () =>
  new AppError(422, "The file is not a valid JPEG, PNG, or WebP image", { code: "INVALID_IMAGE" });

const processProfileImage = async (input: Buffer, maxDimension = 600): Promise<ProcessedImage> => {
  let format: string | undefined;
  try {
    // limitInputPixels guards against decompression bombs (huge dimensions in a small file).
    ({ format } = await sharp(input, { limitInputPixels: 40_000_000 }).metadata());
  } catch {
    throw invalidImage();
  }
  if (!format || !acceptedFormats.has(format)) {
    throw invalidImage();
  }

  try {
    const { data, info } = await sharp(input, { limitInputPixels: 40_000_000, failOn: "error" })
      .rotate()
      .resize(maxDimension, maxDimension, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return {
      content: data,
      mimeType: "image/webp",
      extension: "webp",
      width: info.width,
      height: info.height,
    };
  } catch {
    throw invalidImage();
  }
};

export { processProfileImage };
export type { ProcessedImage };
