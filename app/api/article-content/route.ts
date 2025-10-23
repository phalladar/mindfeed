import { NextResponse } from "next/server";
import { Readability } from "@mozilla/readability";
import { JSDOM } from "jsdom";
import { auth } from "@/lib/auth";

/**
 * Validates URL to prevent SSRF attacks
 * Blocks:
 * - Non-HTTP(S) protocols (file://, ftp://, etc.)
 * - localhost and loopback addresses
 * - Private IP ranges (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16)
 * - Link-local addresses (169.254.0.0/16)
 */
function isUrlSafe(urlString: string): { safe: boolean; error?: string } {
  try {
    const url = new URL(urlString);

    // Only allow HTTP and HTTPS protocols
    if (!["http:", "https:"].includes(url.protocol)) {
      return {
        safe: false,
        error: "Only HTTP and HTTPS protocols are allowed",
      };
    }

    const hostname = url.hostname.toLowerCase();

    // Block localhost variations
    if (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "0.0.0.0" ||
      hostname === "[::]" ||
      hostname === "[::1]" ||
      hostname.endsWith(".localhost")
    ) {
      return {
        safe: false,
        error: "Localhost addresses are not allowed",
      };
    }

    // Block private IP ranges
    // IPv4 private ranges: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16
    // Link-local: 169.254.0.0/16
    const ipv4Regex = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
    const ipv4Match = hostname.match(ipv4Regex);

    if (ipv4Match) {
      const [, a, b, c, d] = ipv4Match.map(Number);

      // Validate octets are in range
      if (a > 255 || b > 255 || c > 255 || d > 255) {
        return { safe: false, error: "Invalid IP address" };
      }

      // Block private ranges
      if (
        a === 10 || // 10.0.0.0/8
        (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12
        (a === 192 && b === 168) || // 192.168.0.0/16
        (a === 169 && b === 254) || // 169.254.0.0/16 (link-local)
        a === 127 || // 127.0.0.0/8 (loopback)
        a === 0 // 0.0.0.0/8
      ) {
        return {
          safe: false,
          error: "Private IP addresses are not allowed",
        };
      }
    }

    // Block IPv6 loopback and link-local
    if (hostname.startsWith("[")) {
      const ipv6 = hostname.slice(1, -1).toLowerCase();
      if (
        ipv6 === "::1" ||
        ipv6.startsWith("fe80:") ||
        ipv6.startsWith("fc00:") ||
        ipv6.startsWith("fd00:")
      ) {
        return {
          safe: false,
          error: "Private IPv6 addresses are not allowed",
        };
      }
    }

    return { safe: true };
  } catch (error) {
    return { safe: false, error: "Invalid URL format" };
  }
}

export async function GET(request: Request) {
  // Authentication check
  const session = await auth();

  if (!session?.user) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const url = searchParams.get("url");

  if (!url) {
    return new NextResponse("URL is required", { status: 400 });
  }

  // Validate URL to prevent SSRF
  const validation = isUrlSafe(url);
  if (!validation.safe) {
    return new NextResponse(validation.error || "Invalid URL", { status: 400 });
  }

  try {
    const response = await fetch(url);

    if (!response.ok) {
      return new NextResponse(
        `Failed to fetch URL: ${response.status} ${response.statusText}`,
        { status: response.status }
      );
    }

    const html = await response.text();

    const dom = new JSDOM(html);
    const reader = new Readability(dom.window.document);
    const article = reader.parse();

    return NextResponse.json({
      title: article?.title,
      content: article?.content,
      textContent: article?.textContent,
      length: article?.length,
      excerpt: article?.excerpt,
    });
  } catch (error) {
    console.error("Failed to fetch article:", error);
    return new NextResponse("Failed to fetch article content", { status: 500 });
  }
} 