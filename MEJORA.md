# BingeTracker — registro de mejoras

## Ronda 1 — 404, recarga donde estabas, service worker y copia de seguridad

Trabajo local en la rama `mejora-v1`, creada desde `main`. Sin push a GitHub y sin tocar `main`.

### Datos: qué NO se ha tocado

- `firebaseConfig` es idéntica a la de `main` (comprobado comparando la línea completa; no se reproduce aquí).
- No se han cambiado las colecciones ni rutas de Firestore: `users/<uid>/shows/<showId>`, `users/<uid>/following`, `users/<uid>` (fondo e historial), `users/<uid>/episode_ratings`, `public_users/<uid>` y las colecciones públicas `artifacts/<appId>/public/data/...` de comunidad, comentarios y valoraciones siguen exactamente igual.
- No se han renombrado campos existentes ni se ha añadido ningún campo nuevo obligatorio en Firestore. La copia de seguridad solo escribe los campos que ya existían en cada serie (`showId`, `name`, `image`, `runtime`, `status`, `episodesWatched`, `rating`, `totalEpisodes`) y en ajustes (`background`, `history`).
- La navegación guardada vive solo en `localStorage`, nunca en Firestore.

### 1. Arreglado el 404 de GitHub Pages

El archivo se llamaba `bingetracker.html`, así que `https://vviictorr.github.io/BingeTracker/` devolvía 404: Pages busca `index.html` al pedir la raíz.

- Renombrado a `index.html` con `git mv`.
- `manifest.json` ahora usa rutas relativas: `id` y `start_url` en `./index.html`, `scope` en `./` e iconos en `./BingeTracker.png` (antes eran rutas absolutas a `/BingeTracker/...`).
- El icono de Apple apunta a `BingeTracker.png` (antes a un `icon-192.png` que no existe en el repo).

### 2. Al recargar te quedas donde estabas

Antes no había ninguna persistencia de navegación y al iniciar sesión se forzaba siempre el dashboard.

- Se guarda en `localStorage` la vista actual (Inicio, Librería, Buscar, Comunidad o Perfil), el filtro, el texto y el orden de la biblioteca, la pestaña de comunidad y la serie abierta en detalle con su pestaña (Episodios, Comunidad o Similares).
- Hay una clave por usuario (`bingetracker_nav_state_v1:<uid>`) y un espejo global (`bingetracker_nav_state_v1`) legible antes de que Firebase termine: un script clásico al final del HTML aplica la vista guardada de inmediato, sin esperar al login, para que no se vea el salto a Inicio. Tras iniciar sesión se re-verifica con la clave del usuario; si el estado guardado era de otro usuario, no se restaura su detalle.
- Al iniciar sesión ya no se fuerza el dashboard: se restaura la vista guardada y, si había una serie abierta, se reabre su detalle en la pestaña en la que estaba.
- Se guarda también al recargar, cerrar o dejar la app en segundo plano (`beforeunload`, `pagehide`, `visibilitychange`).
- Valores inválidos o JSON corrupto se descartan y se cae a valores seguros (dashboard, filtro «Viendo», etc.).

### 3. Service worker bien hecho desde el principio

- Nuevo `sw.js` con estrategia **network-first** y fallback a caché para la navegación y los archivos locales (`./`, `./index.html`, `./app-core.js`, `./manifest.json`, `./BingeTracker.png`). Solo se cachean respuestas OK; Firebase, TVMaze y los CDN pasan siempre por la red.
- `skipWaiting` + `clients.claim`, actualización pedida al cargar y al volver a primer plano, y recarga una sola vez cuando un service worker nuevo toma el control (solo si ya había uno controlando; en la primera instalación no recarga).
- Caché versionada `bingetracker-v1` y marca de versión visible en Perfil → Copia de seguridad: «BingeTracker v1 · 11 dic 2026».
- **Regla para cada ronda futura: subir la versión de `CACHE` en `sw.js` (v2, v3…) y la marca `APP_VERSION` en `app-core.js`.** Si no, el móvil puede seguir sirviendo la versión vieja; fue la causa raíz de los problemas de actualización en Athletics Pro.
- Al abrir el ZIP como `file://` no se registra service worker (solo se intenta en http/https) y la app funciona igual.

### 4. Mejoras de producto

- **Copia de seguridad JSON** en Perfil: exportar la biblioteca (series, progreso, notas, fondo e historial) e importar una copia anterior eligiendo **fusionar** (añade/actualiza sin borrar las demás) o **sobrescribir** (borra las series que no estén en la copia), con modal de aviso claro antes de borrar nada. La copia se valida y se normaliza a los campos existentes; un archivo con formato ajeno se rechaza.
- **Biblioteca:** buscador por título, orden por nombre/progreso/tu nota/episodios vistos, contador de series y estado vacío con botón («Buscar series» o «Limpiar búsqueda» según el caso). La nota de cada serie se ve en su tarjeta.
- **Accesibilidad básica:** foco visible, `aria-label` en navegación y botones de icono, `aria-current` en la pestaña activa, `aria-pressed` en filtros, `aria-selected` en pestañas de comunidad, etiquetas en buscador/orden de biblioteca, tarjetas de biblioteca operables con Enter y respeto a `prefers-reduced-motion`.
- **Rendimiento:** la lista de usuarios públicos se cachea 60 s y no se piden varias veces a la vez; dashboard, biblioteca y comunidad construyen el HTML de una vez en vez de ir añadiendo tarjetas una a una; imágenes con `loading="lazy"`. La caché de TVMaze existente se respeta tal cual.

### 5. Bugs cazados y corregidos

- **XSS:** nombres de series, episodios, usuarios y comentarios, y URLs de imágenes/avatares/fondos se insertaban en `innerHTML` sin escapar. Ahora todo pasa por `escapeHtml`/`safeUrl` (en `app-core.js`); las sinopsis de TVMaze se sanean quitando scripts, iframes y atributos de evento; los botones ya no llevan nombres incrustados en `onclick` (se pasa solo el id y se busca el dato).
- **Confirmación de «marcar anteriores»:** al cancelar, el episodio no se marcaba (el callback de cancelación se ignoraba). `showConfirm` ahora acepta callback de cancelación y el episodio se marca solo, como se esperaba.
- **Listeners de Firestore:** los de series, siguiendo y ajustes no se desuscribían nunca; al cambiar de usuario o cerrar sesión quedaban vivos. Ahora se guardan y se cancelan, y al salir se cierran los overlays y se limpia el estado.
- **Carreras al cambiar rápido de serie/episodio/perfil:** comentarios, valoraciones, detalle, modal de episodio, perfil público, dashboard y estadísticas llevan token de carga; una respuesta tardía de la serie anterior ya no pinta encima de la actual.
- **Errores tragados en silencio:** cambiar nombre/foto/fondo, seguir/dejar de seguir, cambiar el estado de una serie, marcar desde el dashboard, comentar y cerrar sesión ahora avisan si algo falla, y el estado/seguimiento no se da por cambiado si la escritura falla.
- Si la biblioteca no carga (sin conexión o sin permisos), la pantalla de inicio ya no se queda colgada: se avisa con un toast.

### Archivos

- `index.html` (renombrado desde `bingetracker.html`; navegación persistida, biblioteca, copia de seguridad, escapado y correcciones).
- `app-core.js` (nuevo, script clásico: utilidades puras de navegación, escapado, URLs seguras, filtro/orden de biblioteca y validación de copias; se carga antes del módulo principal y funciona también abriendo el ZIP).
- `sw.js` (nuevo: service worker network-first).
- `manifest.json` (rutas relativas).
- `MEJORA.md` (este documento).
- No se ha partido el resto de la lógica: sigue en el módulo de `index.html`, con los imports de Firebase tal cual, sin build y probable por ZIP. Partirlo más añadiría orden de carga y estado compartido sin quitar dependencias.

### Conservado

Dashboard (continuar viendo, próximos estrenos e historial), biblioteca con sus cinco filtros, buscador/descubrir con géneros y paginación, comunidad (siguiendo, buscador de usuarios, perfiles públicos), perfil (nombre, contraseña, avatar, fondo, traductor y estadísticas), detalle de serie (episodios por temporada, comunidad con comentarios y heatmap, similares), comentarios y valoración por episodio, y el botón de instalar la PWA. Verificado: todos los `onclick` resuelven a una función definida, sin ids duplicados y sin ids referenciados que falten.

### Pruebas

- Sintaxis: `node --check` OK en todos los scripts extraídos de `index.html`, en `app-core.js` y en `sw.js`.
- Servidor local: `/`, `/index.html`, `/app-core.js`, `/sw.js`, `/manifest.json` y `/BingeTracker.png` dan 200; la raíz sirve la app (antes, el equivalente al 404 de Pages).
- Lógica pura en Node sobre `app-core.js`: 12 comprobaciones, 12 pasadas (navegación válida/inválida/corrupta, escapado, URLs seguras, filtro y orden de biblioteca, validación y deduplicación de copias).
- `firebaseConfig` idéntica a `main` y sin colecciones nuevas.
- **No probado:** inicio de sesión real ni lectura/escritura en Firestore (sin credenciales en este entorno), recarga real en móvil/navegador, instalación de la PWA ni el comportamiento del service worker en GitHub Pages hasta que la rama se suba y se fusione. La importación de copia sobrescribiendo y la restauración del detalle tras recargar quedan pendientes de prueba manual por Víctor.

### Pendiente de decisión de Víctor

1. ¿Subir la rama `mejora-v1` a GitHub como rama de prueba, o fusionarla en `main` para que el enlace de Pages y la app instalada reciban el arreglo?
2. Al recargar con una serie abierta, ¿quiere que se reabra el detalle como ahora, o prefiere volver a la vista de debajo sin reabrirlo?
3. ¿Quiere que la copia de seguridad incluya también las valoraciones por episodio (`episode_ratings`) y la lista de seguidos, o basta con la biblioteca como ahora?
