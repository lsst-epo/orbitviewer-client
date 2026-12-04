import { NextRequest, NextResponse } from "next/server";
import { getSolarElement } from "@/lib/api/hasura";
import {
  categoryFromTypeCodes,
  fromHasuraElements,
} from "@/lib/solar/elements";

/** Packed or unpacked designations: also keeps `_ilike` wildcards out. */
const DESIGNATION = /^[A-Za-z0-9 ]{2,32}$/;

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const id = (await params).id.trim();

  if (!DESIGNATION.test(id)) {
    return NextResponse.json({ message: "Not a designation" }, { status: 400 });
  }

  try {
    const row = await getSolarElement(id);

    if (!row) {
      return NextResponse.json({ message: "Not found" }, { status: 404 });
    }

    return NextResponse.json(
      {
        result: fromHasuraElements(
          row,
          categoryFromTypeCodes(row.object_type) ?? undefined
        ),
      },
      { headers: { "Cache-Control": "public, max-age=3600" } }
    );
  } catch (cause) {
    console.error("Object lookup failed", cause);
    return NextResponse.json(
      { message: "Lookup is unavailable" },
      { status: 502 }
    );
  }
}
