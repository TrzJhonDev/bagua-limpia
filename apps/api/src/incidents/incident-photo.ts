import { createHash } from "node:crypto";
import { BadRequestException } from "@nestjs/common";

export const MAX_INCIDENT_PHOTO_BYTES = 5 * 1024 * 1024;

export type UploadedIncidentPhoto = {
  buffer: Buffer;
  size: number;
  originalname?: string;
  mimetype?: string;
};

export type PreparedIncidentPhoto = {
  buffer: Buffer;
  byteSize: number;
  extension: "jpg" | "png" | "webp";
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  sha256: string;
};

export function prepareIncidentPhoto(
  file?: UploadedIncidentPhoto,
): PreparedIncidentPhoto | null {
  if (!file) return null;
  if (!Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new BadRequestException("La fotografía está vacía o no pudo leerse.");
  }
  if (
    file.buffer.length > MAX_INCIDENT_PHOTO_BYTES ||
    file.size > MAX_INCIDENT_PHOTO_BYTES
  ) {
    throw new BadRequestException("La fotografía no puede superar los 5 MB.");
  }

  const type = detectImageType(file.buffer);
  if (!type) {
    throw new BadRequestException(
      "La fotografía debe ser un archivo JPEG, PNG o WEBP válido.",
    );
  }

  return {
    buffer: file.buffer,
    byteSize: file.buffer.length,
    ...type,
    sha256: createHash("sha256").update(file.buffer).digest("hex"),
  };
}

function detectImageType(
  buffer: Buffer,
): Pick<PreparedIncidentPhoto, "extension" | "mediaType"> | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { extension: "jpg", mediaType: "image/jpeg" };
  }
  const pngSignature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  if (
    buffer.length >= 16 &&
    buffer.subarray(0, 8).equals(pngSignature) &&
    buffer.subarray(12, 16).toString("ascii") === "IHDR"
  ) {
    return { extension: "png", mediaType: "image/png" };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { extension: "webp", mediaType: "image/webp" };
  }
  return null;
}
