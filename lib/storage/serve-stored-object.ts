import { NextResponse } from "next/server";

import { readStoredObjectStream } from "@/lib/storage/object-store";

export type StoredObjectDisposition = "inline" | "attachment";

export async function serveStoredObjectResponse(
  relativePath: string,
  downloadFilename: string,
  fallbackContentType: string,
  options?: { disposition?: StoredObjectDisposition }
) {
  const disposition = options?.disposition ?? "inline";
  try {
    const { stream, contentType } = await readStoredObjectStream(relativePath);

    return new NextResponse(stream as unknown as BodyInit, {
      headers: {
        "Content-Type": contentType ?? fallbackContentType,
        "Content-Disposition": `${disposition}; filename="${encodeURIComponent(downloadFilename)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "File missing on server" }, { status: 404 });
  }
}
