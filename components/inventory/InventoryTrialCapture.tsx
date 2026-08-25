"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { getBrowserInventoryAttribution } from "@/lib/inventory-attribution";
import type { InventoryTrialSource } from "@/lib/inventory-trial";
import { useInventoryLaunchPhase } from "./useInventoryLaunchPhase";
import styles from "@/app/inventario-profesional/page.module.css";

type SubmissionState =
  | { status: "idle" }
  | { status: "submitting" }
  | { status: "error"; message: string }
  | { status: "success"; message: string; reference: string | null };

export function InventoryTrialCapture({
  initialSource,
}: {
  initialSource: InventoryTrialSource;
}) {
  const source = useInventoryLaunchPhase(initialSource);
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [consentMarketing, setConsentMarketing] = useState(false);
  const [submission, setSubmission] = useState<SubmissionState>({
    status: "idle",
  });

  const isWaitlist = source === "inventory_trial_waitlist";
  const isBusy = submission.status === "submitting";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy) return;

    setSubmission({ status: "submitting" });

    try {
      const attribution = getBrowserInventoryAttribution();
      const response = await fetch("/api/inventory-trial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          website,
          consent_marketing: consentMarketing,
          attribution,
          page_url: window.location.href,
        }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        reference?: string | null;
        source?: InventoryTrialSource;
      };

      if (!response.ok || !result.ok) {
        throw new Error(
          result.error || "No he podido registrar la solicitud. Inténtalo de nuevo.",
        );
      }

      const persistedSource = result.source ?? source;
      setSubmission({
        status: "success",
        reference: result.reference ?? null,
        message:
          persistedSource === "inventory_trial_waitlist"
            ? "Tu email ha quedado registrado. Te avisaré el 1 de septiembre para que puedas solicitar la prueba."
            : "Tu solicitud ha quedado registrada para su gestión manual.",
      });
    } catch (error) {
      setSubmission({
        status: "error",
        message:
          error instanceof Error
            ? error.message
            : "No he podido registrar la solicitud. Inténtalo de nuevo.",
      });
    }
  }

  return (
    <section id="prueba-inventario" className={styles.captureSection}>
      <div className={styles.captureCopy} aria-live="polite">
        <p className={styles.eyebrow}>Prueba gratuita</p>
        <h2>
          {isWaitlist
            ? "¿Quieres probarlo cuando esté disponible?"
            : "¿Tienes dudas? Pruébalo durante 24 horas"}
        </h2>
        {isWaitlist ? (
          <>
            <p>
              Déjame tu email y te avisaré el 1 de septiembre para que puedas
              solicitar tu prueba gratuita de Inventario Profesional durante 24
              horas.
            </p>
            <p className={styles.phaseNote}>
              Tus 24 horas empezarán cuando accedas por primera vez a Inventario
              Profesional, no cuando solicites la prueba.
            </p>
          </>
        ) : (
          <>
            <p>
              Prueba Inventario Profesional completo antes de decidir si quieres
              comprarlo.
            </p>
            <p className={styles.phaseNote}>
              Tus 24 horas empiezan cuando accedas por primera vez. Al comenzar
              la prueba, la aplicación te mostrará la fecha y hora exactas en las
              que finalizará.
            </p>
          </>
        )}
      </div>

      <form className={styles.captureForm} onSubmit={handleSubmit} noValidate={false}>
        <div className={styles.field}>
          <label htmlFor="inventory-trial-email">Email</label>
          <input
            id="inventory-trial-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={email}
            disabled={isBusy || submission.status === "success"}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="tuemail@ejemplo.com"
          />
        </div>

        <div className={styles.honeypot} aria-hidden="true">
          <label htmlFor="inventory-trial-website">No rellenar este campo</label>
          <input
            id="inventory-trial-website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </div>

        <label className={styles.checkbox}>
          <input
            type="checkbox"
            checked={consentMarketing}
            disabled={isBusy || submission.status === "success"}
            onChange={(event) => setConsentMarketing(event.target.checked)}
          />
          <span>
            Quiero recibir también novedades, recursos y actualizaciones de
            Bordando con Fru.
          </span>
        </label>

        <p className={styles.privacyNotice}>
          Usaremos tu email para gestionar el aviso o la solicitud de prueba y
          los parámetros de procedencia para conocer cómo llegaste. La solicitud
          no te suscribe automáticamente a la newsletter. Consulta la{" "}
          <Link href="/politica-privacidad">Política de privacidad</Link>.
        </p>

        {submission.status === "success" ? (
          <div className={styles.successMessage} role="status">
            <strong>Solicitud registrada</strong>
            <span>{submission.message}</span>
            {submission.reference ? (
              <span>Referencia: {submission.reference}</span>
            ) : null}
          </div>
        ) : (
          <button className="btn-primary" type="submit" disabled={isBusy}>
            {isBusy
              ? "Enviando…"
              : isWaitlist
                ? "Quiero probarlo"
                : "Solicitar prueba gratuita"}
          </button>
        )}

        {submission.status === "error" ? (
          <p className={styles.errorMessage} role="alert">
            {submission.message}
          </p>
        ) : null}
      </form>
    </section>
  );
}
