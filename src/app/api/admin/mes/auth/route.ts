import { NextResponse } from "next/server";
import { z } from "zod";
import {
  MES_SESSION_COOKIE,
  createSignedSessionToken,
  extractSessionFromRequest,
  verifyAdminPin,
} from "@/lib/auth/mes-session";

const loginSchema = z.object({
  pin: z.string().trim().min(4).max(32),
  operatorName: z.string().trim().min(2).max(60).optional(),
});

export async function GET(request: Request) {
  const session = extractSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }
  return NextResponse.json(
    {
      authenticated: true,
      operatorName: session.operatorName,
      role: session.role,
    },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "INVALID_CREDENTIALS_PAYLOAD" },
        { status: 400 }
      );
    }

    if (!verifyAdminPin(parsed.data.pin)) {
      return NextResponse.json(
        { ok: false, error: "INVALID_PIN" },
        { status: 401 }
      );
    }

    const operatorName = parsed.data.operatorName ?? "م. راشد القحطاني";
    const token = createSignedSessionToken(operatorName);

    const response = NextResponse.json(
      {
        ok: true,
        authenticated: true,
        operatorName,
      },
      { status: 200 }
    );

    response.cookies.set({
      name: MES_SESSION_COOKIE,
      value: token,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production" && process.env.HTTPS === "true",
      path: "/",
      maxAge: 60 * 60 * 12,
    });

    return response;
  } catch {
    return NextResponse.json(
      { ok: false, error: "MALFORMED_JSON_BODY" },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true, authenticated: false });
  response.cookies.set({
    name: MES_SESSION_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
