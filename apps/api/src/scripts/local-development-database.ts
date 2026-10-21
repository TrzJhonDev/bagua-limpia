const LOCAL_DATABASE_HOST = "localhost";
const LOCAL_DATABASE_PORT = "3306";
const LOCAL_DATABASE_NAME = "bagua_limpia_dev";

export function assertLocalDevelopmentDatabase(
  nodeEnvironment: string | undefined,
  connectionString: string,
) {
  if (nodeEnvironment !== "development") {
    throw new Error("La cuenta sintética solo puede prepararse con NODE_ENV=development.");
  }

  let target: URL;
  try {
    target = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL no es una URL MySQL válida.");
  }

  const databaseName = target.pathname.replace(/^\//, "");
  if (
    target.protocol !== "mysql:" ||
    target.hostname !== LOCAL_DATABASE_HOST ||
    target.port !== LOCAL_DATABASE_PORT ||
    databaseName !== LOCAL_DATABASE_NAME
  ) {
    throw new Error(
      "La cuenta sintética solo puede prepararse en localhost:3306/bagua_limpia_dev.",
    );
  }
}
