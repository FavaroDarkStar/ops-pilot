import { Sequelize } from "sequelize";

import { ConfigError } from "../domain/errors.js";

let instance: Sequelize | undefined;

export function getSequelize(): Sequelize {
  if (instance) {
    return instance;
  }

  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new ConfigError("DATABASE_URL environment variable is required");
  }

  instance = new Sequelize(url, {
    dialect: "postgres",
    logging: false,
  });
  return instance;
}
