# Baseline productiva de Google Apps Script

Esta carpeta versiona la baseline completa del proyecto productivo de Apps Script **Pedidos y contacto - Bordando con Fru**.

## Baseline reconciliada

- Implementación web activa observada: **Apertura comercial Inventario Profesional — formularios y aceptaciones legales**.
- Versión usada como única fuente canónica: **24**, creada el **17 de agosto de 2026 a las 16:35**.
- Fecha de la reconciliación local: **25 de agosto de 2026**.
- La versión 24 y el código guardado en el editor remoto coincidían en el momento de la captura.

La baseline es un proyecto multiarchivo. La correspondencia entre Apps Script y el repositorio es 1:1:

| Archivo remoto | Archivo local |
| --- | --- |
| `appsscript.json` | `appsscript.json` |
| `Código.gs` | `Código.gs` |
| `WebsiteData.gs` | `WebsiteData.gs` |
| `ClubStatus.gs` | `ClubStatus.gs` |
| `ReadingProposals.gs` | `ReadingProposals.gs` |
| `MyReadings.gs` | `MyReadings.gs` |
| `ReadingProgress.gs` | `ReadingProgress.gs` |
| `LeadMagnets.gs` | `LeadMagnets.gs` |
| `BordadosWebBridge.gs` | `BordadosWebBridge.gs` |

P1-B añade localmente `InventoryTrials.gs` sobre esa baseline reconciliada. Los otros ocho archivos de código/manifest se mantienen byte a byte respecto a v24 y el gate reconstruye `Código.gs` sin los bloques P1-B delimitados para comprobar que el código legacy sigue siendo exactamente el original.

El antiguo archivo local `Code.gs` fue retirado. Su nombre no correspondía al archivo remoto, estaba incompleto y contenía un error sintáctico. No existe una segunda copia competidora: `Código.gs` es la única baseline del archivo principal.

## Prohibición de despliegue parcial

**No sustituyas el contenido remoto por un único `Code.gs` o `Código.gs`.** El comportamiento productivo depende del manifiesto y de todos los archivos de esta carpeta. Un despliegue parcial puede eliminar handlers, romper lecturas legacy y afectar el bridge de bordados.

Esta carpeta tampoco autoriza por sí sola un despliegue. Cualquier actualización de Apps Script requiere una autorización separada, una comparación del proyecto completo y pruebas en un entorno aislado.

## Contextos de ejecución

El mismo proyecto tiene dos contextos que deben preservarse:

1. **Implementación web versionada.** La versión activa ejecuta `doPost` y `doGet`.
2. **Principal.** El activador basado en tiempo ejecuta `actualizarBordadosWebDesdeConfig` desde el código guardado actualmente en el editor.

El activador observado estaba activo, ejecutaba `actualizarBordadosWebDesdeConfig` sobre **Principal** y mostraba 0 % de errores. No se modificó ni ejecutó durante la reconciliación.

Guardar código en el editor remoto puede cambiar el comportamiento del activador en su siguiente ejecución aunque no se publique una nueva versión web. Del mismo modo, volver la implementación web a la versión 24 no restaura automáticamente **Principal**. Un rollback seguro debe contemplar por separado la implementación web y el código guardado que utiliza el activador.

## Flujos funcionales versionados

### `doPost`

- `contact`: guarda el contacto y envía confirmaciones.
- `tracking_order`: guarda el pedido de Seguimiento, sus aceptaciones y correos.
- `inventory_order`: guarda el pedido de Inventario, sus aceptaciones y correos.
- `reading_proposal`: guarda la propuesta de lectura y avisa a la propietaria.
- `reading_progress`: guarda el progreso y actualiza el estado de la lectura.
- `lead_magnet`: registra la solicitud del recurso.
- `inventory_trial_waitlist`: registra el aviso de lanzamiento/trial sin generar licencias.
- `inventory_trial_request`: registra una solicitud de trial para gestión manual sin generar licencias.

### Almacenamiento local preparado en P1-B

- `Solicitudes trial Inventario`: `reference`, `created_at`, `email`, `source`, `consent_launch_notice`, `consent_marketing`, `privacy_notice_version`, `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `ref`, `page_url`, `status`, `processed_at`, `notes`, `trial_license_id`.
- `Atribución pedidos`: `reference`, `created_at`, `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `ref`, `landing`.

La atribución de pedidos es opcional y se guarda aparte, ligada a la referencia. Las columnas históricas de `Pedidos Inventario` no cambian. Las solicitudes se crean con estado `pending`, el email normalizado a minúsculas y una deduplicación exacta limitada a diez minutos. P1-B no crea licencias, no ejecuta triggers y no envía emails de trial.

### `doGet` y compilación legacy

- `website-data`: compila el contrato WebsiteData desde Google Sheets.
- Club: calcula lectura, topic, encuesta y avisos.
- Mis lecturas: agrega lecturas y su último progreso.
- Bordados, WIPs y SALs: construye las secciones legacy del payload.

`website-data` permanece versionado por compatibilidad y fallback legacy. No implica que Apps Script vuelva a ser la fuente estratégica de lectura pública cuando `WEBSITE_DATA_SOURCE=supabase`.

### Principal y bridge de bordados

- `actualizarBordadosWebDesdeConfig` lee el Sistema de Seguimiento configurado.
- Actualiza `BordadoResumen`, `BordadoMesActual` y `BordadoWIPS`.
- Preserva los campos manuales de WIPs que no pertenecen al conjunto automático.

## Observaciones preservadas de la versión 24

Apps Script comparte un espacio global entre archivos. La versión 24 contiene dos nombres de función declarados en más de un archivo: `toNumber_` y `normalizeDateTimeString_`, presentes en `WebsiteData.gs` y `MyReadings.gs`. La reconciliación los conserva exactamente porque este checkpoint no autoriza refactorizar producción. El gate fija esos dos duplicados conocidos y falla si aparece o desaparece otro sin actualizar conscientemente la baseline.

## Propiedades y configuración

Los valores no se versionan. El código espera estas **Script Properties**:

- `SHARED_SECRET`: autentica las peticiones `doPost` enviadas por el servidor web.
- `SPREADSHEET_ID`: identifica la hoja operativa de la web.
- `OWNER_EMAIL`: destinatario de avisos y correos de propietaria.

El bridge y WebsiteData también esperan configuración funcional en Sheets:

- `BordadoConfig.active_tracking_spreadsheet_id`: obligatorio para el bridge.
- `BordadoConfig.active_year`: opcional; usa el año actual si falta.
- `ClubLecturaConfig.reading_challenge_year` y `reading_challenge_goal`.
- Filas de configuración de `ClubEstado` para encuesta y último aviso.

La aplicación web mantiene externamente `GOOGLE_APPS_SCRIPT_WEBHOOK_URL` y `FORMS_SHARED_SECRET`. Ningún valor de estas propiedades o variables debe copiarse al repositorio.

## Validación local

Ejecuta:

```bash
npm run apps-script:check
```

El gate comprueba:

- los diez archivos del proyecto local P1-B y la ausencia de `Code.gs`;
- hashes SHA-256 de los archivos v24 intactos y reconstrucción exacta de `Código.gs` sin los bloques P1-B, ignorando exclusivamente un salto de línea final;
- sintaxis JavaScript de cada `.gs`;
- manifiesto V8, zona horaria y configuración del web app;
- presencia de `doGet`, `doPost`, sus handlers y la función del activador;
- resolución de referencias internas con sufijo `_`;
- conjunto exacto de duplicados globales ya presentes en la versión 24;
- contratos nominales de Script Properties.
- handlers y contratos nominales de las dos pestañas P1-B.

El salto de línea final POSIX es la única diferencia representacional permitida respecto a la captura remota. Cualquier otra diferencia hace fallar el gate.

## Procedimiento seguro para cambios futuros

1. Capturar una versión remota completa y explícita, nunca fragmentos del editor.
2. Comparar el conjunto de archivos, el manifiesto y los hashes.
3. Modificar y validar localmente el proyecto completo.
4. Probar en un proyecto y una hoja no productivos, sin correos reales.
5. Revisar por separado el impacto en la implementación web y en **Principal**.
6. Publicar solo con autorización expresa y conservar una estrategia de rollback para ambos contextos.

No se deben implementar trials, landing, UTMs ni nuevos formularios como parte de este checkpoint de reconciliación.
