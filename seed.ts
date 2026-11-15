/** Run with: npx tsx seed.ts (requires DATABASE_URL in the environment or .env). */
import "dotenv/config";
import { hash } from "bcryptjs";
import { createUser, getUserByEmail } from "./lib/db";

async function main() {
  const email = "admin1@gmail.com";
  const existingUser = await getUserByEmail(email);

  if (existingUser) {
    if (existingUser.role !== "ADMIN") {
      throw new Error(`${email} already exists with role ${existingUser.role}.`);
    }
    console.log(`Admin ${email} already exists; no changes made.`);
    return;
  }

  await createUser({
    email,
    password_hash: await hash("123456", 12),
    name: "Admin",
    role: "ADMIN",
  });

  console.log(`Created admin account: ${email}`);
}

main().catch((error: unknown) => {
  console.error("Failed to seed admin account:", error);
  process.exitCode = 1;
});
