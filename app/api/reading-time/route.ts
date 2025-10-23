import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  const session = await auth();

  if (!session?.user) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  try {
    const { articleId, duration } = await req.json();

    // Validate input
    if (!articleId) {
      return new NextResponse("Article ID is required", { status: 400 });
    }

    if (duration === undefined || duration === null) {
      return new NextResponse("Duration is required", { status: 400 });
    }

    if (typeof duration !== "number" || duration <= 0) {
      return new NextResponse("Duration must be a positive number", { status: 400 });
    }

    // Check if article exists and belongs to a feed owned by the user
    const article = await prisma.article.findUnique({
      where: { id: articleId },
      include: { feed: true },
    });

    if (!article) {
      return new NextResponse("Article not found", { status: 404 });
    }

    if (article.feed.userId !== session.user.id) {
      return new NextResponse("Unauthorized to record time for this article", { status: 403 });
    }

    const readingTime = await prisma.readingTime.create({
      data: {
        userId: session.user.id,
        articleId,
        duration,
      },
    });

    return NextResponse.json(readingTime);
  } catch (error) {
    console.error("Failed to record reading time:", error);
    return new NextResponse("Failed to record reading time", { status: 500 });
  }
}