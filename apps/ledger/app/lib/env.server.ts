import { z } from "zod";

const envSchema = z.object({
  TURSO_DATABASE_URL: z.string().min(1),
  TURSO_AUTH_TOKEN: z.string().optional(),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url(),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  /** "true" on deployed Workers: every request must carry a valid Access token. */
  ENFORCE_ACCESS: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  ACCESS_TEAM_DOMAIN: z.string().optional(),
  ACCESS_AUD: z.string().optional(),
});

export type LedgerEnv = z.infer<typeof envSchema>;

export function parseLedgerEnv(raw: unknown): LedgerEnv {
  return envSchema.parse(raw);
}
