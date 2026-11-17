import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { spanishValidationException } from "./common/validation-messages";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  // Vercel (y otros alojamientos) indican el puerto con PORT; en local se usa API_PORT.
  const port = Number(process.env.PORT) || config.get<number>("API_PORT", 3001);
  const webOrigin = config.get<string>("WEB_ORIGIN", "http://localhost:3000");

  app.getHttpAdapter().getInstance().set("trust proxy", Number(config.get<string>("TRUST_PROXY_HOPS", "0")));
  app.use(helmet());
  app.use(cookieParser());
  app.setGlobalPrefix("api");
  app.enableCors({ origin: webOrigin, credentials: true });
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    // Mensajes de error de los formularios en español.
    exceptionFactory: spanishValidationException,
  }));

  await app.listen(port);
}

void bootstrap();
