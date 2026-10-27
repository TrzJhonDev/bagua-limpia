import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { PreparedIncidentPhoto } from "./incident-photo";

@Injectable()
export class IncidentPhotoStorage {
  constructor(private readonly config: ConfigService) {}

  async save(photo: PreparedIncidentPhoto) {
    const root = this.requireLocalStorage();
    await mkdir(root, { recursive: true });
    const objectKey = `${randomUUID()}.${photo.extension}`;
    await writeFile(resolve(root, objectKey), photo.buffer, { flag: "wx" });
    return { objectKey };
  }

  async read(objectKey: string) {
    const root = this.requireLocalStorage();
    const safeKey = this.requireSafeObjectKey(objectKey);
    try {
      return await readFile(resolve(root, safeKey));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new NotFoundException("La fotografía no está disponible.");
      }
      throw new ServiceUnavailableException(
        "No fue posible leer la fotografía.",
      );
    }
  }

  async remove(objectKey: string) {
    const root = this.requireLocalStorage();
    const safeKey = this.requireSafeObjectKey(objectKey);
    try {
      await unlink(resolve(root, safeKey));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }

  private requireLocalStorage() {
    if (
      this.config.get<string>("NODE_ENV") !== "development" ||
      this.config.get<string>("INCIDENT_PHOTO_STORAGE", "disabled") !== "local"
    ) {
      throw new ServiceUnavailableException(
        "El almacenamiento de fotografías no está configurado.",
      );
    }
    return resolve(
      this.config.get<string>(
        "INCIDENT_PHOTO_LOCAL_DIR",
        resolve(process.cwd(), ".data", "incident-photos"),
      ),
    );
  }

  private requireSafeObjectKey(objectKey: string) {
    if (
      basename(objectKey) !== objectKey ||
      !/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(objectKey)
    ) {
      throw new NotFoundException("La fotografía no está disponible.");
    }
    return objectKey;
  }
}
