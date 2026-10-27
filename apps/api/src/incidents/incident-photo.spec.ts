import { BadRequestException } from "@nestjs/common";
import {
  MAX_INCIDENT_PHOTO_BYTES,
  prepareIncidentPhoto,
} from "./incident-photo";

describe("prepareIncidentPhoto", () => {
  it.each([
    ["JPEG", Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0x00]), "image/jpeg", "jpg"],
    [
      "PNG",
      Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        Buffer.from([0, 0, 0, 13]),
        Buffer.from("IHDR"),
        Buffer.alloc(8),
      ]),
      "image/png",
      "png",
    ],
    [
      "WEBP",
      Buffer.concat([
        Buffer.from("RIFF"),
        Buffer.alloc(4),
        Buffer.from("WEBPVP8 "),
      ]),
      "image/webp",
      "webp",
    ],
  ])(
    "acepta bytes reales %s aunque el nombre o MIME declarados no sean confiables",
    (_label, buffer, mediaType, extension) => {
      expect(
        prepareIncidentPhoto({
          buffer,
          size: buffer.length,
          originalname: "archivo.exe",
          mimetype: "application/octet-stream",
        }),
      ).toMatchObject({
        mediaType,
        extension,
        byteSize: buffer.length,
        sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
      });
    },
  );

  it.each([
    ["SVG", Buffer.from("<svg><script>alert(1)</script></svg>")],
    ["ejecutable", Buffer.from("MZ executable")],
    ["vacío", Buffer.alloc(0)],
  ])("rechaza contenido %s", (_label, buffer) => {
    expect(() =>
      prepareIncidentPhoto({
        buffer,
        size: buffer.length,
        originalname: "foto.jpg",
        mimetype: "image/jpeg",
      }),
    ).toThrow(BadRequestException);
  });

  it("rechaza fotografías mayores de 5 MB", () => {
    const buffer = Buffer.alloc(MAX_INCIDENT_PHOTO_BYTES + 1, 0xff);
    expect(() => prepareIncidentPhoto({ buffer, size: buffer.length })).toThrow(
      BadRequestException,
    );
  });
});
