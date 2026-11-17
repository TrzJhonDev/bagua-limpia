import { createHash, createHmac, randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { argon2id, hash, verify } from "argon2";

@Injectable()
export class AuthCryptoService {
  private readonly hmacSecret: string;
  private readonly argonOptions = {
    type: argon2id as 2,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  };
  private readonly dummyHash: Promise<string>;

  constructor(config: ConfigService) {
    this.hmacSecret = config.getOrThrow<string>("AUTH_HMAC_SECRET");
    this.dummyHash = hash(randomBytes(32), this.argonOptions);
  }

  protectIdentifier(value: string) {
    return createHmac("sha256", this.hmacSecret).update(value).digest("hex");
  }

  protectIdempotencyKey(value: string) {
    return createHmac("sha256", this.hmacSecret)
      .update("incident-idempotency-key:")
      .update(value)
      .digest("hex");
  }

  // Huella del código de activación del personal: en la base solo se guarda esto, nunca el código.
  protectActivationCode(code: string) {
    return createHmac("sha256", this.hmacSecret).update("worker-activation:").update(code).digest("hex");
  }

  // Huella del código de restablecimiento de PIN (dominio distinto al de activación del personal).
  protectPinResetCode(code: string) {
    return createHmac("sha256", this.hmacSecret).update("citizen-pin-reset:").update(code).digest("hex");
  }

  hashToken(token: string) {
    return createHash("sha256").update(token).digest("hex");
  }

  createToken() {
    return randomBytes(32).toString("base64url");
  }

  hashPassword(password: string) {
    return hash(password, this.argonOptions);
  }

  // El PIN solo tiene un millón de combinaciones. Antes de Argon2id se mezcla con el DNI y con un secreto
  // del servidor (HMAC): una base de datos filtrada sin ese secreto no permite adivinarlo por fuerza bruta,
  // y el mismo PIN produce un resultado distinto para cada DNI.
  private pinMaterial(dni: string, pin: string) {
    return createHmac("sha256", this.hmacSecret).update("citizen-pin:").update(dni).update(":").update(pin).digest("hex");
  }

  hashPin(dni: string, pin: string) {
    return hash(this.pinMaterial(dni, pin), this.argonOptions);
  }

  verifyPin(pinHash: string | null | undefined, dni: string, pin: string) {
    return this.verifyPassword(pinHash ?? undefined, this.pinMaterial(dni, pin));
  }

  verifyPassword(passwordHash: string | undefined, password: string) {
    return passwordHash
      ? verify(passwordHash, password)
      : this.dummyHash.then((dummy) => verify(dummy, password));
  }
}
