import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { readHomeView } from "@/lib/home-view";

/** What the app opens with for this login (Settings). */
export const homeViewOf = cache(async (userId: string) => readHomeView((await prisma.user.findUnique({ where: { id: userId }, select: { homeView: true } }))?.homeView));
