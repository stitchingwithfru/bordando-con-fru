import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { sanitizeInventoryOrderAttribution } from "../../lib/inventory-order-attribution";
import {
  getInventoryTrialSource,
  INVENTORY_TRIAL_CUTOFF_MS,
} from "../../lib/inventory-trial";

test("la landing tiene una única H1, enlaces correctos y contenido esencial server-side", async () => {
  const source = await readFile("app/inventario-profesional/page.tsx", "utf8");
  assert.equal((source.match(/<h1(?:\s|>)/g) ?? []).length, 1);
  assert.match(source, /href="\/pedidos\/inventario"/);
  assert.match(source, /href="\/herramientas\/inventario"/);
  assert.match(source, /Mira cómo funciona/);
  assert.match(source, /¿Te resulta familiar\?/);
  assert.match(source, /Comprar es sencillo/);
  assert.match(source, /robots:\s*\{ index: false, follow: true \}/);
  assert.match(
    source,
    /canonical: "https:\/\/stitchingwithfru\.com\/inventario-profesional"/,
  );
  assert.doesNotMatch(source, /InventoryOrderForm/);

  const sitemap = await readFile("app/sitemap.ts", "utf8");
  assert.doesNotMatch(sitemap, /["']\/inventario-profesional["']/);
});

test("el vídeo reserva dimensiones y evita autoplay o carga anticipada", async () => {
  const source = await readFile("app/inventario-profesional/page.tsx", "utf8");
  assert.match(source, /<video[\s\S]*controls[\s\S]*playsInline[\s\S]*preload="none"/);
  assert.match(source, /width="720"/);
  assert.match(source, /height="1560"/);
  assert.doesNotMatch(source, /autoPlay/);
});

test("la metadata social de Inventario Profesional usa la imagen OG específica", async () => {
  const source = await readFile("app/inventario-profesional/page.tsx", "utf8");
  const imageUrl =
    "https://stitchingwithfru.com/images/inventario/inventario-profesional-og.jpg";

  assert.match(source, /openGraph:\s*\{[\s\S]*title: "Inventario Profesional"/);
  assert.equal(source.split(imageUrl).length - 1, 2);
  assert.match(source, /width: 1200/);
  assert.match(source, /height: 630/);
  assert.match(source, /card: "summary_large_image"/);
  assert.match(source, /robots:\s*\{ index: false, follow: true \}/);
  assert.match(
    source,
    /canonical: "https:\/\/stitchingwithfru\.com\/inventario-profesional"/,
  );

  const image = await readFile(
    "public/images/inventario/inventario-profesional-og.jpg",
  );
  assert.deepEqual([...image.subarray(0, 2)], [0xff, 0xd8]);
  assert.deepEqual([...image.subarray(-2)], [0xff, 0xd9]);
  assert.ok(image.byteLength < 500 * 1024);
});

test("la fase cambia en el instante Europe\/Madrid aprobado", () => {
  const cases = [
    ["2026-08-31T23:59:59.999+02:00", "inventory_trial_waitlist"],
    ["2026-09-01T00:00:00.000+02:00", "inventory_trial_request"],
    ["2026-09-01T00:00:00.001+02:00", "inventory_trial_request"],
  ] as const;

  for (const [instant, expected] of cases) {
    assert.equal(getInventoryTrialSource(Date.parse(instant)), expected);
  }
  assert.equal(Date.parse(cases[1][0]), INVENTORY_TRIAL_CUTOFF_MS);
});

test("la atribución de pedido acepta solo campos conocidos y es opcional", () => {
  assert.equal(sanitizeInventoryOrderAttribution(undefined), null);
  assert.equal(sanitizeInventoryOrderAttribution({}), null);
  assert.deepEqual(
    sanitizeInventoryOrderAttribution({
      utm_source: "instagram",
      landing: "/inventario-profesional",
      captured_at: "ignored",
    }),
    {
      utm_source: "instagram",
      utm_medium: "",
      utm_campaign: "",
      utm_content: "",
      ref: "",
      landing: "/inventario-profesional",
    },
  );
  assert.deepEqual(
    sanitizeInventoryOrderAttribution({
      utm_source: " newsletter\u0000 ",
      landing: "https://evil.invalid/inventario",
    }),
    {
      utm_source: "newsletter",
      utm_medium: "",
      utm_campaign: "",
      utm_content: "",
      ref: "",
      landing: "",
    },
  );
});

test("la captura y el pedido conectan la misma atribución first-touch", async () => {
  const formSource = await readFile("components/forms.tsx", "utf8");
  const orderRoute = await readFile("app/api/forms/route.ts", "utf8");
  const trialForm = await readFile(
    "components/inventory/InventoryTrialCapture.tsx",
    "utf8",
  );
  const detailedPage = await readFile(
    "app/herramientas/inventario/page.tsx",
    "utf8",
  );

  assert.match(formSource, /attribution: getBrowserInventoryAttribution\(\)/);
  assert.match(orderRoute, /sanitizeInventoryOrderAttribution\(data\.attribution\)/);
  assert.match(trialForm, /getBrowserInventoryAttribution\(\)/);
  assert.match(detailedPage, /<InventoryAttributionCapture \/>/);
  assert.doesNotMatch(trialForm, /FORMS_SHARED_SECRET/);
});
