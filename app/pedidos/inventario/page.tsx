import type { Metadata } from "next";
import { SectionTitle } from "@/components/UI";
import {
  InventoryOrderForm,
  type InventoryOrderInitialSelection,
} from "@/components/forms";

export const metadata: Metadata = {
  title: "Pedido Inventario Profesional | Bordando con Fru",
  description:
    "Formulario para adquirir Inventario Profesional o añadir módulos a una licencia existente.",
  robots: {
    index: false,
    follow: false,
  },
};

type PedidoInventarioPageProps = {
  searchParams?: {
    opcion?: string | string[];
  };
};

function getInitialSelection(
  option: string | string[] | undefined,
): InventoryOrderInitialSelection | undefined {
  const value = Array.isArray(option) ? option[0] : option;

  if (value === "base") return "base";
  if (value === "completa") return "complete";
  return undefined;
}

export default function PedidoInventarioPage({
  searchParams,
}: PedidoInventarioPageProps) {
  const initialSelection = getInitialSelection(searchParams?.opcion);

  return (
    <main>
      <section className="section">
        <div className="container">
          <SectionTitle
            eyebrow="Formulario de pedido"
            title="Pedir Inventario Profesional"
            description="Completa el formulario con el email que utilizarás para gestionar tu compra y acceder a tus recursos en la zona privada. Tras comprobar el pago, se preparará la información necesaria para activar tu licencia de Inventario Profesional."
          />

          <InventoryOrderForm
            key={initialSelection ?? "neutral"}
            initialSelection={initialSelection}
          />
        </div>
      </section>
    </main>
  );
}
