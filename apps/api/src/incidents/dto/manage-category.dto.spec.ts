import "reflect-metadata";
import { ValidationPipe } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { CreateCategoryDto, UpdateCategoryDto } from "./manage-category.dto";

describe("Category DTOs", () => {
  it("acepta una etiqueta válida y normaliza espacios", async () => {
    const input = plainToInstance(CreateCategoryDto, {
      name: "  Poda y residuos vegetales  ",
      description: "  Restos de mantenimiento de áreas verdes.  ",
    });

    await expect(validate(input)).resolves.toHaveLength(0);
    expect(input).toEqual({
      name: "Poda y residuos vegetales",
      description: "Restos de mantenimiento de áreas verdes.",
    });
  });

  it("rechaza etiquetas vacías o que exceden el esquema", async () => {
    const empty = await validate(plainToInstance(CreateCategoryDto, { name: " " }));
    const tooLong = await validate(plainToInstance(CreateCategoryDto, { name: "x".repeat(101) }));

    expect(empty).not.toHaveLength(0);
    expect(tooLong).not.toHaveLength(0);
  });

  it("rechaza códigos enviados por el cliente porque Prisma genera el código estable", async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });

    await expect(pipe.transform(
      { name: "Poda y residuos vegetales", code: "CODIGO_DUPLICADO" },
      { type: "body", metatype: CreateCategoryDto },
    )).rejects.toThrow();
  });

  it("permite editar la etiqueta, limpiar la descripción y cambiar la activación", async () => {
    const input = plainToInstance(UpdateCategoryDto, {
      name: "  Contenedor desbordado ",
      description: " ",
      active: false,
    });

    await expect(validate(input)).resolves.toHaveLength(0);
    expect(input).toEqual({ name: "Contenedor desbordado", description: null, active: false });
  });
});
