import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { referralClicks, referrals, users } from "@/db/schema";
import { handle, ok, requireUser } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const [{ clicks }] = await db
      .select({ clicks: sql<number>`count(*)::int` })
      .from(referralClicks)
      .where(eq(referralClicks.code, user.referralCode));
    const invited = await db
      .select({ id: referrals.id, status: referrals.status, rewardPoints: referrals.rewardPoints, createdAt: referrals.createdAt })
      .from(referrals)
      .where(eq(referrals.referrerId, user.id))
      .orderBy(desc(referrals.createdAt))
      .limit(50);
    const [{ totalRewards }] = await db
      .select({ totalRewards: sql<number>`coalesce(sum(${referrals.rewardPoints}),0)::int` })
      .from(referrals)
      .where(eq(referrals.referrerId, user.id));
    return ok({
      code: user.referralCode,
      clicks: Number(clicks),
      registrations: invited.length,
      completed: invited.filter((i) => i.status === "completed").length,
      rewardPoints: Number(totalRewards),
      note: "На первом этапе вознаграждения начисляются тестовыми баллами LumoGo, а не деньгами.",
      invited: invited.map((i) => ({ ...i, createdAt: i.createdAt.toISOString() })),
    });
  });
}
