import { NextResponse } from "next/server";

import {
  createReadingProgressSession,
  readingProgressSessionClearCookieOptions,
  readingProgressSessionCookieOptions,
  READING_PROGRESS_SESSION_COOKIE,
  ReadingProgressAuthConfigurationError,
  requestHasValidReadingProgressSession,
  verifyReadingProgressPassword,
} from "@/lib/reading-progress-auth";

function configurationError() {
  return NextResponse.json(
    { ok: false, authenticated: false, error: "Falta configuración del acceso privado." },
    { status: 503 },
  );
}

export async function GET(request: Request) {
  try {
    return NextResponse.json({
      ok: true,
      authenticated: requestHasValidReadingProgressSession(request),
    });
  } catch (error) {
    if (error instanceof ReadingProgressAuthConfigurationError) return configurationError();
    return NextResponse.json(
      { ok: false, authenticated: false, error: "No se pudo comprobar el acceso." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const submittedPassword = String(body.password || "").trim();

    if (!submittedPassword) {
      return NextResponse.json(
        { ok: false, error: "Introduce la clave de acceso." },
        { status: 400 }
      );
    }

    if (!verifyReadingProgressPassword(submittedPassword)) {
      return NextResponse.json(
        { ok: false, error: "Clave incorrecta." },
        { status: 401 }
      );
    }

    const response = NextResponse.json({ ok: true, authenticated: true });
    response.cookies.set(
      READING_PROGRESS_SESSION_COOKIE,
      createReadingProgressSession(),
      readingProgressSessionCookieOptions(),
    );
    return response;
  } catch (error) {
    if (error instanceof ReadingProgressAuthConfigurationError) return configurationError();
    return NextResponse.json(
      { ok: false, error: "Error interno al comprobar la clave." },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true, authenticated: false });
  response.cookies.set(
    READING_PROGRESS_SESSION_COOKIE,
    "",
    readingProgressSessionClearCookieOptions(),
  );
  return response;
}
