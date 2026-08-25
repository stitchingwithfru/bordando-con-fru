# Bordando con Fru

Base inicial del proyecto web para publicar en GitHub y Vercel.

## Qué incluye
- Home
- Página de producto: Sistema de Seguimiento de Punto de Cruz
- Página de producto: Sistema de Inventario Profesional
- FAQ
- Contacto
- Formulario de pedido de Seguimiento
- Formulario de pedido de Inventario

## Importante
Esta versión es una base visual y funcional inicial.
Todavía NO está conectada a:
- correo automático real
- base de datos
- PayPal/Bizum real
- registro interno de pedidos

## Cómo usarlo
1. Descarga o descomprime este proyecto.
2. Súbelo a un repositorio de GitHub.
3. Importa ese repositorio en Vercel.
4. Vercel lo desplegará como proyecto Next.js.

## Comandos
npm install
npm run dev
npm run build


## Envío real de formularios

La integración real con Google Apps Script está preparada en el endpoint `app/api/forms/route.ts`.

Para activarla:

1. crea el Web App de Google Apps Script
2. añade las variables de entorno en Vercel
3. vuelve a desplegar

Consulta `google-apps-script/README.md` y `.env.example`.

## P1-B · Landing y atribución de Inventario Profesional

La landing comercial vive en `/inventario-profesional`. La atribución first-touch se conserva durante 30 días en `localStorage` y se captura al entrar en esa landing o en `/herramientas/inventario`. Los pedidos sin atribución siguen siendo válidos.

Para campañas se utilizará como URL operativa `https://www.stitchingwithfru.com/inventario-profesional`, manteniendo enlaces internos relativos. La canonical específica de la landing sigue la estrategia actual en `https://stitchingwithfru.com/inventario-profesional`.

Limitación conocida: `localStorage` está aislado por origen. Una atribución capturada en `www.stitchingwithfru.com` no se comparte automáticamente con `stitchingwithfru.com`, y viceversa. Por eso las campañas y su navegación posterior deben mantener un mismo host.

El asset Open Graph específico de la landing sigue pendiente de diseño/aprobación. No se usa una imagen arbitraria como sustituto.
