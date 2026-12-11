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

## Ronda 2 — traducción propia, copia completa y lo abierto sigue abierto

Trabajo local en la rama `mejora-v2`, creada desde `origin/main` (Ronda 1 ya fusionada, PR #1). Sin push a GitHub, sin fusionar y sin tocar `main`.

### Lo que pidió Víctor y cómo quedó

1. **Si tiene algo abierto, al recargar sigue abierto.** Verificado el detalle de serie de la Ronda 1 (vista, filtro/orden/búsqueda de biblioteca, pestaña de comunidad, serie y pestaña de detalle se guardan y se reabren tras iniciar sesión). Además ahora también se recuerdan el episodio abierto y el perfil público abierto: al recargar se reabre el perfil si estaba, la serie en su pestaña y, encima, el episodio que estaba viendo. Al cerrar cualquiera de ellos se limpia su estado guardado. Si el episodio guardado ya no existe en la serie, no se abre nada roto.
2. **La copia incluye TODO.** Ver abajo.
3. **Traducción sin Google.** Ver abajo.

### Traducción propia, sin Google Translate

- **Fuera Google por completo:** eliminado el widget `google_translate_element`, su script de `translate.google.com` y sus estilos (`.goog-te-*`). Ya nada traduce la página entera, así que **HunterxHunter ya no se convierte en «Cazador x Cazador»**.
- **La app pregunta el idioma:** la primera vez que entra sin idioma guardado aparece un modal claro — Español, English, Français, Deutsch, Italiano, Português o «Sin traducir / original» — explicando qué se traduce y qué no. En Perfil, la tarjeta «Traductor Global» pasa a ser **«Idioma del contenido»**, con selector para cambiarlo cuando quiera.
- **La elección se mantiene:** se guarda en `localStorage` (clave global legible antes del login y clave por usuario) y además como campo **opcional nuevo `language`** en el documento `users/<uid>` de Firestore, con `merge: true`. Al iniciar sesión se lee de la cuenta si existe (así se mantiene entre dispositivos); si solo estaba en el dispositivo, se sube a la cuenta; los documentos antiguos sin `language` se leen igual y se pregunta una vez. La interfaz sigue en español; se traduce el contenido de las series.
- **Qué se traduce:** títulos de episodios (en el detalle, en el modal de episodio, en «continuar viendo» y en próximos estrenos), sinopsis de episodios y sinopsis de la serie. **Qué no:** títulos de series (marcados además con `translate="no"` en detalle, biblioteca, buscar/descubrir, similares, dashboard, historial y perfil público) ni nombres de personas (comentarios, comunidad, perfil público). Los comentarios de usuarios tampoco se traducen.
- **Original siempre a mano:** junto a cada título de episodio traducido aparece en pequeño «Original: …»; en las sinopsis traducidas hay botón **«Ver original»** que despliega el texto original saneado.
- **Motor sin clave ni servidor:** MyMemory (`api.mymemory.translated.net`), desde el navegador y sin ninguna clave en el repo. Idioma de origen detectado: si el texto tiene kana/kanji, `ja`; si no, `en` (lo habitual en TVMaze). Textos largos troceados en frases de menos de 450 caracteres. Cada traducción se **cachea en `localStorage`** (clave por texto+origen+destino) para no repetir peticiones ni gastar cuota; las ya cacheadas se siguen mostrando aunque la API falle después. Si no hay internet, la API falla o se agota la cuota, se muestra el original sin romper nada, sin toasts repetidos y con una pausa de 5 minutos antes de reintentar peticiones nuevas. Al cambiar de idioma, lo que esté en pantalla se retraduce al momento.

### Copia de seguridad completa (formato v2)

- **Exportar** ahora lee de Firestore y mete en el JSON **todo lo del usuario**: biblioteca de series con progreso, estados y notas; **valoraciones por episodio** (`users/<uid>/episode_ratings`); **seguidos** (`users/<uid>/following`); y ajustes del documento de usuario (fondo, historial e idioma). Formato versionado: `version: 2`.
- **Importar** sigue pudiendo **fusionar** o **sobrescribir**, con modal que dice cuántas series, valoraciones y seguidos trae la copia y aviso claro de qué borra cada opción. Sobrescribir borra también las valoraciones y seguidos que no estén en la copia; fusionar no borra nada. Todo se valida y normaliza a los campos existentes (ids numéricos, notas 0–5, uids válidos, URLs seguras); lo inválido se descarta.
- **Compatibilidad:** una copia antigua de la Ronda 1 (solo biblioteca, `version: 1`) sigue importándose; como no trae valoraciones, seguidos ni idioma, esas partes **no se tocan** ni siquiera al sobrescribir (se distingue «sección ausente» de «sección vacía»).

### Versión

- Caché del service worker subida a `bingetracker-v2` y marca visible en Perfil: «BingeTracker v2 · 11 dic 2026», como manda la regla de cada ronda. MyMemory pasa siempre por red y nunca se cachea en el service worker.

### Datos: qué NO se ha tocado

- `firebaseConfig` idéntica a `main` (comprobado por hash, sin reproducirla). Sin colecciones ni rutas nuevas: solo se leen/escriben las existentes (`users/<uid>/shows`, `following`, `episode_ratings`, documento `users/<uid>`, `public_users`, comunidad `artifacts/...`).
- Único campo nuevo: `language` opcional en `users/<uid>`, con documentos antiguos legibles sin él. Navegación, idioma local y caché de traducciones viven en `localStorage`, nunca como datos de la biblioteca.

### Archivos

- `index.html` (fuera Google Translate; modal y selector de idioma; motor de traducción MyMemory con caché; títulos de episodio y sinopsis traducidos con original visible; copia completa; reapertura de episodio/perfil público).
- `app-core.js` (idiomas y validación, detección de japonés, troceado, clave de caché, validación de respuesta MyMemory, copia v2 con compatibilidad v1, navegación con episodio/perfil; `APP_VERSION` v2).
- `sw.js` (caché `bingetracker-v2`).
- `MEJORA.md` (esta sección).

### Conservado

Todo lo de la Ronda 1 y lo anterior: `index.html` sin 404, navegación persistida, service worker network-first, copia JSON, buscador/orden de biblioteca, escapado XSS, dashboard, comunidad, perfil, detalle con episodios/comunidad/heatmap/similares, comentarios y valoración por episodio e historial. Verificado: todos los `onclick` resuelven, sin ids duplicados ni referenciados que falten.

### Pruebas

- Sintaxis: `node --check` OK en `app-core.js`, `sw.js` y en los 3 scripts inline extraídos de `index.html` (clásicos y módulo).
- Servidor local: `/`, `/index.html`, `/app-core.js`, `/sw.js`, `/manifest.json` y `/BingeTracker.png` dan 200.
- Lógica pura en Node sobre `app-core.js`: **45 comprobaciones, 45 pasadas** (idiomas válidos/inválidos, detección de japonés, títulos de serie y nombres nunca traducibles frente a episodios/sinopsis sí, troceado ≤450, clave de caché estable y distinta por idioma con hit/miss simulado, respuestas MyMemory válidas/cuota/error, navegación con detalle+episodio+perfil e inválidos rechazados, copia v2 completa con valoraciones y seguidos saneados, reimportación de la copia exportada y copia v1 antigua importable sin marcar secciones ausentes como vacías, ausencia total de Google y marcas v2).
- `firebaseConfig` idéntica a `main`; en el diff solo aparecen rutas de Firestore ya existentes más el campo opcional `language`.
- **No probado:** inicio de sesión real ni lectura/escritura en Firestore (sin credenciales), recarga real en móvil/navegador, ni la calidad real de la traducción de episodios en japonés. Pendiente de prueba manual por Víctor: entrar y elegir Español en el modal, abrir HunterxHunter y comprobar que el título se queda HunterxHunter mientras los episodios en japonés salen traducidos con su original debajo, recargar con la serie/episodio abierto y ver que sigue abierto, y exportar la copia completa comprobando que el JSON trae valoraciones y seguidos.

### Pendiente de decisión de Víctor

1. ¿Subir la rama `mejora-v2` a GitHub como rama de prueba, o fusionarla en `main` para que le llegue a la app instalada y a Pages?
2. ¿Le vale la calidad de MyMemory para los episodios en japonés, o quiere que se mire otra opción si alguna traducción sale rara?
