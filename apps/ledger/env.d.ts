declare global {
  interface Env {
    TURSO_DATABASE_URL: string;
    TURSO_AUTH_TOKEN?: string;
    BETTER_AUTH_SECRET: string;
    BETTER_AUTH_URL: string;
    GOOGLE_CLIENT_ID: string;
    GOOGLE_CLIENT_SECRET: string;
    ENFORCE_ACCESS?: string;
    ACCESS_TEAM_DOMAIN?: string;
    ACCESS_AUD?: string;
    LEDGER_ENCRYPTION_KEY: string;
    MONZO_SHEET_ID?: string;
    GOOGLE_SERVICE_ACCOUNT_JSON?: string;
  }
}

export {};
