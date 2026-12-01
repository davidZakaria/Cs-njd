const LOCAL_DB_HOST =
  /(^|@)(localhost|127\.0\.0\.1)(:\d+)?\//i;

export function assertLocalWalkthroughDatabase(): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Walkthrough scripts refuse to run when NODE_ENV=production."
    );
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl || !LOCAL_DB_HOST.test(databaseUrl)) {
    throw new Error(
      `Walkthrough scripts require DATABASE_URL to target localhost or 127.0.0.1 (got: ${
        databaseUrl ? "non-local host" : "unset"
      }).`
    );
  }
}