import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// Scoring weights
const WEIGHTS = {
  VOTE: 10,       // Base score for votes (multiplied by vote value)
  VIEW: 1,        // Opening the article
  SCROLL: 0.1,    // Per percentage scrolled
  READ_TIME: 0.05 // Per second spent reading
};

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  try {
    const { articleId, interaction, value } = await req.json();

    // Validate required parameters
    if (!articleId) {
      return new NextResponse("Missing articleId", { status: 400 });
    }

    if (!interaction) {
      return new NextResponse("Missing interaction", { status: 400 });
    }

    // Validate interaction type
    const validInteractions = ['vote', 'view', 'scroll', 'readTime'];
    if (!validInteractions.includes(interaction)) {
      return new NextResponse(
        `Invalid interaction type. Must be one of: ${validInteractions.join(', ')}`,
        { status: 400 }
      );
    }

    // Validate value for interactions that require it
    const interactionsRequiringValue = ['vote', 'scroll', 'readTime'];
    if (interactionsRequiringValue.includes(interaction)) {
      if (value === undefined || value === null) {
        return new NextResponse(`Missing value for ${interaction} interaction`, { status: 400 });
      }

      if (typeof value !== 'number' || isNaN(value)) {
        return new NextResponse("Value must be a valid number", { status: 400 });
      }
    }

    let scoreIncrement = 0;

    switch (interaction) {
      case 'vote':
        scoreIncrement = WEIGHTS.VOTE * value; // value: 1 or -1
        break;
      case 'view':
        scoreIncrement = WEIGHTS.VIEW;
        break;
      case 'scroll':
        scoreIncrement = WEIGHTS.SCROLL * value; // value: percentage scrolled
        break;
      case 'readTime':
        scoreIncrement = WEIGHTS.READ_TIME * value; // value: seconds spent
        break;
      default:
        return new NextResponse(
          `Invalid interaction type. Must be one of: ${validInteractions.join(', ')}`,
          { status: 400 }
        );
    }

    const articleScore = await prisma.articleScore.upsert({
      where: {
        userId_articleId: {
          userId: session.user.id,
          articleId,
        },
      },
      update: {
        score: {
          increment: scoreIncrement,
        },
        updatedAt: new Date(),
      },
      create: {
        userId: session.user.id,
        articleId,
        score: scoreIncrement,
      },
    });

    return NextResponse.json(articleScore);
  } catch (error) {
    console.error("Failed to update article score:", error);
    return new NextResponse("Failed to update article score", { status: 500 });
  }
}