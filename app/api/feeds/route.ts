import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Parser from "rss-parser";

const parser = new Parser();

export async function POST(req: Request) {
  const session = await auth();

  if (!session?.user) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  try {
    const { url } = await req.json();

    // Validate that URL is provided
    if (!url || typeof url !== "string" || url.trim() === "") {
      return new NextResponse("URL is required", { status: 400 });
    }

    // Validate that URL is a valid http/https URL
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
      if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
        return new NextResponse("URL must use http or https protocol", {
          status: 400,
        });
      }
    } catch (error) {
      return new NextResponse("Invalid URL format", { status: 400 });
    }

    // Parse the RSS feed with error handling
    let feed;
    try {
      feed = await parser.parseURL(url);
    } catch (error) {
      console.error("Failed to parse RSS feed:", error);
      return new NextResponse("Failed to parse RSS feed. Please check the URL is a valid RSS/Atom feed.", {
        status: 400,
      });
    }

    // Check that feed.items exists before mapping
    if (!feed.items || !Array.isArray(feed.items)) {
      return new NextResponse("Invalid feed format: no items found", {
        status: 400,
      });
    }

    const newFeed = await prisma.feed.create({
      data: {
        title: feed.title || "Untitled Feed",
        url,
        userId: session.user.id,
        articles: {
          create: feed.items.map((item) => ({
            title: item.title || "Untitled",
            content: item.content || item.contentSnippet || "",
            url: item.link || "",
            publishedAt: item.pubDate ? new Date(item.pubDate) : new Date(),
          })),
        },
      },
    });

    return NextResponse.json(newFeed);
  } catch (error) {
    console.error("Failed to add feed:", error);
    return new NextResponse("Failed to add feed", { status: 500 });
  }
}

export async function GET() {
  const session = await auth();

  if (!session?.user) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  try {
    const feeds = await prisma.feed.findMany({
      where: {
        userId: session.user.id,
      },
      include: {
        _count: {
          select: {
            articles: true,
          },
        },
      },
    });

    return NextResponse.json(feeds);
  } catch (error) {
    console.error("Failed to fetch feeds:", error);
    return new NextResponse("Failed to fetch feeds", { status: 500 });
  }
}