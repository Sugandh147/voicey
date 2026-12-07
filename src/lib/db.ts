// PostgreSQL + Prisma client singleton (reused across Next.js hot reloads in development).
import { PrismaClient } from '@/generated/prisma';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';

const rawConnectionString = process.env.DATABASE_URL || '';
const connectionString = rawConnectionString.replace(/([?&]sslmode=)require\b/i, '$1verify-full');
const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);

const globalForPrisma = global as unknown as { prisma: PrismaClient };

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    adapter,
    log: ['error', 'warn'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
