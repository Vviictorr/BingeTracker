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

---

## Ronda 3 — instalarla como app independiente, sin barra del navegador

Trabajo local en la rama `mejora-v3`, creada desde `origin/main` (Ronda 2 ya fusionada, PR #2). Sin push a GitHub, sin fusionar y sin tocar `main`.

### Lo que pidió Víctor

«Ahora al instalarme la app me lo pone con Brave o el navegador que se utilice, no se puede de manera que entre solo a la app».

### Diagnóstico

- El manifest ya declaraba `display: standalone`, `start_url: ./index.html` y `scope: ./`, pero sus dos iconos apuntaban a `BingeTracker.png` declarando 192×192 y 512×512 cuando el archivo real mide 2048×2048 y pesa 2,3 MB. Los tamaños declarados no coincidían con el archivo.
- Antes de la Ronda 1 no había service worker, así que el navegador solo podía crear un acceso directo que abre en el navegador. Una instalación o acceso directo viejo no se convierte solo en app independiente: hay que borrarlo y volver a instalar.
- Ya existía un botón de instalación en el dashboard, pero solo aparecía si llegaba `beforeinstallprompt`; el evento podía llegar antes de que el módulo principal terminara de cargar y perderse, y no había explicación si el navegador no ofrecía el instalador.

### Qué se cambió

- **Icono declarado con su tamaño real:** el manifest declara `BingeTracker.png` (2048×2048) con propósito `any` y también `maskable`; el logo ya lleva margen negro alrededor, dentro de la zona segura, así que Android no lo recorta mal. Nota: se generaron `icon-192.png`, `icon-512.png` y `maskable-512.png` en local, pero la vía de subida a GitHub disponible no admite archivos binarios nuevos, así que no van en el repo; el icono existente declarado con su tamaño verdadero cumple el criterio de instalación (≥144 px). Si algún día se suben por git, basta cambiar el manifest a esos archivos.
- **Manifest completo:** `name`, `short_name`, `id`, `start_url`, `scope`, `display: standalone`, `display_override: ["standalone", "minimal-ui"]`, `background_color`, `theme_color`, `orientation: portrait`, `lang: "es"`, `categories: ["entertainment"]`, `description` e iconos con tamaños reales. Todo con rutas relativas.
- **Botón «Instalar app» en Perfil:** nueva tarjeta que captura `beforeinstallprompt` desde el script temprano (antes de Firebase) y lanza el instalador nativo al pulsarlo. Si ya se está ejecutando instalada (`display-mode: standalone`/`fullscreen`/`minimal-ui` o `navigator.standalone`), el botón pasa a «App instalada» y se desactiva. Si el evento no está disponible, abre un modal que explica: menú del navegador → **«Instalar app»**, no «Añadir a pantalla de inicio» (eso solo crea un acceso directo que sigue abriéndose en el navegador); borrar antes cualquier acceso directo/instalación vieja; y probar Chrome si Brave sigue enseñando su interfaz. Si se abre el ZIP como `file://`, el botón explica que desde el archivo local no se puede instalar y que hay que abrir el enlace web. El botón del dashboard se conserva y usa la misma lógica.
- **Service worker:** sigue network-first; los iconos nuevos entran en `LOCAL_FILES`. Caché subida a `bingetracker-v3` y marca visible en Perfil: «BingeTracker v3 · 11 dic 2026», como manda la regla de cada ronda. `APP_VERSION` en `app-core.js` también pasa a v3, y la lógica pura de estado de instalación (`getInstallState`: instalada / lista / archivo local / no disponible) vive en `app-core.js` para poder probarla en Node.

### Pasos exactos para Víctor (tras fusionar esta ronda)

1. Borra el acceso directo o la instalación vieja de BingeTracker que tengas en la pantalla de inicio (mantén pulsado su icono y elige quitar/desinstalar). Una instalación vieja no se convierte sola.
2. Abre el enlace web de BingeTracker en **Chrome** (si Brave te sigue enseñando su interfaz, Chrome es el que mejor instala estas apps en Android; la app no puede obligar al navegador a cambiar su forma de instalar).
3. Espera a que cargue y comprueba en Perfil que pone «BingeTracker v3 · 11 dic 2026». Si pone una versión anterior, cierra del todo y vuelve a abrir con conexión.
4. En Perfil, pulsa **«Instalar app»**. Si el botón no lanza el instalador, abre el menú del navegador (tres puntos) y elige **«Instalar app»**. No elijas «Añadir a pantalla de inicio».
5. Abre BingeTracker desde su icono nuevo: debe entrar a pantalla completa, sin la barra de Brave ni de ningún navegador. En Perfil, el botón debe decir «App instalada».

### Datos y conservación

No se ha tocado `firebaseConfig` (idéntica a `main`, comprobado por hash sin reproducirla), ni colecciones, rutas o campos existentes, incluido el campo opcional `language` de la Ronda 2. Se conserva todo lo de las rondas 1 y 2: navegación persistida con reapertura de serie/episodio/perfil, traducción sin Google con títulos de serie intactos, copia de seguridad completa, escapado XSS, dashboard, biblioteca, comunidad, perfil, detalle y comentarios.

### Archivos

- `manifest.json` (completo, iconos con tamaños reales).
- `index.html` (metas de app instalable, tarjeta «Instalar app» en Perfil, captura temprana de `beforeinstallprompt`, lógica de instalación con ayuda modal, marca v3).
- `app-core.js` (`getInstallState`, `APP_VERSION` v3).
- `sw.js` (caché `bingetracker-v3`, iconos en `LOCAL_FILES`).
- `MEJORA.md` (esta sección).

### Pruebas

- `node --check` OK en `app-core.js`, `sw.js` y en los 3 scripts inline no vacíos extraídos de `index.html`.
- Servidor local: `/`, `/index.html`, `/manifest.json`, `/sw.js`, `/app-core.js` y `/BingeTracker.png` dan 200.
- Manifest JSON válido; tamaño de icono declarado (2048×2048) comprobado contra el archivo real `BingeTracker.png`.
- Lógica pura de instalación en Node: **7/7 pasadas** (standalone, `navigator.standalone`, minimal-ui, archivo local, evento listo, no disponible y entrada nula).
- Sin ids duplicados (158 ids) y todos los `onclick` resuelven (29 funciones).
- **No probado:** la instalación real en Android con Brave/Chrome ni el aspecto del icono maskable en el lanzador; queda pendiente de prueba manual por Víctor con los pasos de arriba, una vez fusionada la ronda. Tampoco login/Firestore reales (sin credenciales).

### Pendiente de decisión de Víctor

1. ¿Subir `mejora-v3` a GitHub como rama de prueba, o fusionarla en `main` para que le llegue a Pages y pueda reinstalarla como app?
2. Si tras reinstalar desde Chrome sigue viéndose barra del navegador, decirnos qué navegador y qué opción exacta eligió («Instalar app» frente a «Añadir a pantalla de inicio») para afinar el diagnóstico.

---

## Ronda 4 — datos siempre al día y episodios manuales

Trabajo local en la rama `mejora-v4`, creada desde `origin/main` (Ronda 3 ya fusionada, PR #3). Sin push a GitHub, sin fusionar y sin tocar `main`.

### El problema

TVMaze no actualiza algunas series al día y Víctor no puede editarlas allí. Ejemplo: Desafío Champions Sendokai (TVMaze 95128), cuya temporada 3 llegó tarde a TVMaze (hasta el T3E5 «Helani», del 4 dic 2026; ficha actualizada el 7 dic). Además había un fallo propio: al añadir una serie se guardaba `totalEpisodes` de ese momento y nunca se refrescaba, así que el progreso de la biblioteca quedaba viejo aunque TVMaze se pusiera al día.

### Actualización automática de datos

- Tras iniciar sesión, sin bloquear la interfaz, se refrescan las series de la biblioteca desde TVMaze: `totalEpisodes` y, solo si cambiaron, nombre, imagen y duración. Se escribe en Firestore únicamente lo que cambia.
- Peticiones espaciadas (una serie cada 350 ms) y última comprobación por serie guardada en `localStorage` (`bingetracker_refresh_v4:<uid>`, con los ids de episodios emitidos conocidos): como mucho una comprobación automática cada 18 horas por serie.
- Aviso discreto de episodios nuevos emitidos desde la última comprobación (««Sendokai»: 2 episodio(s) nuevo(s)»). La primera comprobación crea la base en silencio, sin avisar de todo lo ya emitido; como TVMaze puede añadir episodios con fecha antigua, la detección compara ids conocidos, no solo fechas.
- Botón «Actualizar datos» en Perfil (nueva tarjeta «Datos de las series», con estado de la última actualización) y en la ficha de cada serie de la biblioteca; fuerza el refresco aunque no hayan pasado las 18 horas, saltándose la caché de sesión.
- Al abrir la ficha de una serie también se corrige su total guardado si difiere del real.

### Episodios manuales

- En la ficha de una serie de la biblioteca, botón «Añadir episodio manual»: temporada, número, título y fecha, en modal propio (sin `prompt`/`confirm` nativos), con valores propuestos (última temporada, siguiente número, hoy).
- Se guardan en un campo **opcional nuevo `customEpisodes`** del documento de la serie: `[{id: 'manual-<timestamp>', season, number, name, airdate}]`. Los documentos antiguos sin el campo se leen igual (sin manuales).
- Aparecen mezclados por temporada con los de TVMaze, con distintivo «Manual», y cuentan para progreso, «siguiente episodio» del dashboard, próximos estrenos, estadísticas de pendientes, marcar temporada/serie y re-ver. Se marcan vistos y se valoran igual que los demás (`episodesWatched` y `episode_ratings` con su id manual); su título no se traduce y no tienen comentarios ni nota de comunidad. Editables y borrables desde su tarjeta (lápiz); al borrar se conservan visto/valoración por si se recrean.
- Sin duplicados: si TVMaze publica luego la misma temporada+número, manda el episodio oficial y el manual queda oculto (no se borra; si TVMaze lo retirara, reaparecería), con nota explicativa en la ficha. El contador de visto pasa al oficial (se conserva el mayor) y la valoración manual se copia a la del oficial si este aún no tenía.
- No se puede crear un manual que ya exista en TVMaze ni repetir temporada+número entre manuales.
- Al recargar con un episodio manual abierto, se reabre (la navegación guardada acepta ids manuales).

### Próximos estrenos (ampliación pedida por Víctor)

Antes la sección solo enseñaba el primer episodio futuro de cada serie (máximo 6), excluía el que se estrenaba hoy por comparar la fecha en UTC, no enseñaba hora ni cuenta atrás y pedía todas las series a TVMaze a la vez. Ahora:

- **Fechas correctas:** se usa `airstamp` de TVMaze (instante real) cuando existe; si no, `airdate` + `airtime` interpretados en la zona horaria de la cadena/plataforma (`network`/`webChannel`). Fecha y hora se enseñan en la zona del usuario vía `Intl`. Los episodios sin hora se tratan como día de calendario («hora por confirmar»), sin el desfase de parsear `AAAA-MM-DD` como UTC. Los de **hoy** se incluyen, con distintivo «Hoy» y su hora.
- **Todos los próximos, agrupados:** ya no solo el primero por serie: todos los episodios futuros (y de hoy) de las series no abandonadas, en orden cronológico por instante real, agrupados en «Hoy / Mañana / Esta semana / Más adelante», con cuenta atrás («en 3 días», «en 2 semanas»…). Se enseñan 12 tarjetas y un botón «Ver más estrenos» si hay más. Si una serie estrena varios el mismo día, van en una sola tarjeta («T3E1–E3 · 3 episodios»).
- **Tarjeta más útil:** serie sin traducir, código TxxExx (o rango), título del episodio traducible como hasta ahora (los manuales sin traducir y con distintivo «Manual»), fecha + hora, cuenta atrás, distintivo «Estreno de temporada» si es un E1, y «te faltan X episodios por ver para ponerte al día» cuando hay anteriores emitidos sin ver.
- **Rendimiento y fiabilidad:** el dashboard carga las series con concurrencia limitada a 3 reutilizando la caché de sesión de TVMaze (antes todas en paralelo); si una serie falla, las demás se pintan igual. Estado vacío con causa: sin series seguidas, todas abandonadas, todas terminadas, sin fechas anunciadas o fallo de carga.
- Es solo presentación: ningún campo nuevo en Firestore. La lógica pura vive en `app-core.js` (`episodeAirInfo`, `buildUpcomingGroups`, `countdownLabel`, `mapWithConcurrency`); de paso, `isAiredEpisode` ahora respeta `airstamp` (un episodio de esta noche ya no cuenta como emitido por la mañana).

### Copia de seguridad

- Formato de copia subido a `version: 3`: incluye `customEpisodes` dentro de cada serie, los vistos y valoraciones de episodios manuales y el historial con ids manuales. El modal de importación dice cuántos episodios manuales trae la copia.
- Compatibilidad: copias v1/v2 antiguas (sin sección de manuales) se importan sin tocar los manuales existentes, ni siquiera fusionando; en copias v3, la ausencia de manuales en una serie significa «ninguno».

### Versión

- Caché del service worker subida a `bingetracker-v4` y marca visible en Perfil: «BingeTracker v4 · 11 dic 2026», como manda la regla de cada ronda.

### Datos: qué NO se ha tocado

- `firebaseConfig` idéntica a `main` (comprobado por hash, sin reproducirla). Sin colecciones ni rutas nuevas: solo las existentes (`users/<uid>/shows`, `following`, `episode_ratings`, documento `users/<uid>`, `public_users`, comunidad `artifacts/...`).
- Único campo nuevo: `customEpisodes` opcional en el documento de cada serie. La última comprobación de TVMaze vive en `localStorage`, nunca en Firestore. No se ha quitado ninguna función: traducción sin Google, reapertura al recargar, instalación como app, dashboard, biblioteca, comunidad, perfil, detalle, comentarios y copia completa siguen igual.

### Archivos

- `index.html` (tarjeta «Datos de las series» en Perfil, modal de episodio manual, botones en la ficha, motor de actualización, episodios mezclados en detalle/dashboard/estadísticas, modal de episodio manual sin comunidad, próximos estrenos agrupados con hora y cuenta atrás, marca v4).
- `app-core.js` (lógica pura: saneado de manuales, fusión sin duplicados, migración de visto, detección de episodios nuevos, cadencia de refresco, cálculo de campos a actualizar, copia v3 compatible con v1/v2, navegación con ids manuales, fechas de estreno con `airstamp`/zonas horarias, agrupación de próximos estrenos y concurrencia limitada; `APP_VERSION` v4).
- `sw.js` (caché `bingetracker-v4`).
- `MEJORA.md` (esta sección).

### Pruebas

- `node --check` OK en `app-core.js`, `sw.js` y en los 3 scripts inline de `index.html`.
- Servidor local: `/`, `/index.html`, `/app-core.js`, `/sw.js` y `/manifest.json` dan 200.
- Lógica pura en Node: **26/26 pasadas** (fusión manual/TVMaze sin duplicados y ordenada, oficial manda en misma temporada+número, migración de visto sin bajar contadores, detección de nuevos frente a base y silencio sin base, futuro no cuenta como nuevo, cadencia 18 h y forzado, refresco de `totalEpisodes` contando manuales visibles y sin escrituras si nada cambia, saneado/deduplicación de manuales, navegación con id manual, copia v3 con manuales/vistos/valoraciones, reimportación, copias v1/v2 sin tocar manuales y v3 con ausencia = ninguno, marca v4).
- Próximos estrenos, lógica pura en Node: **15/15 pasadas** (`airstamp` manda sobre `airdate`, `airtime` en la zona de la serie convertido a la del usuario, hoy incluido sin desfase UTC, cuenta atrás, agrupación Hoy/Mañana/Esta semana, varios episodios el mismo día en una tarjeta «T3E1–E3», estreno de temporada, manual con distintivo, pendientes por ver, abandonadas fuera, orden por instante real, `isAiredEpisode` con `airstamp` y concurrencia limitada con fallo aislado).
- Sin ids duplicados (170 ids), todos los `onclick` resuelven y `firebaseConfig` idéntica a `main`.
- **No probado:** inicio de sesión real ni lectura/escritura en Firestore (sin credenciales), ni el aviso de episodios nuevos ni los próximos estrenos con datos reales de su biblioteca (horas y agrupación quedan pendientes de su prueba en el móvil). Pendiente de prueba manual por Víctor: abrir la app y comprobar en Perfil «BingeTracker v4 · 11 dic 2026» y la tarjeta «Datos de las series»; pulsar «Actualizar datos» y ver que el total de Sendokai se pone al día; en su ficha, añadir un episodio manual de prueba (p. ej. T3E6), marcarlo y valorarlo, recargar y comprobar que sigue ahí, y exportar la copia para ver que el JSON trae `customEpisodes`.

### Pendiente de decisión de Víctor

1. ¿Subir `mejora-v4` a GitHub como rama de prueba, o fusionarla en `main` para que le llegue a Pages y a la app instalada?

---

## Ronda 5 — que no se quede pillada, terminadas que vuelven a «viendo» y recarga dentro de la serie

Trabajo local en la rama `mejora-v5`, creada desde `origin/main` (Ronda 4 ya fusionada, PR #4). Sin push a GitHub, sin fusionar y sin tocar `main`.

### Lo que reportó Víctor tras probar la v4

1. «Se queda un poco pillada de vez en cuando».
2. «Cuando la serie no esté terminada porque han salido nuevos episodios, que vuelva a salir con las series que se están viendo».
3. «Cuando estoy metido en una serie y recargo la página, que me siga estando dentro de la página de la serie y no me haya sacado a la librería».

### 3. Recarga dentro de la serie: causa raíz encontrada

La restauración existía desde las Rondas 1–2, pero se borraba a sí misma al arrancar: al iniciar sesión se llamaba a `persistNavState()` antes de reabrir el detalle, y como `currentDetailShowId` aún era `null`, el estado guardado se sobrescribía con `detailShowId: null`. Cuando llegaba el primer snapshot de la biblioteca ya no había serie que reabrir y se quedaba en la vista de debajo.

- Nuevo `pendingNavRestore`: el plan de reapertura (serie, pestaña, episodio y perfil público, solo si era de este usuario) se conserva hasta restaurarlo, y `persistNavState()` lo mezcla con lo vivo sin borrarlo (`navOverlayForPersist` en `app-core.js`). Al cerrar detalle/episodio/perfil se limpia lo pendiente para que no resucite.
- El script temprano ya enseña la capa del detalle con su «cargando» si había una serie abierta, sin pasar por la biblioteca.
- La vista de debajo (biblioteca/dashboard/buscador/comunidad/perfil, con filtro, búsqueda y orden) queda como estaba al cerrar el detalle.

### 2. Terminadas que vuelven a «viendo»

- En la actualización de datos (automática, botón «Actualizar datos» y al abrir la ficha si algo cambia), si una serie **terminada** tiene episodios nuevos emitidos sin ver, pasa a **«viendo»** en la misma escritura de Firestore y sale con las que se están viendo en biblioteca y dashboard sin recargar. Aviso discreto: ««Serie» vuelve a estar en «Viendo» por los episodios nuevos».
- Regla para no pisar decisiones manuales sin motivo (`decideShowStatusAfterRefresh` en `app-core.js`): las **abandonadas nunca se resucitan**; una terminada solo vuelve si alguno de los episodios sin ver es nuevo desde la última comprobación (o, en la primera comprobación sin base, si el total de episodios creció); si ya vio los nuevos, se queda terminada; una «sin comenzar» con progreso y episodios nuevos sin ver también pasa a «viendo», y sin progreso se queda como está.
- De paso, `checkAutoStatus` ya usa los episodios de la serie correcta (antes siempre los del detalle abierto, aunque se llamara para otra) y respeta `airstamp`.

### 1. Atascos: causas y correcciones

- **Re-render completo por cada escritura:** durante la actualización automática, cada serie actualizada disparaba un snapshot de Firestore y cada snapshot re-renderizaba dashboard/biblioteca/estadísticas enteros, con su traducción de títulos. Ahora los re-renders se agrupan en uno solo (`queueUiRefresh`, con más espera mientras dura la actualización) y al terminar se pinta una vez.
- **Reapertura del detalle al terminar la actualización automática:** se reconstruía la ficha entera (perdiendo el scroll) aunque la actualización fuera de otra serie. Ya solo se reabre si el usuario pulsó «Actualizar datos» en esa ficha; si no, se actualizan estado y progreso en el sitio.
- **Marcar episodios recargaba la ficha entera:** cada +/− reconstruía todas las temporadas, re-traducía títulos y re-suscribía los comentarios. Ahora se actualizan en el sitio contador, insignia, cabeceras de temporada, progreso y botones en masa (`refreshDetailAfterMarking`).
- **Traducción sin límite:** cada título de episodio lanzaba su petición a MyMemory en paralelo (decenas en una ficha larga, incluso de temporadas cerradas). Ahora máximo 3 peticiones a la vez, con timeout de 10 s, y los títulos de una temporada se traducen al abrirla, no todos de golpe.
- **TVMaze duplicado y sin timeout:** dashboard, estadísticas, detalle y actualización pedían la misma serie a la vez y una red lenta dejaba la app esperando. Ahora las peticiones simultáneas de una serie se comparten y tienen timeout de 12 s. Estadísticas también pasa a concurrencia limitada a 3 (antes todas a la vez).
- **Dashboard que parpadeaba a «cargando»** en cada repintado y renders simultáneos compitiendo: se conserva lo visible hasta que lo nuevo está listo y los repintados pedidos mientras uno corre se agrupan en uno solo al final.
- **Trabajo repetido menor:** el estado de comprobación se guarda en `localStorage` cada 10 series y al final (antes entero por serie); la actualización automática arranca en segundo plano cuando el navegador está libre (`requestIdleCallback`) y no en primer plano; al abrir una ficha solo se actualiza si algo cambia de verdad; la comunidad de la ficha no se re-suscribe si ya es la misma serie; buscadores de biblioteca y general con debounce; fuera el `backdrop-filter: blur` de cada tarjeta (caro en móvil con listas largas; el aspecto apenas cambia).

### Versión y datos

- Caché del service worker subida a `bingetracker-v5` y marca visible en Perfil: «BingeTracker v5 · 11 dic 2026».
- `firebaseConfig` idéntica a `main` (comprobado por hash, sin reproducirla). Sin colecciones, rutas ni campos nuevos: el cambio de estado escribe el campo `status` ya existente. Copia de seguridad sin cambios y compatible. Ninguna función quitada.

### Archivos

- `index.html` (restauración pendiente que no se borra, re-renders agrupados, detalle actualizado en el sitio, traducción con límite y por temporada abierta, TVMaze compartido con timeout, actualización en segundo plano sin reabrir la ficha, buscadores con debounce, marca v5).
- `app-core.js` (lógica pura: `restoreNavPlan`, `navOverlayForPersist`, `decideShowStatusAfterRefresh`, `debounce`, `coalesce`; `APP_VERSION` v5).
- `sw.js` (caché `bingetracker-v5`).
- `MEJORA.md` (esta sección).

### Pruebas

- `node --check` OK en `app-core.js`, `sw.js` y los scripts inline de `index.html`.
- Servidor local: `/`, `/index.html`, `/app-core.js`, `/sw.js` y `/manifest.json` dan 200, y la raíz ya sirve la marca v5.
- Lógica pura en Node: **28/28 pasadas** (terminada + episodio nuevo sin ver → viendo; ya visto → se queda; sin motivo nuevo no se pisa la decisión manual; primera comprobación con total crecido; abandonada nunca resucita; sin comenzar con progreso → viendo y sin progreso se queda; futuro no cuenta; episodio manual nuevo; restauración de detalle desde biblioteca, dashboard, buscador, comunidad y perfil; persistir al arrancar no borra lo pendiente; otro usuario no restaura; perfil público y episodio manual; debounce y coalesce agrupan ráfagas en una ejecución; concurrencia limitada con fallo aislado; marca v5).
- Sin ids duplicados (170 ids), todos los `onclick` resuelven y `firebaseConfig` idéntica a `main`.
- **No probado:** con la cuenta y biblioteca reales de Víctor (sin credenciales): que ya no se quede pillada en su móvil, la vuelta a «viendo» con una serie real terminada y la recarga dentro de una serie quedan para su prueba tras subir/fusionar o por ZIP. Cómo probarlo: abrir una serie, recargar y comprobar que sigue dentro; marcar una serie como terminada, pulsar «Actualizar datos» cuando haya episodio nuevo y ver que pasa a «Viendo»; usar la app un rato marcando episodios y entrando/saliendo del dashboard.

### Pendiente de decisión de Víctor

1. ¿Subir `mejora-v5` a GitHub como rama de prueba, o fusionarla en `main` para que le llegue a Pages y a la app instalada?

## Ronda 6 — terminadas que no están terminadas, a «viendo» directamente

Trabajo local en la rama `mejora-v6`, creada desde `origin/main` (Ronda 5 ya fusionada, PR #5). Sin push a GitHub, sin fusionar y sin tocar `main`.

### Lo que reportó Víctor tras probar la v5

«Quiero que también me compruebe a ver si en terminadas hay alguna que no esté terminada, ahora mismo las hay y me siguen apareciendo en terminadas» (y que vayan directamente a «viendo»).

### Causa

La regla de la Ronda 5 (`decideShowStatusAfterRefresh`) solo devolvía una terminada a «viendo» si el episodio sin ver era nuevo desde la última comprobación o el total de episodios había crecido, para no pisar decisiones manuales sin motivo. Las series que ya tenían episodios emitidos sin ver de antes no cumplían ninguna de las dos cosas y se quedaban en terminadas para siempre.

### Qué cambia

- **Comprobación completa:** en la actualización de datos (automática tras entrar, botón «Actualizar datos» y al abrir la ficha), cualquier serie en «terminada» con al menos un episodio ya emitido sin ver (de TVMaze o manual, fusionados como hasta ahora) pasa a «viendo» en la misma escritura de Firestore, sin depender de que el episodio sea nuevo ni de que el total crezca.
- **Primera vez con la v6, revisión de todas las terminadas:** aunque su última comprobación sea reciente y la cadencia normal sea de 18 h por serie, la primera auditoría v6 las revisa todas (`needsCompletedAudit` + marca `completedAudit: 'v6'` en el estado de comprobación de `localStorage`, nunca en Firestore), para que se corrija nada más entrar sin pulsar nada. Solo se da por auditada una serie que era terminada al comprobarla y cuya comprobación tuvo éxito; si TVMaze falla, se reintenta en la siguiente entrada. Después, cadencia normal de 18 h.
- **Lo que no se toca:** las abandonadas nunca se resucitan; una terminada al día (todos los emitidos vistos) se queda terminada aunque tenga episodios futuros anunciados, porque los futuros no cuentan como sin ver; «sin comenzar» conserva la regla de la Ronda 5.
- **Aviso con conteo:** «3 series han vuelto a Viendo porque tienen episodios sin ver» (o con el nombre si es una sola), también al abrir la ficha de una que cambia.
- **Reflejo inmediato:** biblioteca y dashboard se repintan agrupados al terminar la actualización, sin recargar; si estás dentro de la ficha de una que cambia, se actualiza el selector de estado en el sitio, sin reabrir la ficha ni perder el sitio ni el scroll.

### Versión y datos

- Caché del service worker subida a `bingetracker-v6` y marca visible en Perfil: «BingeTracker v6 · 11 dic 2026».
- `firebaseConfig` idéntica a `main` (comprobado por hash, sin reproducirla). Sin colecciones, rutas ni campos nuevos: solo se escribe el `status` ya existente; la marca de auditoría vive en `localStorage`. Copia de seguridad sin cambios y compatible. Ninguna función quitada.

### Archivos

- `app-core.js` (`decideShowStatusAfterRefresh` sin exigencia de novedad para terminadas, `needsCompletedAudit`, `COMPLETED_AUDIT_VERSION`, `backToWatchingMessage`, `shouldRefreshShow` con opciones; `APP_VERSION` v6).
- `index.html` (la actualización incluye las terminadas pendientes de auditoría v6 pese a la caché de 18 h, marca de auditoría solo si era terminada al comprobarla, aviso con conteo en biblioteca y ficha, marca v6).
- `sw.js` (caché `bingetracker-v6`).
- `MEJORA.md` (esta sección).

### Pruebas

- `node --check` OK en `app-core.js`, `sw.js` y los 3 scripts inline de `index.html`; sin ids duplicados (170 ids).
- Servidor local: `/`, `/index.html`, `/app-core.js`, `/sw.js` y `/manifest.json` dan 200, y la raíz ya sirve la marca v6.
- Lógica pura en Node: **21/21 pasadas** (terminada con emitidos sin ver antiguos vuelve a viendo, también sin base previa; terminada al día con futuros se queda; futuro sin ver no cuenta; abandonada no se toca; manual emitido sin ver cuenta y manual futuro no; primera comprobación v6 revisa terminadas con caché reciente y sin entrada previa; ya auditada respeta las 18 h y pasadas se revisa; viendo/abandonada con caché reciente no se fuerzan; aviso de una y de varias con conteo; «sin comenzar» conserva su regla; marca v6).
- **No probado:** con la cuenta y biblioteca reales de Víctor (sin credenciales): que sus terminadas con episodios sin ver pasen a «Viendo» nada más entrar con la v6 queda para su prueba tras subir/fusionar o por ZIP. Cómo probarlo: entrar en la app y mirar el filtro «Viendo» de la biblioteca (debe salir el aviso con cuántas han vuelto), y comprobar que en «Terminadas» solo quedan las que están al día.

---

## Ronda 7 — especiales y número absoluto: Sendokai llega al 59

Trabajo local en la rama `mejora-v7`, creada desde `origin/main` (Ronda 6 ya fusionada, PR #6). Sin push a GitHub, sin fusionar y sin tocar `main`.

### Lo que reportó Víctor tras probar la v6

En Desafío Champions Sendokai la app llegaba hasta el episodio 57 porque no contaba «Sendokai Sengate», que para él son los episodios 53 y 54 absolutos; tendría que llegar a 59. Es la serie de su infancia y quiere que esa esté bien. Verificado: TVMaze (id 95128) tiene 57 episodios regulares (T1 26 + T2 26 + T3 5) y ni siquiera tiene Sengate como especial (`episodes?specials=1` devuelve los mismos 57). Sengate se estrenó el 31 de mayo de 2025 como especial puente entre la T2 y la T3.

### Qué cambia

- **Especiales de TVMaze incluidos:** los episodios se piden con `episodes?specials=1`. TVMaze marca cada especial con `number: null` y un tipo: `significant_special` (importante para la trama) o `insignificant_special` (resúmenes, clips y extras). Solo cuentan los **significativos**; meter también los insignificantes dispararía totales (Doctor Who pasaría de 153 a 254) y rompería el progreso de todo el mundo. Los significativos se normalizan a temporada 0 con número correlativo por orden de emisión («Especial 1», «Especial 2»…) y se tratan en toda la app: sección «Especiales» en la ficha (en su sitio cronológico entre temporadas), progreso y total, siguiente episodio del dashboard, próximos estrenos (con distintivo «Especial», sin contar como estreno de temporada), detección de episodios nuevos, estadísticas de pendientes, marcar temporada/serie y terminadas que vuelven a «viendo» si un especial emitido está sin ver.
- **Efecto sobre el progreso existente (documentado):** al entrar con la v7, el total de las series con especiales significativos en TVMaze crece y su porcentaje puede bajar; una terminada con un especial emitido sin ver vuelve a «viendo». La primera comprobación con la v7 revisa todas las series aunque su última comprobación sea reciente (marca `specialsAudit: 'v7'` en `localStorage`, nunca en Firestore), pero los especiales antiguos entran en la base en silencio: no salta el aviso de «episodios nuevos» por ellos. Después, cadencia normal de 18 h.
- **Episodios manuales especiales:** el formulario de episodio manual tiene ahora desplegable de tipo, «Episodio normal» o «Especial». Un especial manual es temporada 0, propone el siguiente número de especial libre (así Sengate parte 1 y 2 salen seguidos), va a la sección «Especiales», se marca/valora/edita/borra igual que los demás, su título no se traduce y cuenta en el total y en el número absoluto según su fecha. La deduplicación sigue por temporada+número también en especiales: si TVMaze publica luego ese especial, manda el oficial (Especial 1 contra manual 0:1), el manual queda oculto sin borrarse y su visto/valoración pasan al oficial.
- **Número absoluto:** cada episodio lleva su número absoluto contando en orden de emisión (regulares + especiales de TVMaze + manuales; a igual día, el regular antes que el especial y luego por temporada/número; sin fecha, al final). Se enseña en la tarjeta del episodio («T3E5 · nº 59», «Especial 1 · nº 53»), en el modal de episodio, en «Continuar viendo» y el total de la serie lo refleja. El anterior «#global» solo contaba regulares con fecha y se ha sustituido por este número. «Marcar anteriores» y los pendientes de próximos estrenos también van por número absoluto, así un especial puente cuenta como anterior.
- **Rendimiento (Ronda 5):** TVMaze no permite embeber los especiales en la ficha, así que la carga de una serie pide en paralelo la ficha y una sola lista de episodios con especiales (sin pedir los regulares por separado). Sigue siendo una sola carga por serie, compartida entre dashboard, detalle, estadísticas y actualización, cacheada en sesión y con timeout de 12 s; la actualización automática espacia las series a 600 ms. Traducción como hasta ahora: títulos de serie nunca, episodios sí, manuales no. Recarga dentro de la serie y copia de seguridad sin cambios (los especiales manuales ya viajaban en `customEpisodes` con temporada 0; copias antiguas compatibles).

### Cómo añade Víctor Sengate (tras subir/fusionar o por ZIP)

1. Abrir la ficha de Desafío Champions Sendokai y pulsar «Añadir episodio manual».
2. Tipo: «Especial». Número: 1 (sale propuesto). Título: «Sendokai Sengate (1)» o como prefiera llamarlo. Fecha: 31/05/2025. Guardar.
3. Repetir con número 2, título «Sendokai Sengate (2)» y la misma fecha 31/05/2025.
4. Resultado: sección «Especiales» entre la Temporada 2 y la 3, Especial 1 = nº 53, Especial 2 = nº 54, T3E1 = nº 55 y T3E5 = nº 59, con total 59 en biblioteca y ficha. Marcarlos como vistos si ya los vio para que la serie no vuelva a «viendo» por ellos.

### Versión y datos

- Caché del service worker subida a `bingetracker-v7` y marca visible en Perfil: «BingeTracker v7 · 11 dic 2026».
- `firebaseConfig` sin tocar (no aparece en el diff). Sin colecciones, rutas ni campos nuevos: los especiales manuales usan el `customEpisodes` ya existente con temporada 0 y la marca de auditoría vive en `localStorage`. Ninguna función quitada.

### Archivos

- `app-core.js` (lógica pura: `isSpecialEpisode`, `normalizeApiEpisodes`, `compareByAirOrder`, `assignAbsoluteNumbers`, `episodeCode`, `needsSpecialsAudit`, `suppressSpecialsOnFirstAudit`, `SPECIALS_AUDIT_VERSION`; `mergeEpisodes` en orden de emisión con absoluto; próximos estrenos por absoluto con distintivo de especial; `APP_VERSION` v7).
- `index.html` (episodios con especiales en la carga de TVMaze, desplegable de tipo en el modal manual, sección «Especiales» cronológica, insignia con nº absoluto, dashboard/historial/modal con código de especial, auditoría v7 en la actualización, marca v7).
- `sw.js` (caché `bingetracker-v7`).
- `MEJORA.md` (esta sección).

### Pruebas

- `node --check` OK en `app-core.js`, `sw.js` y los 3 scripts inline de `index.html`; sin ids duplicados (172 ids) y todos los `onclick`/`onchange` resuelven.
- Servidor local: `/`, `/index.html`, `/app-core.js`, `/sw.js` y `/manifest.json` dan 200, y la raíz ya sirve la marca v7.
- Lógica pura en Node: **42/42 pasadas** (caso Sendokai: 52 regulares + 2 Sengate manuales de 2025 + 5 de T3 = total 59, Sengate absolutos 53 y 54, T3E1 55 y T3E5 59, orden entre T2 y T3, total guardado actualizado a 59; especial significativo de TVMaze dentro e insignificante fuera, normalizado a Especial 1 con absoluto correcto; manual especial deduplicado contra el especial de TVMaze con visto migrado, y visible si TVMaze no lo tiene; dos especiales manuales conviven; terminada con Sengate sin ver vuelve a viendo, al día se queda y abandonada no resucita; siguiente episodio tras la T2 es Sengate 1; primera auditoría v7 sin aviso de nuevos por especiales y forzando revisión pese a caché reciente, tras ella cadencia 18 h; próximos estrenos con especial futuro, distintivo y pendientes por absoluto; copia con especiales manuales, reimportación y copia v2 antigua sin tocar manuales; sin fecha al final; marca v7).
- **No probado:** con la cuenta y biblioteca reales de Víctor (sin credenciales): añadir Sengate en su ficha, ver el 59 en su móvil y el efecto de los especiales en el resto de su biblioteca quedan para su prueba tras subir/fusionar o por ZIP, con los pasos de arriba.

### Pendiente de decisión de Víctor

1. ¿Subir `mejora-v7` a GitHub como rama de prueba, o fusionarla en `main` para que le llegue a Pages y a la app instalada?

---

## Ronda 8 — especiales que no cuentan para terminar y episodios intercalados de trama

Trabajo local en la rama `mejora-v8`, creada desde `origin/main` (Ronda 7 ya fusionada, PR #7). Sin push a GitHub, sin fusionar y sin tocar `main`.

### Lo que reportó Víctor tras probar la v7

1. «Está bien que los episodios especiales salgan, pero que no cuenten para terminar la serie».
2. «Los episodios de Sendokai Sengate no son especiales porque forman parte de la trama; he intentado añadirlos como episodios normales en la temporada 3 poniéndolos como el 1 y el 2, pero no me deja» (la deduplicación impedía un manual T3E1/T3E2 porque TVMaze ya tiene esos números).

### 1. Especiales visibles, pero no cuentan para terminar

Los especiales (significativos de TVMaze y manuales de temporada 0) siguen saliendo en su sección, se pueden marcar vistos y valorar, salen en próximos estrenos con su distintivo y conservan su número absoluto cronológico. Lo que ya no hacen es contar para terminar la serie (`countsForCompletion`/`countedEpisodes` en `app-core.js`):

- **Progreso y total:** `totalEpisodes` guardado es ahora el total sin especiales; el porcentaje de biblioteca, ficha y perfil público no baja por un especial sin ver ni sube por verlo (los especiales manuales se excluyen del numerador y este se tapa en el total). En la ficha, el círculo de progreso va sobre los episodios emitidos que cuentan.
- **Estado:** una terminada con un especial emitido sin ver ya no vuelve a «viendo»; «sin comenzar» tampoco se mueve por un especial nuevo. Al marcar episodios, la serie se completa al ver todos los que cuentan, aunque quede un especial sin ver.
- **Continuar viendo:** el siguiente episodio obligatorio es el primer emitido sin ver que cuenta; un especial nunca bloquea ni es el siguiente.
- **Pendientes:** ni los «te faltan X por ver» de próximos estrenos ni las estadísticas de episodios/tiempo restantes cuentan especiales. «Marcar anteriores» marca los anteriores que cuentan (intercalados sí, especiales no) y solo se ofrece al marcar un episodio que cuenta.
- **Marcar serie** marca los emitidos que cuentan y avisa de que los especiales no se marcan; marcar la temporada «Especiales» sigue funcionando si quiere marcarlos expresamente, y re-ver (+1) sigue sumando a todo lo emitido.
- **Primera entrada con la v8:** se revisan todas las series aunque la comprobación sea reciente (marca `totalsAudit: 'v8'` en `localStorage`, nunca en Firestore) para recalcular el total sin especiales. Si una serie quedó en «viendo» en la v7 únicamente por un especial sin ver y todos los que cuentan están vistos, en esa auditoría vuelve a «terminada»; fuera de la auditoría no se pisa un «viendo» manual.

### 2. Episodios manuales intercalados de trama

Nuevo tipo en el formulario de episodio manual: **«Intercalado antes de un episodio»**, además de «Episodio normal» y «Especial». Es un episodio normal de trama metido a mano justo antes de un episodio oficial: temporada y «antes del episodio nº» son el destino, y un orden automático coloca varios intercalados ante el mismo episodio (Sengate 1 y 2 salen seguidos).

- Se guarda en el `customEpisodes` ya existente con dos campos **opcionales nuevos**: `insertBefore: true` e `insertOrder`. Los manuales antiguos no los traen y funcionan igual; la copia de seguridad los incluye y las copias antiguas siguen importándose.
- Cuenta como episodio normal en todo: progreso, total, estado, siguiente episodio, pendientes, marcar anteriores/temporada/serie, próximos estrenos e historial.
- Su sitio es la posición elegida, justo antes del episodio destino, aunque la fecha puesta sea otra; si el destino aún no existe en TVMaze, se coloca por fecha. En la ficha va dentro de su temporada, antes del destino, con distintivo «Manual» y código sin número oficial que confundir («T3 · nº 53 · Manual»); en el modal, «Temporada 3 • Intercalado antes del episodio 1 (nº 53)». Se marca, valora, edita y borra igual que los demás, su título no se traduce y al recargar con él abierto se reabre.
- **Deduplicación:** un intercalado convive con su episodio destino oficial (ya no salta el «ya está en TVMaze» al ponerlo antes del T3E1); los manuales normales/especiales corrientes siguen sin duplicar lo que TVMaze publica. Si TVMaze publica algún día ese mismo episodio —como especial con la misma fecha y título, o desplazando la temporada (T3E1/T3E2 pasan a ser Sengate)— el manual queda oculto sin borrarse, manda el oficial y su visto/valoración pasan al oficial, como con el resto de manuales.

### Cómo añade Víctor Sengate ahora (tras subir/fusionar o por ZIP)

Si en la v7 ya añadió Sengate como especiales, que los borre primero (lápiz en su tarjeta → Borrar) y los vuelva a crear como intercalados; al ser episodios manuales nuevos habrá que volver a marcarlos vistos y valorarlos. Después:

1. Abrir la ficha de Desafío Champions Sendokai y pulsar «Añadir episodio manual».
2. Tipo: **«Intercalado antes de un episodio»**. Temporada: **3**. Antes del episodio nº: **1**. Título: «Sendokai Sengate (1)». Fecha: 31/05/2025. Guardar.
3. Repetir igual con título «Sendokai Sengate (2)» y la misma fecha 31/05/2025 (el orden 2 se pone solo).
4. Resultado: dentro de la Temporada 3, antes del T3E1, como «T3 · nº 53 · Manual» y «T3 · nº 54 · Manual»; el T3E1 pasa a nº 55, el T3E5 a nº 59 y el total de la serie a 59, contando para progreso y para terminarla. Marcarlos vistos si ya los vio.

### Versión y datos

- Caché del service worker subida a `bingetracker-v8` y marca visible en Perfil: «BingeTracker v8 · 11 dic 2026».
- `firebaseConfig` sin tocar (no aparece en el diff). Sin colecciones ni rutas nuevas; únicos campos nuevos, opcionales, `insertBefore`/`insertOrder` dentro de `customEpisodes` (y `ins` opcional en entradas del historial para no enseñar un falso T3E1). Ninguna función quitada.

### Archivos

- `app-core.js` (lógica pura: `isInsertedEpisode`, `countsForCompletion`, `countedEpisodes`, intercalados en saneado/fusión/número absoluto/deduplicación por título, total sin especiales, estado sin especiales con auditoría v8, progreso sin especiales, pendientes de estrenos sin especiales; `APP_VERSION` v8).
- `index.html` (tipo Intercalado en el modal con orden automático, especiales fuera de progreso/estado/siguiente/pendientes/marcar serie, auditoría v8 en la actualización, código e historial de intercalado, marca v8).
- `sw.js` (caché `bingetracker-v8`).
- `MEJORA.md` (esta sección).

### Pruebas

- Lógica pura en Node: **33/33 pasadas** (caso Sendokai completo intercalado: total 59, Sengate 53/54, T3E1 55, T3E5 59, posición manda sobre fecha, progreso cuenta Sengate y sin él no llega al 100 %; especial sin ver no impide el 100 %, no resucita terminada, no mueve «sin comenzar» ni cuenta como pendiente, y sigue saliendo en próximos estrenos; auditoría v8 devuelve a terminada la que solo tenía un especial sin ver y fuerza revisión pese a caché reciente; intercalado no deduplica contra el T3E1, pero sí queda sustituido si TVMaze publica Sengate como especial de la misma fecha o desplazando la T3, con el visto migrado; manual normal sigue deduplicando; saneado de intercalados y manuales antiguos; copia con intercalados, reimportación y copia v2 antigua compatible; marca v8).
- `node --check` OK en `app-core.js`, `sw.js` y los 3 scripts inline de `index.html`; sin ids duplicados (173 ids) y los `onclick`/`onchange` resuelven.
- Servidor local: `/`, `/index.html`, `/app-core.js`, `/sw.js` y `/manifest.json` dan 200, y la raíz ya sirve la marca v8 con caché `bingetracker-v8`.
- **No probado:** con la cuenta y biblioteca reales de Víctor (sin credenciales): añadir Sengate como intercalado en su ficha, ver el 59 en su móvil y que sus terminadas con especiales sin ver se queden terminadas quedan para su prueba tras subir/fusionar o por ZIP, con los pasos de arriba.

### Pendiente de decisión de Víctor

1. ¿Subir `mejora-v8` a GitHub como rama de prueba, o fusionarla en `main` para que le llegue a Pages y a la app instalada?
