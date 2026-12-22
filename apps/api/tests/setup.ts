process.env.NODE_ENV = "test";
process.env.API_PORT = "4000";
process.env.WEB_ORIGIN = "http://localhost:5175";
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ||
  "postgresql://magicportfolio_dev:magicportfolio_local_dev@localhost:55432/magicportfolio_test?schema=public";
process.env.CSRF_SECRET =
  "test-only-csrf-secret-with-at-least-thirty-two-characters";

const parsedDbUrl = new URL(process.env.DATABASE_URL);
const dbName = parsedDbUrl.pathname.replace(/^\//, "");
if (dbName !== "magicportfolio_test") {
  throw new Error(
    `Unsafe test DATABASE_URL "${dbName}". Integration tests must only run against "magicportfolio_test".`
  );
}
