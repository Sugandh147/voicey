import { auth, currentUser } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";

const ADMIN_EMAIL = "sugandhmahajan030@gmail.com";

/**
 * Builds the per-request tRPC context by verifying the Clerk session
 * and syncing the user record into PostgreSQL on first sign-in.
 */
export async function createContext() {
  const authSession = await auth();
  const clerkUserId = authSession.userId;

  let dbUser = null;

  if (clerkUserId) {
    dbUser = await prisma.user.findUnique({
      where: { clerkId: clerkUserId },
    });

    // First-time user: fetch profile from Clerk and create/link the DB record
    if (!dbUser) {
      try {
        const clerkUser = await currentUser();
        if (clerkUser) {
          const email =
            clerkUser.emailAddresses[0]?.emailAddress ||
            `user_${clerkUserId}@noemail.com`;
          const isAdmin = email === ADMIN_EMAIL;

          const existingByEmail = await prisma.user.findUnique({
            where: { email },
          });

          if (existingByEmail) {
            dbUser = await prisma.user.update({
              where: { id: existingByEmail.id },
              data: {
                clerkId: clerkUserId,
                plan: isAdmin ? "PRO" : existingByEmail.plan,
              },
            });
          } else {
            dbUser = await prisma.user.create({
              data: {
                clerkId: clerkUserId,
                email,
                plan: isAdmin ? "PRO" : "FREE",
                usageCount: 0,
              },
            });
          }
        }
      } catch (error) {
        console.error("Error auto-syncing Clerk user to database:", error);
      }
    } else if (dbUser.email === ADMIN_EMAIL && dbUser.plan !== "PRO") {
      dbUser = await prisma.user.update({
        where: { clerkId: clerkUserId },
        data: { plan: "PRO" },
      });
    }
  }

  return {
    userId: clerkUserId,
    dbUser,
    prisma,
  };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
