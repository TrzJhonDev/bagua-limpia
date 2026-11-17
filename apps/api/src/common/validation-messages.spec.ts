import { ValidationPipe } from "@nestjs/common";
import { CreateIncidentDto } from "../incidents/dto/create-incident.dto";
import { RecordInterventionDto, UpdateIncidentStatusDto } from "../incidents/dto/manage-incident.dto";
import { spanishValidationException, translateValidationMessage } from "./validation-messages";

const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, exceptionFactory: spanishValidationException });

async function messagesFor(type: new () => object, value: unknown) {
  try {
    await pipe.transform(value, { type: "body", metatype: type });
  } catch (error) {
    return (error as { getResponse: () => { message: string[] } }).getResponse().message;
  }
  return [];
}

describe("mensajes de validación en español", () => {
  it("traduce los mensajes predeterminados de class-validator", () => {
    expect(translateValidationMessage("description", "description must be longer than or equal to 10 characters")).toBe("La descripción debe tener al menos 10 caracteres.");
    expect(translateValidationMessage("description", "description must be shorter than or equal to 2000 characters")).toBe("La descripción no puede superar los 2000 caracteres.");
    expect(translateValidationMessage("categoryId", "categoryId must be a UUID")).toBe("La categoría no es válida.");
    expect(translateValidationMessage("latitude", "latitude must not be greater than 90")).toBe("La latitud no puede ser mayor que 90.");
    expect(translateValidationMessage("campoRaro", "campoRaro must be a string")).toBe("El campo «campoRaro» debe ser texto.");
  });

  it("concuerda el género y el número del campo", () => {
    expect(translateValidationMessage("dni", "dni must be a UUID")).toBe("El DNI no es válido.");
    expect(translateValidationMessage("statuses", "statuses must be an array")).toBe("Los estados deben ser una lista.");
    expect(translateValidationMessage("description", "description should not be empty")).toBe("La descripción es obligatoria.");
    expect(translateValidationMessage("performedAt", "performedAt must be a valid ISO 8601 date string")).toBe("La fecha de la atención no es una fecha válida.");
  });

  it("deja intactos los mensajes que ya estaban en español", () => {
    expect(translateValidationMessage("dni", "El DNI debe contener exactamente 8 dígitos.")).toBe("El DNI debe contener exactamente 8 dígitos.");
  });

  it("una descripción corta responde en español, no en inglés", async () => {
    const messages = await messagesFor(CreateIncidentDto, {
      categoryId: "c7afc370-3ea4-4909-b2f6-d0d52ab2f61a",
      description: "corta",
      location: { latitude: -5.637, longitude: -78.531 },
    });
    expect(messages).toEqual(["La descripción debe tener al menos 10 caracteres."]);
  });

  it("un mensaje solo con espacios en el cambio de estado pide el texto en español", async () => {
    const messages = await messagesFor(UpdateIncidentStatusDto, { status: "VERIFIED", publicObservation: "    " });
    expect(messages).toEqual(["El mensaje para el ciudadano debe tener al menos 3 caracteres."]);
  });

  it("un campo no declarado se rechaza con un mensaje claro", async () => {
    const messages = await messagesFor(RecordInterventionDto, { action: "Barrido de la vereda", result: "COMPLETED", extra: 1 });
    expect(messages).toEqual(["No se admite el campo «extra»."]);
  });

  it("un resultado desconocido y varios errores juntos se traducen sin repetirse", async () => {
    const messages = await messagesFor(RecordInterventionDto, { action: "x", result: "NADA" });
    expect(messages).toEqual(["La acción realizada debe tener al menos 5 caracteres.", "El resultado no tiene un valor permitido."]);
  });
});
