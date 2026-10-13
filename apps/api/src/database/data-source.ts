import "reflect-metadata";
import { DataSource } from "typeorm";
import { validateEnvironment } from "../config/environment";
import { createDataSourceOptions, readDatabaseEnvironment } from "./database.options";

const validated = validateEnvironment(process.env);

export default new DataSource(createDataSourceOptions(readDatabaseEnvironment(validated)));
