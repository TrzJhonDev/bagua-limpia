import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { IncidentPhotoStorage } from "./incident-photo.storage";

function config(values: Record<string, string>) {
  return {
    get: (key: string, fallback?: string) => values[key] ?? fallback,
  } as unknown as ConfigService;
}

describe("IncidentPhotoStorage", () => {
  const directories: string[] = [];

  afterEach(async () => {
    await Promise.all(
      directories
        .splice(0)
        .map((directory) => rm(directory, { recursive: true, force: true })),
    );
  });

  it("guarda con nombre aleatorio privado y permite leer y eliminar el contenido", async () => {
    const directory = await mkdtemp(join(tmpdir(), "bagua-incident-photo-"));
    directories.push(directory);
    const storage = new IncidentPhotoStorage(
      config({
        NODE_ENV: "development",
        INCIDENT_PHOTO_STORAGE: "local",
        INCIDENT_PHOTO_LOCAL_DIR: directory,
      }),
    );
    const buffer = Buffer.from([0xff, 0xd8, 0xff, 0xdb]);

    const stored = await storage.save({
      buffer,
      byteSize: buffer.length,
      extension: "jpg",
      mediaType: "image/jpeg",
      sha256: "a".repeat(64),
    });
    expect(stored.objectKey).toMatch(/^[0-9a-f-]{36}\.jpg$/);
    await expect(storage.read(stored.objectKey)).resolves.toEqual(buffer);
    await storage.remove(stored.objectKey);
    await expect(storage.read(stored.objectKey)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it("rechaza traversal y permanece deshabilitado fuera del desarrollo local", async () => {
    const directory = await mkdtemp(join(tmpdir(), "bagua-incident-photo-"));
    directories.push(directory);
    const local = new IncidentPhotoStorage(
      config({
        NODE_ENV: "development",
        INCIDENT_PHOTO_STORAGE: "local",
        INCIDENT_PHOTO_LOCAL_DIR: directory,
      }),
    );
    const production = new IncidentPhotoStorage(
      config({
        NODE_ENV: "production",
        INCIDENT_PHOTO_STORAGE: "local",
        INCIDENT_PHOTO_LOCAL_DIR: directory,
      }),
    );

    await expect(local.read("../secret.jpg")).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      production.read("123e4567-e89b-42d3-a456-426614174000.jpg"),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
