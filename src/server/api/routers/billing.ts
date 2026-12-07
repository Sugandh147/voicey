import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../../trpc";
import { createPolarCheckoutSession } from "@/lib/polar";
import { prisma } from "@/lib/db";

export const billingRouter = router({
  // Create a hosted Polar checkout session when Polar billing env vars are configured.
  createCheckoutSession: protectedProcedure
    .input(
      z.object({
        successUrl: z.string().url(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const user = ctx.dbUser;
      const clerkUserId = ctx.userId;

      const priceId = process.env.POLAR_PRO_PRICE_ID;
      if (!priceId) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Polar Pro Price ID is not configured on the server.",
        });
      }

      try {
        const checkoutUrl = await createPolarCheckoutSession({
          priceId,
          successUrl: input.successUrl,
          customerEmail: user.email,
          clerkUserId,
        });

        return { checkoutUrl };
      } catch (error: unknown) {
        console.error("Error creating checkout session:", error);
        const message =
          error instanceof Error
            ? error.message
            : "Failed to create subscription checkout link.";
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message,
        });
      }
    }),

  // Return the user's current plan ("FREE" or "PRO"), usage count, and limits.
  getUserPlan: protectedProcedure.query(async ({ ctx }) => {
    const plan = ctx.dbUser.plan;
    return {
      plan,
      usageCount: ctx.dbUser.usageCount,
      usageLimit: plan === "PRO" ? null : 10,
      polarEnabled: !!process.env.POLAR_PRO_PRICE_ID && !!process.env.POLAR_ACCESS_TOKEN,
    };
  }),

  // Upgrade the authenticated user to the PRO plan immediately after payment confirmation.
  manualUpgradePro: protectedProcedure.mutation(async ({ ctx }) => {
    const updated = await prisma.user.update({
      where: { clerkId: ctx.userId },
      data: { plan: "PRO" },
    });
    return { plan: updated.plan };
  }),
});
