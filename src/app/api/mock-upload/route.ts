/**
 * Local fallback upload handler used when Cloudflare R2 is not configured.
 * Saves uploaded/recorded voice cloning samples under public/demo-voices/.
 */
import { NextResponse, NextRequest } from "next/server";
import { auth } from "@clerk/nextjs/server";
import fs from "fs";
import path from "path";

export async function PUT(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const key = new URL(req.url).searchParams.get("key");
  if (!key || key.includes("..") || path.isAbsolute(key)) {
    return NextResponse.json({ error: "Invalid upload key" }, { status: 400 });
  }

  try {
    const baseDir = path.resolve(process.cwd(), "public", "demo-voices");
    const targetPath = path.resolve(baseDir, key);
    if (!targetPath.startsWith(baseDir + path.sep)) {
      return NextResponse.json({ error: "Invalid upload path" }, { status: 400 });
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    const buffer = Buffer.from(await req.arrayBuffer());
    fs.writeFileSync(targetPath, buffer);

    return new NextResponse(null, { status: 200 });
  } catch (err) {
    console.error("Error saving mock voice file:", err);
    return NextResponse.json({ error: "Failed to save voice sample" }, { status: 500 });
  }
}
