import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { CreateIncidentDto, IncidentLocationDto } from "./create-incident.dto";

const validInput = {
  categoryId: "b11c2d34-5678-4abc-9123-456789abcdef",
  description: "Residuos acumulados junto al contenedor municipal.",
  addressReference: "Frente al mercado",
  location: { latitude: -5.637, longitude: -78.531 },
};

describe("CreateIncidentDto", () => {
  it("acepta un registro con coordenadas dentro de rango", async () => {
    const errors = await validate(plainToInstance(CreateIncidentDto, validInput));
    expect(errors).toHaveLength(0);
  });

  it("acepta las coordenadas sintéticas cero dentro de los rangos reales", async () => {
    const errors = await validate(
      plainToInstance(CreateIncidentDto, {
        ...validInput,
        location: { latitude: 0, longitude: 0 },
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it("rechaza descripciones cortas y coordenadas fuera de rango", async () => {
    const errors = await validate(
      plainToInstance(CreateIncidentDto, {
        ...validInput,
        description: "corto",
        location: { latitude: 91, longitude: -181 },
      }),
    );
    expect(errors).not.toHaveLength(0);
  });

  it("rechaza referencias que superan el límite de la migración", async () => {
    const errors = await validate(
      plainToInstance(CreateIncidentDto, {
        ...validInput,
        addressReference: "x".repeat(301),
      }),
    );
    expect(errors).not.toHaveLength(0);
  });

  it("transforma location enviada por multipart en el DTO anidado", async () => {
    const input = plainToInstance(CreateIncidentDto, {
      categoryId: "c7afc370-3ea4-4909-b2f6-d0d52ab2f61a",
      description: "Incidencia sintética con ubicación válida.",
      location: JSON.stringify({ latitude: -5.637, longitude: -78.531 }),
    });

    expect(input.location).toBeInstanceOf(IncidentLocationDto);
    await expect(
      validate(input, { whitelist: true, forbidNonWhitelisted: true }),
    ).resolves.toEqual([]);
  });

  it("conserva la validación de coordenadas inválidas", async () => {
    const input = plainToInstance(CreateIncidentDto, {
      categoryId: "c7afc370-3ea4-4909-b2f6-d0d52ab2f61a",
      description: "Incidencia sintética con ubicación inválida.",
      location: JSON.stringify({ latitude: 120, longitude: -78.531 }),
    });

    const errors = await validate(input, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    expect(errors.some((error) => error.property === "location")).toBe(true);
  });
});
