import { PrismaPg } from '@prisma/adapter-pg';
import 'dotenv/config';

/**
 * Database adapter for the seed scripts. A remote database (Railway proxy)
 * can take more than the default 1 s to accept a connection, especially when
 * it wakes up: the timeouts are raised to 15 s.
 */
export function seedAdapter() {
  return new PrismaPg({
    connectionString: process.env.DATABASE_URL!,
    connectionTimeoutMillis: 15_000,
    max: 5,
  });
}
