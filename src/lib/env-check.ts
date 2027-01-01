import { checkAuthEnvConfigured } from "./auth";

export type AppEnvStatus = {
  dbConfigured: boolean;
  directDbConfigured: boolean;
  authConfigured: boolean;
  missingVars: string[];
};

export function getAppEnvStatus(): AppEnvStatus {
  const missingVars: string[] = [];
  const dbConfigured = Boolean(process.env.DATABASE_URL?.trim());
  const directDbConfigured = Boolean(process.env.DIRECT_URL?.trim());
  if (!dbConfigured) missingVars.push("DATABASE_URL");
  if (!directDbConfigured) missingVars.push("DIRECT_URL");

  const auth = checkAuthEnvConfigured();
  if (!auth.ok) {
    missingVars.push(...auth.missing);
  }

  return {
    dbConfigured,
    directDbConfigured,
    authConfigured: auth.ok,
    missingVars,
  };
}
