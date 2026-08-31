import { NextResponse } from "next/server";

import {
  ReadingProgressAuthConfigurationError,
  requestHasValidReadingProgressSession,
} from "@/lib/reading-progress-auth";
import {
  PersonalReadingProgressError,
  recordPersonalReadingProgress,
} from "@/lib/personal-reading-progress";

export const runtime = "nodejs";

type ReadingProgressPayload = {
  lectura_id?: string;
  pagina_actual?: number | string;
  porcentaje_actual?: number | string;
  estado?: string;
  nota?: string;
};

export async function POST(request: Request) {
  try {
    if (!requestHasValidReadingProgressSession(request)) {
      return NextResponse.json({ ok: false, error: "Acceso no autorizado." }, { status: 401 });
    }

    const body = (await request.json()) as ReadingProgressPayload;
    const result = await recordPersonalReadingProgress({
      publicReadingId: String(body.lectura_id ?? ""),
      pageValue: body.pagina_actual,
      percentageValue: body.porcentaje_actual,
      resultingState: body.estado,
      note: body.nota,
      idempotencyKey: request.headers.get("idempotency-key") ?? "",
    });

    return NextResponse.json({
      ok: true,
      reference: result.reference,
    });
  } catch (error) {
    if (error instanceof ReadingProgressAuthConfigurationError) {
      return NextResponse.json({ ok: false, error: "Falta configuración del acceso privado." }, { status: 503 });
    }
    if (error instanceof PersonalReadingProgressError) {
      const status = error.code === "not-found"
        ? 404
        : error.code === "conflict"
          ? 409
          : error.code === "invalid"
            ? 400
            : 503;
      return NextResponse.json({ ok: false, error: error.message }, { status });
    }
    return NextResponse.json({ ok: false, error: "Error interno al guardar el progreso." }, { status: 500 });
  }
}
