import { z } from "zod";

const envSchema = z.object({
  TURSO_DATABASE_URL: z.string().min(1),
  TURSO_AUTH_TOKEN: z.string().optional(),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url(),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  /** YouTube Data API v3 key; YouTube recipe links can't be imported without it. */
  YOUTUBE_API_KEY: z.string().optional(),
});

export type PantriEnv = z.infer<typeof envSchema>;

export function parsePantriEnv(raw: unknown): PantriEnv {
  return envSchema.parse(raw);
}
