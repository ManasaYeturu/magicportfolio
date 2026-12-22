import { prisma } from "../../src/db/prisma.js";

const EXPECTED_TEST_DB = "magicportfolio_test";

export async function assertIsolatedTestDatabase(): Promise<void> {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("Test database cleanup refused outside NODE_ENV=test.");
  }

  const parsed = new URL(process.env.DATABASE_URL ?? "");
  const envDbName = parsed.pathname.replace(/^\//, "");
  if (envDbName !== EXPECTED_TEST_DB) {
    throw new Error(
      `Refusing test cleanup: DATABASE_URL points to "${envDbName}", expected "${EXPECTED_TEST_DB}".`
    );
  }

  const rows = await prisma.$queryRaw<Array<{ db: string }>>`
    SELECT current_database() AS db
  `;
  const activeDb = rows[0]?.db;
  if (activeDb !== EXPECTED_TEST_DB) {
    throw new Error(
      `Refusing test cleanup: active PostgreSQL database is "${activeDb}", expected "${EXPECTED_TEST_DB}".`
    );
  }
}

export async function resetTestDatabase(): Promise<void> {
  await assertIsolatedTestDatabase();
  await prisma.exportJob.deleteMany();
  await prisma.contentSuggestion.deleteMany();
  await prisma.asset.deleteMany();
  await prisma.importJob.deleteMany();
  await prisma.portfolioSection.deleteMany();
  await prisma.portfolio.deleteMany();
  await prisma.portfolioTemplate.deleteMany();
  await prisma.authToken.deleteMany();
  await prisma.session.deleteMany();
  await prisma.user.deleteMany();
}
