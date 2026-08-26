import type { Metadata } from "next";
import Link from "next/link";
import { InventoryAttributionCapture } from "@/components/inventory/InventoryAttributionCapture";
import { InventoryPhaseBadge } from "@/components/inventory/InventoryPhaseBadge";
import { InventoryTrialCapture } from "@/components/inventory/InventoryTrialCapture";
import { getInventoryTrialSource } from "@/lib/inventory-trial";
import styles from "./page.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Inventario Profesional para bordadoras | Bordando con Fru",
  description:
    "Controla tus hilos, su stock y ubicación, prepara compras y prueba Inventario Profesional completo durante 24 horas.",
  robots: { index: false, follow: true },
  alternates: {
    canonical: "https://stitchingwithfru.com/inventario-profesional",
  },
  openGraph: {
    title: "Inventario Profesional",
    description:
      "Descubre Inventario Profesional y prueba todas sus funciones durante 24 horas.",
    url: "https://stitchingwithfru.com/inventario-profesional",
    siteName: "Bordando con Fru",
    locale: "es_ES",
    type: "website",
    images: [
      {
        url: "https://stitchingwithfru.com/images/inventario/inventario-profesional-og.jpg",
        width: 1200,
        height: 630,
        alt: "Inventario Profesional con una vista real del inventario de hilos",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Inventario Profesional",
    description:
      "Descubre Inventario Profesional y prueba todas sus funciones durante 24 horas.",
    images: [
      "https://stitchingwithfru.com/images/inventario/inventario-profesional-og.jpg",
    ],
  },
};

const baseFeatures = [
  "Inventario de hilos.",
  "Control de existencias.",
  "Registro de movimientos.",
  "Stock mínimo.",
  "Lista de compra.",
  "Pedidos.",
  "Ubicaciones.",
  "Herramientas de migración.",
  "Copias de seguridad.",
];

const modules = [
  {
    title: "Telas",
    price: "+4 €",
    description:
      "Añade la gestión de tus telas para tenerlas organizadas junto al resto de tus materiales.",
    total: "Base + Telas: 20 €",
  },
  {
    title: "Kits y gráficos",
    price: "+4 €",
    description:
      "Organiza tus kits y gráficos dentro de tu inventario y mantenlos localizados.",
    total: "Base + Kits y gráficos: 20 €",
  },
  {
    title: "Calculadora",
    price: "+4 €",
    description:
      "Añade las herramientas de cálculo de tela e hilos y el carrito de proyectos para preparar mejor los materiales que necesitas.",
    total: "Base + Calculadora: 20 €",
  },
];

export default function InventoryProfessionalLanding() {
  const initialSource = getInventoryTrialSource();

  return (
    <main className={styles.landing}>
      <InventoryAttributionCapture />

      <section className={styles.hero}>
        <div className={`container ${styles.heroGrid}`}>
          <div className={styles.heroCopy}>
            <InventoryPhaseBadge
              initialSource={initialSource}
              className={styles.launchBadge}
            />
            <h1>Tu taller de punto de cruz, ordenado y bajo control</h1>
            <p className={styles.heroLead}>
              Controla qué hilos y materiales tienes, dónde los guardas y qué
              necesitas comprar antes de empezar tu próximo proyecto.
            </p>
            <div className={styles.priceBlock}>
              <strong>Inventario Profesional desde 16 €</strong>
              <span>Añade únicamente los módulos que necesites.</span>
            </div>
            <div className="button-row">
              <a className="btn-primary" href="#prueba-inventario">
                Quiero probarlo gratis durante 24 h
              </a>
              <Link className="btn-secondary" href="/pedidos/inventario">
                Hacer pedido
              </Link>
            </div>
            <Link className={styles.textLink} href="/herramientas/inventario">
              Ver todos los detalles del producto
            </Link>
          </div>

          <div className={styles.heroVisual} aria-label="Resumen de Inventario Profesional">
            <span className={styles.visualKicker}>Todo en su sitio</span>
            <div className={styles.visualRow}>
              <span>Existencias</span>
              <strong>Bajo control</strong>
            </div>
            <div className={styles.visualRow}>
              <span>Ubicaciones</span>
              <strong>Todo localizado</strong>
            </div>
            <div className={styles.visualRow}>
              <span>Stock mínimo</span>
              <strong>Reposición visible</strong>
            </div>
            <div className={styles.visualAlert}>
              Lista de compra actualizada automáticamente
            </div>
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className="container">
          <div className={styles.sectionHeading}>
            <p className={styles.eyebrow}>Problemas reales</p>
            <h2>¿Te resulta familiar?</h2>
          </div>
          <div className={styles.problemGrid}>
            <article>
              <span>01</span>
              <h3>Compras un hilo… y después descubres que ya lo tenías</h3>
              <p>
                Cuando tu colección crece, recordar de memoria todas las
                referencias que tienes deja de ser práctico.
              </p>
            </article>
            <article>
              <span>02</span>
              <h3>Sabes que tienes ese hilo, pero no dónde lo guardaste</h3>
              <p>
                Cajas, bolsas, archivadores, habitaciones diferentes… Tener algo
                no sirve de mucho si no recuerdas dónde está.
              </p>
            </article>
            <article>
              <span>03</span>
              <h3>Preparas una compra sin saber exactamente qué necesitas</h3>
              <p>
                Consulta tus existencias y detecta qué materiales necesitan
                reposición antes de volver a comprar.
              </p>
            </article>
            <article>
              <span>04</span>
              <h3>Empiezas un proyecto y toca revisarlo todo otra vez</h3>
              <p>
                Centraliza la información de tus materiales y reduce las
                comprobaciones manuales.
              </p>
            </article>
          </div>
          <div className={styles.problemClose}>
            <h2>Saber qué tienes. Saber dónde está. Saber qué necesitas.</h2>
            <p>Eso es lo que Inventario Profesional quiere ayudarte a conseguir.</p>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.softSection}`}>
        <div className="container">
          <div className={styles.sectionHeading}>
            <p className={styles.eyebrow}>Demostración real</p>
            <h2>Mira cómo funciona</h2>
            <p>
              No necesitas imaginar cómo puede ayudarte. Puedes verlo en
              funcionamiento.
            </p>
          </div>
          <div className={styles.demoGrid}>
            <div className={styles.videoFrame}>
              <video
                controls
                playsInline
                preload="none"
                poster="/images/inventario/demo-inventario-profesional-poster-v1.webp"
                width="720"
                height="1560"
              >
                <source
                  src="/videos/inventario-profesional/demo-inventario-profesional-v1.mp4"
                  type="video/mp4"
                />
                Tu navegador no puede reproducir este vídeo.
              </video>
            </div>
            <div className={styles.demoSteps}>
              <h3>En menos de un minuto:</h3>
              <ul>
                <li>Consulta tu inventario.</li>
                <li>Busca una referencia y comprueba su stock y ubicación.</li>
                <li>Abre la ficha del hilo.</li>
                <li>Registra un movimiento de uso.</li>
                <li>Comprueba cómo se actualizan las existencias.</li>
                <li>
                  Si el stock queda por debajo del mínimo que has establecido,
                  el hilo aparece en tu lista de compra.
                </li>
              </ul>
              <a className="btn-primary" href="#prueba-inventario">
                Quiero probarlo durante 24 h
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className={`container ${styles.baseGrid}`}>
          <div>
            <p className={styles.eyebrow}>Edición base</p>
            <h2>Empieza por lo que realmente necesitas</h2>
            <p className={styles.baseName}>Inventario Profesional — Edición base</p>
            <p className={styles.bigPrice}>16 €</p>
            <Link
              className="btn-primary"
              href="/pedidos/inventario?opcion=base"
            >
              Quiero la edición base · 16 €
            </Link>
            <Link className={styles.textLink} href="/herramientas/inventario">
              Ver todos los detalles de Inventario Profesional
            </Link>
          </div>
          <ul className={styles.featureList}>
            {baseFeatures.map((feature) => (
              <li key={feature}>{feature}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className={`${styles.section} ${styles.softSection}`}>
        <div className="container">
          <div className={styles.sectionHeading}>
            <p className={styles.eyebrow}>Estructura modular</p>
            <h2>Amplíalo solo si lo necesitas</h2>
            <p>
              Inventario Profesional es modular. Empieza con la edición base y
              añade únicamente las herramientas que tengan sentido para ti.
            </p>
          </div>
          <div className={styles.moduleGrid}>
            {modules.map((module) => (
              <article key={module.title}>
                <div className={styles.moduleTitleRow}>
                  <h3>{module.title}</h3>
                  <strong>{module.price}</strong>
                </div>
                <p>{module.description}</p>
                <span>{module.total}</span>
              </article>
            ))}
          </div>
          <div className={styles.completeCard}>
            <div>
              <p className={styles.eyebrow}>Todos los módulos</p>
              <h3>Inventario Profesional completo</h3>
              <p>Edición base + Telas + Kits y gráficos + Calculadora</p>
              <p>
                Puedes empezar con una configuración más sencilla y añadir
                módulos posteriormente si tus necesidades cambian.
              </p>
            </div>
            <div>
              <strong className={styles.bigPrice}>28 €</strong>
              <Link
                className="btn-primary"
                href="/pedidos/inventario?opcion=completa"
              >
                Quiero la versión completa · 28 €
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className={`container ${styles.captureWrap}`}>
        <InventoryTrialCapture initialSource={initialSource} />
      </div>

      <section className={`${styles.section} ${styles.trialSection}`}>
        <div className="container">
          <div className={styles.sectionHeading}>
            <p className={styles.eyebrow}>Antes de decidir</p>
            <h2>¿Tienes dudas? Pruébalo antes de comprar</h2>
            <p>
              No tienes que decidir únicamente viendo capturas o leyendo una
              descripción.
            </p>
            <p>
              Puedes probar Inventario Profesional completo durante 24 horas y
              utilizar todas sus funciones antes de decidir si quieres comprarlo.
            </p>
          </div>
          <div className={styles.trialGrid}>
            <ul className={styles.featureList}>
              {[
                "Inventario de hilos.",
                "Movimientos y stock.",
                "Lista de compra.",
                "Pedidos.",
                "Ubicaciones.",
                "Telas.",
                "Kits y gráficos.",
                "Calculadora.",
              ].map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <div className={styles.trialFaq}>
              <h3>¿Cuándo empiezan las 24 horas?</h3>
              <p>Cuando accedas por primera vez a Inventario Profesional.</p>
              <p>
                Al comenzar la prueba te mostraremos la fecha y hora exactas en
                las que finalizará.
              </p>
              <h3>¿Qué ocurre al terminar?</h3>
              <p>
                La prueba finaliza automáticamente. Tus datos no se eliminan. Si
                después decides comprar Inventario Profesional, podrás utilizar
                una licencia definitiva con la misma cuenta y continuar con tus
                datos.
              </p>
              <a className="btn-primary" href="#prueba-inventario">
                Probar gratis durante 24 horas
              </a>
              <small>Sin compromiso de compra.</small>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className="container">
          <div className={styles.sectionHeading}>
            <p className={styles.eyebrow}>Confianza</p>
            <h2>Una aplicación pensada para un inventario real</h2>
          </div>
          <div className={styles.confidenceGrid}>
            <article>
              <h3>Úsala desde el navegador</h3>
              <p>Accede a Inventario Profesional desde ordenador, tableta o teléfono.</p>
            </article>
            <article>
              <h3>Hasta tres dispositivos personales</h3>
              <p>Puedes mantener tu acceso en hasta tres dispositivos personales.</p>
            </article>
            <article>
              <h3>Tu propio espacio</h3>
              <p>
                Tu cuenta da acceso a tu inventario y a los módulos incluidos en
                tu licencia.
              </p>
            </article>
            <article>
              <h3>¿Vienes de la versión anterior?</h3>
              <p>
                Las herramientas de migración te ayudan a trasladar tu inventario
                y continuar trabajando con tus datos.
              </p>
            </article>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.softSection}`}>
        <div className="container">
          <div className={styles.sectionHeading}>
            <p className={styles.eyebrow}>Proceso de compra</p>
            <h2>Comprar es sencillo</h2>
          </div>
          <ol className={styles.purchaseSteps}>
            <li>
              <strong>Elige lo que necesitas</strong>
              <span>Empieza con la edición base o añade los módulos que quieras.</span>
            </li>
            <li>
              <strong>Realiza tu pedido</strong>
              <span>Completa el formulario de pedido de Inventario Profesional.</span>
            </li>
            <li>
              <strong>Realiza el pago</strong>
              <span>
                Recibirás las indicaciones para realizar el pago mediante PayPal
                o Bizum.
              </span>
            </li>
            <li>
              <strong>Recibe tu licencia</strong>
              <span>
                Una vez comprobado el pago, se generará tu licencia de Inventario
                Profesional.
              </span>
            </li>
            <li>
              <strong>Activa tu cuenta</strong>
              <span>
                Utiliza la licencia para realizar tu primera activación y empezar
                a trabajar con tu inventario.
              </span>
            </li>
          </ol>
          <div className={styles.centerActions}>
            <Link className="btn-primary" href="/pedidos/inventario">
              Hacer pedido
            </Link>
            <Link className={styles.textLink} href="/herramientas/inventario">
              Consultar la página completa de Inventario Profesional
            </Link>
          </div>
        </div>
      </section>

      <section className={styles.finalCta}>
        <div className="container">
          <p className={styles.eyebrow}>Inventario Profesional</p>
          <h2>Pon orden en tus materiales y dedica el tiempo a lo importante: bordar</h2>
          <p>
            Inventario Profesional reúne en un mismo lugar la información que
            necesitas para gestionar tus materiales de punto de cruz.
          </p>
          <strong>Desde 16 €</strong>
          <div className="button-row">
            <a className="btn-primary" href="#prueba-inventario">
              Probar gratis durante 24 h
            </a>
            <Link
              className={`${styles.finalOrderButton} btn-secondary`}
              href="/pedidos/inventario"
            >
              Hacer pedido
            </Link>
            <Link className={styles.textLink} href="/herramientas/inventario">
              Ver todos los detalles
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
