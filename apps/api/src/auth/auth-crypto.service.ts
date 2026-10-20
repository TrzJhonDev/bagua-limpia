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

  hashToken(token: string) {
    return createHash("sha256").update(token).digest("hex");
  }

  createToken() {
    return randomBytes(32).toString("base64url");
  }

  hashPassword(password: string) {
    return hash(password, this.argonOptions);
  }

  verifyPassword(passwordHash: string | undefined, password: string) {
    return passwordHash
      ? verify(passwordHash, password)
      : this.dummyHash.then((dummy) => verify(dummy, password));
  }
}
