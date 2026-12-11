/*
 * BingeTracker — utilidades puras compartidas (script clásico).
 *
 * Se carga antes del módulo principal para que la navegación guardada pueda
 * aplicarse sin esperar a Firebase y para que estas funciones se puedan
 * probar en Node sin navegador. No contiene credenciales ni accede a datos.
 */
(function (global) {
    'use strict';

    var APP_VERSION = 'v8 · 11 dic 2026';
    var NAV_VIEWS = ['dashboard', 'library', 'search', 'community', 'profile'];
    var LIBRARY_FILTERS = ['all', 'watching', 'planned', 'completed', 'dropped'];
    var LIBRARY_SORTS = ['name', 'progress', 'rating', 'episodes'];
    var COMMUNITY_TABS = ['following', 'search'];
    var DETAIL_TABS = ['eps', 'comm', 'sim'];
    var SHOW_STATUSES = ['planned', 'watching', 'completed', 'dropped'];
    var CONTENT_LANGUAGES = [
        { code: 'es', label: 'Español' },
        { code: 'en', label: 'English' },
        { code: 'fr', label: 'Français' },
        { code: 'de', label: 'Deutsch' },
        { code: 'it', label: 'Italiano' },
        { code: 'pt', label: 'Português' },
        { code: 'none', label: 'Sin traducir / original' }
    ];
    var TRANSLATABLE_KINDS = ['episode-title', 'episode-summary', 'show-summary'];

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function safeUrl(value, fallback) {
        var url = String(value == null ? '' : value).trim();
        if (!url) return fallback || '';
        if (/^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(url)) return url;
        try {
            var parsed = new URL(url, 'https://example.invalid/');
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return url;
        } catch (e) { /* URL no válida */ }
        return fallback || '';
    }

    function finiteNumber(value, fallback) {
        var n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }

    // Ids de episodio: numéricos de TVMaze o manuales «manual-<... >» (Ronda 4).
    function isManualEpisodeId(value) {
        return typeof value === 'string' && /^manual-[A-Za-z0-9_-]{1,64}$/.test(value);
    }

    function normalizeEpisodeId(value) {
        if (isManualEpisodeId(value)) return value;
        var n = Number(value);
        return Number.isSafeInteger(n) && n > 0 ? n : null;
    }

    function normalizeNavState(raw) {
        var state = raw && typeof raw === 'object' ? raw : {};
        var detailShowId = Number(state.detailShowId);
        return {
            v: 1,
            uid: typeof state.uid === 'string' && state.uid ? state.uid : null,
            view: NAV_VIEWS.indexOf(state.view) >= 0 ? state.view : 'dashboard',
            libraryFilter: LIBRARY_FILTERS.indexOf(state.libraryFilter) >= 0 ? state.libraryFilter : 'watching',
            libraryQuery: typeof state.libraryQuery === 'string' ? state.libraryQuery.slice(0, 120) : '',
            librarySort: LIBRARY_SORTS.indexOf(state.librarySort) >= 0 ? state.librarySort : 'name',
            communityTab: COMMUNITY_TABS.indexOf(state.communityTab) >= 0 ? state.communityTab : 'following',
            detailShowId: Number.isSafeInteger(detailShowId) && detailShowId > 0 ? detailShowId : null,
            detailTab: DETAIL_TABS.indexOf(state.detailTab) >= 0 ? state.detailTab : 'eps',
            detailEpisodeId: normalizeEpisodeId(state.detailEpisodeId),
            publicProfileUid: typeof state.publicProfileUid === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(state.publicProfileUid) ? state.publicProfileUid : null,
            updatedAt: finiteNumber(state.updatedAt, 0)
        };
    }

    function parseNavState(json) {
        if (!json) return null;
        try { return normalizeNavState(JSON.parse(json)); } catch (e) { return null; }
    }

    // Ronda 5: plan de restauración al recargar. Solo se reabre lo guardado
    // si era de este usuario (o no tenía dueño, compatibilidad antigua).
    function restoreNavPlan(rawState, uid) {
        var state = normalizeNavState(rawState);
        var mine = !state.uid || (uid && state.uid === uid);
        return {
            view: state.view,
            detailShowId: mine ? state.detailShowId : null,
            detailTab: state.detailTab,
            detailEpisodeId: mine && state.detailShowId ? state.detailEpisodeId : null,
            publicProfileUid: mine ? state.publicProfileUid : null
        };
    }

    // Al arrancar, el detalle guardado aún no está abierto (current* es
    // null): persistir en ese momento NO debe borrarlo. Esta función mezcla
    // lo vivo con lo pendiente de restaurar; lo vivo manda si existe.
    function navOverlayForPersist(live, pending) {
        var current = live && typeof live === 'object' ? live : {};
        var waiting = pending && typeof pending === 'object' ? pending : {};
        return {
            detailShowId: current.detailShowId != null ? current.detailShowId
                : (waiting.detailShowId != null ? waiting.detailShowId : null),
            detailEpisodeId: current.detailEpisodeId != null ? current.detailEpisodeId
                : (waiting.detailShowId != null && waiting.detailEpisodeId != null ? waiting.detailEpisodeId : null),
            publicProfileUid: current.publicProfileUid != null ? current.publicProfileUid
                : (waiting.publicProfileUid != null ? waiting.publicProfileUid : null)
        };
    }

    // Agrupa llamadas seguidas en una sola ejecución (debounce) y permite
    // cancelarla. Para buscadores y re-renders que llegan en ráfaga.
    function debounce(fn, waitMs) {
        var timer = null;
        var lastArgs = null;
        var lastThis = null;
        function debounced() {
            lastArgs = arguments;
            lastThis = this;
            if (timer) clearTimeout(timer);
            timer = setTimeout(function () {
                timer = null;
                fn.apply(lastThis, lastArgs);
            }, Math.max(0, finiteNumber(waitMs, 200)));
        }
        debounced.cancel = function () {
            if (timer) clearTimeout(timer);
            timer = null;
        };
        debounced.pending = function () { return timer !== null; };
        return debounced;
    }

    // Como debounce pero sin posponer indefinidamente: la primera llamada
    // programa la ejecución y las siguientes, hasta que se ejecute, se
    // agrupan en esa misma. Para snapshots de Firestore en ráfaga.
    function coalesce(fn, waitMs) {
        var timer = null;
        function scheduled() {
            if (timer) return false;
            timer = setTimeout(function () {
                timer = null;
                fn();
            }, Math.max(0, finiteNumber(waitMs, 200)));
            return true;
        }
        scheduled.cancel = function () {
            if (timer) clearTimeout(timer);
            timer = null;
        };
        scheduled.pending = function () { return timer !== null; };
        return scheduled;
    }


    function normalizeContentLanguage(value) {
        var code = String(value == null ? '' : value).trim().toLowerCase().replace('_', '-');
        if (code === 'original' || code === 'sin-traducir') code = 'none';
        code = code.split('-')[0];
        return CONTENT_LANGUAGES.some(function (item) { return item.code === code; }) ? code : null;
    }

    function detectSourceLanguage(text) {
        // Kana y kanji: los títulos/resúmenes japoneses de TVMaze se traducen desde ja.
        return /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(String(text || '')) ? 'ja' : 'en';
    }

    function shouldTranslateContent(kind, language) {
        var target = normalizeContentLanguage(language);
        return !!target && target !== 'none' && TRANSLATABLE_KINDS.indexOf(kind) >= 0;
    }

    function splitTextForTranslation(text, maxLength) {
        var max = Math.max(50, Math.min(450, Math.floor(finiteNumber(maxLength, 450))));
        var clean = String(text == null ? '' : text).replace(/\r\n?/g, '\n').trim();
        if (!clean) return [];
        if (clean.length <= max) return [clean];
        var sentences = clean.match(/[^.!?。！？\n]+[.!?。！？]+["'”’)]*\s*|[^.!?。！？\n]+(?:\n+|$)/g) || [clean];
        var chunks = [];
        var current = '';
        function pushCurrent() {
            if (current.trim()) chunks.push(current.trim());
            current = '';
        }
        sentences.forEach(function (rawSentence) {
            var sentence = String(rawSentence || '').trim();
            if (!sentence) return;
            while (sentence.length > max) {
                var room = max - (current ? current.length + 1 : 0);
                if (room < 50) { pushCurrent(); room = max; }
                var cut = sentence.lastIndexOf(' ', room);
                if (cut < Math.floor(room * 0.5)) cut = room;
                var piece = sentence.slice(0, cut).trim();
                current = current ? current + ' ' + piece : piece;
                pushCurrent();
                sentence = sentence.slice(cut).trim();
            }
            if (!sentence) return;
            if (current && current.length + 1 + sentence.length > max) pushCurrent();
            current = current ? current + ' ' + sentence : sentence;
        });
        pushCurrent();
        return chunks;
    }

    function translationCacheKey(text, sourceLanguage, targetLanguage) {
        var value = String(text == null ? '' : text);
        var source = String(sourceLanguage || 'en').toLowerCase();
        var target = normalizeContentLanguage(targetLanguage) || String(targetLanguage || '').toLowerCase();
        var fnv = 0x811c9dc5;
        var djb = 5381;
        for (var i = 0; i < value.length; i++) {
            var code = value.charCodeAt(i);
            fnv ^= code;
            fnv = Math.imul(fnv, 0x01000193) >>> 0;
            djb = ((djb << 5) + djb + code) >>> 0;
        }
        return 'bingetracker_translation_v2:' + source + ':' + target + ':' + fnv.toString(36) + '-' + djb.toString(36) + ':' + value.length;
    }

    function parseMyMemoryResponse(data) {
        if (!data || typeof data !== 'object') return null;
        var status = Number(data.responseStatus);
        var translated = data.responseData && typeof data.responseData.translatedText === 'string'
            ? data.responseData.translatedText.trim() : '';
        if (!translated) return null;
        if (status && status !== 200) return null;
        if (/MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID (?:SOURCE|TARGET) LANGUAGE|NO QUERY SPECIFIED/i.test(translated)) return null;
        return translated
            .replace(/&quot;/g, '"')
            .replace(/&#39;|&apos;/g, "'")
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&amp;/g, '&');
    }

    function showProgress(show) {
        var map = show && show.episodesWatched && typeof show.episodesWatched === 'object' ? show.episodesWatched : {};
        // Ronda 8: los especiales se ven y se pueden marcar, pero no
        // cuentan para terminar la serie ni para el progreso. Los
        // especiales manuales se conocen por customEpisodes (temporada
        // 0) y se excluyen del numerador; totalEpisodes ya es el total
        // sin especiales (computeShowRefresh). Un especial de TVMaze
        // marcado no se puede distinguir aquí sin pedir la ficha, así
        // que el numerador se tapa en el total para no pasar del 100 %.
        var manualSpecialIds = {};
        (show && Array.isArray(show.customEpisodes) ? show.customEpisodes : []).forEach(function (ep) {
            if (ep && finiteNumber(ep.season, -1) === 0 && ep.id) manualSpecialIds[String(ep.id)] = true;
        });
        var watched = Object.keys(map).filter(function (k) {
            return Number(map[k]) > 0 && !manualSpecialIds[k];
        }).length;
        var total = Math.max(1, finiteNumber(show && show.totalEpisodes, 1));
        watched = Math.min(watched, total);
        return { watched: watched, total: total, pct: Math.min(100, Math.round((watched / total) * 100)) };
    }

    function filterAndSortShows(shows, filter, query, sort) {
        var q = String(query || '').trim().toLocaleLowerCase('es-ES');
        var result = (Array.isArray(shows) ? shows : []).filter(function (show) {
            if (!show || typeof show !== 'object') return false;
            if (filter && filter !== 'all' && show.status !== filter) return false;
            return !q || String(show.name || '').toLocaleLowerCase('es-ES').indexOf(q) >= 0;
        });
        result.sort(function (a, b) {
            if (sort === 'progress') return showProgress(b).pct - showProgress(a).pct || String(a.name || '').localeCompare(String(b.name || ''), 'es');
            if (sort === 'rating') return finiteNumber(b.rating, 0) - finiteNumber(a.rating, 0) || String(a.name || '').localeCompare(String(b.name || ''), 'es');
            if (sort === 'episodes') return showProgress(b).watched - showProgress(a).watched || String(a.name || '').localeCompare(String(b.name || ''), 'es');
            return String(a.name || '').localeCompare(String(b.name || ''), 'es');
        });
        return result;
    }

    // --- Ronda 4: episodios manuales y actualización desde TVMaze ---
    // TVMaze a veces tarda en publicar episodios (p. ej. Sendokai T3) y el
    // usuario no puede editarlo allí. Los episodios manuales viven en un
    // campo opcional nuevo `customEpisodes` del documento de la serie.
    function sanitizeCustomEpisode(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        if (!isManualEpisodeId(raw.id)) return null;
        var season = Math.floor(finiteNumber(raw.season, -1));
        var number = Math.floor(finiteNumber(raw.number, 0));
        if (season < 0 || season > 100 || number < 1 || number > 10000) return null;
        var airdate = typeof raw.airdate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.airdate) ? raw.airdate : '';
        if (airdate) {
            var parsed = new Date(airdate + 'T12:00:00');
            if (isNaN(parsed.getTime())) airdate = '';
        }
        var clean = {
            id: raw.id,
            season: season,
            number: number,
            name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 300) : 'Episodio ' + number,
            airdate: airdate
        };
        // Ronda 8: episodio normal intercalado antes de un episodio
        // oficial (p. ej. Sendokai Sengate antes del T3E1). season/number
        // son la temporada y el episodio ANTES del que va; insertOrder
        // ordena varios intercalados ante el mismo episodio. Campos
        // opcionales: los manuales antiguos no los traen y van igual.
        if (raw.insertBefore === true && season >= 1) {
            clean.insertBefore = true;
            clean.insertOrder = Math.min(1000, Math.max(1, Math.floor(finiteNumber(raw.insertOrder, 1))));
        }
        return clean;
    }

    function sanitizeCustomEpisodes(raw) {
        if (!Array.isArray(raw)) return [];
        var byId = {};
        var bySeasonNumber = {};
        var result = [];
        raw.forEach(function (item) {
            var ep = sanitizeCustomEpisode(item);
            if (!ep || byId[ep.id]) return;
            var key = ep.insertBefore
                ? 'ins:' + ep.season + ':' + ep.number + ':' + ep.insertOrder
                : ep.season + ':' + ep.number;
            if (bySeasonNumber[key]) return;
            byId[ep.id] = true;
            bySeasonNumber[key] = true;
            result.push(ep);
        });
        return result.sort(compareCustomEpisodes);
    }

    function compareCustomEpisodes(a, b) {
        // Intercalados ante el mismo episodio, por su orden; el resto,
        // por temporada/número como siempre.
        var aKey = a && a.insertBefore ? finiteNumber(a.number, 0) - 0.5 + finiteNumber(a.insertOrder, 1) / 10000 : finiteNumber(a && a.number, 0);
        var bKey = b && b.insertBefore ? finiteNumber(b.number, 0) - 0.5 + finiteNumber(b.insertOrder, 1) / 10000 : finiteNumber(b && b.number, 0);
        var seasonDiff = finiteNumber(a && a.season, 0) - finiteNumber(b && b.season, 0);
        if (seasonDiff) return seasonDiff;
        if (aKey !== bKey) return aKey - bKey;
        return String((a && a.airdate) || '').localeCompare(String((b && b.airdate) || ''));
    }

    function compareEpisodes(a, b) {
        var seasonDiff = finiteNumber(a && a.season, 0) - finiteNumber(b && b.season, 0);
        if (seasonDiff) return seasonDiff;
        var aNumber = a && a.number != null ? finiteNumber(a.number, 999999) : 999999;
        var bNumber = b && b.number != null ? finiteNumber(b.number, 999999) : 999999;
        if (aNumber !== bNumber) return aNumber - bNumber;
        return String((a && a.airdate) || '').localeCompare(String((b && b.airdate) || ''));
    }

    function episodeSeasonNumberKey(ep) {
        if (!ep || ep.number == null) return null;
        return finiteNumber(ep.season, 0) + ':' + finiteNumber(ep.number, 0);
    }

    // --- Ronda 7: especiales y número absoluto ---
    // TVMaze publica los especiales con `number: null`, la temporada a la
    // que pertenecen y un tipo: `significant_special` (importante para la
    // trama, p. ej. un especial puente entre temporadas) o
    // `insignificant_special` (resúmenes, clips y extras). Solo cuentan
    // los significativos: meter también los insignificantes dispararía
    // el total de series como Doctor Who (+101) y rompería el progreso
    // de todo el mundo. Los manuales de temporada 0 son especiales.
    function isSpecialEpisode(ep) {
        if (!ep || typeof ep !== 'object') return false;
        return ep.isSpecial === true
            || ep.type === 'significant_special'
            || ep.type === 'insignificant_special'
            || finiteNumber(ep.season, -1) === 0;
    }

    // Ronda 8: intercalado = episodio normal de trama metido a mano
    // antes de un episodio oficial (Sengate antes del T3E1). Cuenta
    // como un episodio normal en todo: progreso, total y absoluto.
    function isInsertedEpisode(ep) {
        return !!(ep && typeof ep === 'object' && ep.insertBefore === true && finiteNumber(ep.season, 0) >= 1);
    }

    // Ronda 8: los especiales salen y se pueden marcar/valorar, pero
    // NO cuentan para terminar la serie: ni progreso, ni estado, ni
    // siguiente episodio obligatorio, ni pendientes que bloqueen.
    function countsForCompletion(ep) {
        return !!ep && !isSpecialEpisode(ep);
    }

    function countedEpisodes(episodes) {
        return (Array.isArray(episodes) ? episodes : []).filter(countsForCompletion);
    }

    function isCountedApiEpisode(ep) {
        if (!ep || typeof ep !== 'object' || normalizeEpisodeId(ep.id) === null) return false;
        return !ep.type || ep.type === 'regular' || ep.type === 'significant_special';
    }

    // Instante de emisión para ordenar: airstamp si existe; si no, el día
    // de calendario a mediodía UTC (solo ordena, no se enseña como hora).
    function episodeAirTimestamp(ep) {
        if (!ep) return null;
        if (ep.airstamp) {
            var stamp = Date.parse(ep.airstamp);
            if (Number.isFinite(stamp)) return stamp;
        }
        var parts = parseAirdateParts(ep.airdate);
        return parts ? Date.UTC(parts.year, parts.month - 1, parts.day, 12) : null;
    }

    // Orden de emisión: primero los fechados por instante; a igual día,
    // el regular antes que el especial y luego por temporada/número (así
    // dos partes de un especial el mismo día van en su orden). Los sin
    // fecha van al final por temporada/número (especiales los últimos).
    function compareByAirOrder(a, b) {
        var aTime = episodeAirTimestamp(a);
        var bTime = episodeAirTimestamp(b);
        if (aTime !== null && bTime !== null && aTime !== bTime) return aTime - bTime;
        if (aTime !== null && bTime === null) return -1;
        if (aTime === null && bTime !== null) return 1;
        var aSpecial = isSpecialEpisode(a) ? 1 : 0;
        var bSpecial = isSpecialEpisode(b) ? 1 : 0;
        if (aTime !== null && aSpecial !== bSpecial) return aSpecial - bSpecial;
        // Intercalados el mismo día que su episodio destino: antes que él
        // y entre ellos por insertOrder.
        var aInserted = isInsertedEpisode(a);
        var bInserted = isInsertedEpisode(b);
        if (aInserted && bInserted
            && finiteNumber(a.season, 0) === finiteNumber(b.season, 0)
            && finiteNumber(a.number, 0) === finiteNumber(b.number, 0)) {
            return finiteNumber(a.insertOrder, 1) - finiteNumber(b.insertOrder, 1);
        }
        if (aInserted && !bInserted
            && finiteNumber(a.season, 0) === finiteNumber(b && b.season, 0)
            && finiteNumber(a.number, 0) === finiteNumber(b && b.number, 0)) return -1;
        if (bInserted && !aInserted
            && finiteNumber(b.season, 0) === finiteNumber(a && a.season, 0)
            && finiteNumber(b.number, 0) === finiteNumber(a && a.number, 0)) return 1;
        var aSeason = finiteNumber(a && a.season, 0) || 9999;
        var bSeason = finiteNumber(b && b.season, 0) || 9999;
        if (aSeason !== bSeason) return aSeason - bSeason;
        var aNumber = a && a.number != null ? finiteNumber(a.number, 999999) : 999999;
        var bNumber = b && b.number != null ? finiteNumber(b.number, 999999) : 999999;
        if (aNumber !== bNumber) return aNumber - bNumber;
        return String((a && a.id) || '').localeCompare(String((b && b.id) || ''));
    }

    // Número absoluto (1, 2, 3…) contando en orden de emisión: regulares,
    // especiales de TVMaze y manuales. Es el número que Víctor espera:
    // Sendokai con sus dos Sengate manuales llega al 59, no al 57.
    function assignAbsoluteNumbers(episodes) {
        var sorted = (Array.isArray(episodes) ? episodes : []).slice().sort(compareByAirOrder);
        // Un intercalado va justo antes de su episodio destino aunque la
        // fecha puesta sea otra: su sitio es la posición elegida. Así
        // Sengate queda 53/54 y el T3E1 pasa a 55. Si el destino aún no
        // existe en TVMaze, se queda donde lo pone su fecha.
        var inserted = sorted.filter(isInsertedEpisode);
        if (inserted.length) {
            var rest = sorted.filter(function (ep) { return !isInsertedEpisode(ep); });
            inserted.slice().sort(function (a, b) {
                return finiteNumber(a.season, 0) - finiteNumber(b.season, 0)
                    || finiteNumber(a.number, 0) - finiteNumber(b.number, 0)
                    || finiteNumber(a.insertOrder, 1) - finiteNumber(b.insertOrder, 1);
            }).forEach(function (ep) {
                var targetIndex = rest.findIndex(function (other) {
                    return !isInsertedEpisode(other) && !isSpecialEpisode(other)
                        && finiteNumber(other.season, 0) === finiteNumber(ep.season, 0)
                        && finiteNumber(other.number, 0) === finiteNumber(ep.number, 0);
                });
                if (targetIndex >= 0) { rest.splice(targetIndex, 0, ep); return; }
                // Sin destino todavía: en su sitio por fecha de emisión.
                var byDate = rest.findIndex(function (other) { return compareByAirOrder(ep, other) < 0; });
                if (byDate >= 0) rest.splice(byDate, 0, ep);
                else rest.push(ep);
            });
            sorted = rest;
        }
        sorted.forEach(function (ep, index) { if (ep) ep.absoluteNumber = index + 1; });
        return sorted;
    }

    // Normaliza los episodios de TVMaze: fuera los especiales
    // insignificantes; los significativos pasan a temporada 0 con número
    // correlativo por orden de emisión (Especial 1, 2…), conservando la
    // temporada original. Así un manual especial 0:1 se deduplica contra
    // el primer especial que TVMaze publique, igual que un regular.
    function normalizeApiEpisodes(apiEpisodes) {
        var counted = (Array.isArray(apiEpisodes) ? apiEpisodes : []).filter(isCountedApiEpisode);
        var specials = counted.filter(function (ep) { return ep.type === 'significant_special'; })
            .slice().sort(compareByAirOrder);
        var specialNumbers = {};
        specials.forEach(function (ep, index) { specialNumbers[String(ep.id)] = index + 1; });
        return counted.map(function (ep) {
            var copy = {};
            Object.keys(ep).forEach(function (key) { copy[key] = ep[key]; });
            if (ep.type === 'significant_special') {
                copy.originalSeason = finiteNumber(ep.season, 0);
                copy.season = 0;
                copy.number = specialNumbers[String(ep.id)];
                copy.isSpecial = true;
            }
            return copy;
        });
    }

    // Manuales que TVMaze ya publica con la misma temporada+número: quedan
    // ocultos (no se borran; si TVMaze retirara el episodio, reaparecen).
    // Vale también para especiales: manual 0:1 contra el Especial 1 de
    // TVMaze ya normalizado.
    // Título normalizado para reconocer un intercalado si TVMaze lo
    // publica algún día: sin acentos ni signos y sin la parte final
    // («Sendokai Sengate (1)» y «Sendokai Sengate» comparten base).
    function episodeTitleBase(name) {
        return String(name || '').toLocaleLowerCase('es-ES')
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/\(\s*(?:parte\s*)?\d+\s*\)\s*$/, '')
            .replace(/\bparte\s*\d+\s*$/, '')
            .replace(/[^a-z0-9]+/g, ' ')
            .trim();
    }

    function episodeTitlePart(name) {
        var match = /\(\s*(?:parte\s*)?(\d+)\s*\)\s*$/.exec(String(name || ''))
            || /\bparte\s*(\d+)\s*$/i.exec(String(name || ''));
        return match ? Number(match[1]) : null;
    }

    function findSupersededCustomEpisodes(apiEpisodes, customEpisodes) {
        var api = normalizeApiEpisodes(apiEpisodes);
        var apiKeys = {};
        api.forEach(function (ep) {
            var key = episodeSeasonNumberKey(ep);
            if (key) apiKeys[key] = ep;
        });
        var result = [];
        sanitizeCustomEpisodes(customEpisodes).forEach(function (ep) {
            if (!ep.insertBefore) {
                var byKey = apiKeys[episodeSeasonNumberKey(ep)];
                if (byKey) result.push({ custom: ep, apiEpisode: byKey });
                return;
            }
            // Un intercalado NO se deduplica contra su episodio destino
            // (T3E1 oficial): es otro episodio de trama. Solo queda
            // sustituido si TVMaze publica ese mismo episodio, como
            // especial o desplazando la temporada: mismo título base
            // (y misma parte si ambos la dicen) y, si el oficial es un
            // especial, además misma fecha de emisión. Así su visto y
            // su valoración pasan al oficial y no se duplica.
            var base = episodeTitleBase(ep.name);
            if (!base) return;
            var part = episodeTitlePart(ep.name);
            var match = api.find(function (official) {
                if (episodeTitleBase(official.name) !== base) return false;
                var officialPart = episodeTitlePart(official.name);
                if (part !== null && officialPart !== null && part !== officialPart) return false;
                if (isSpecialEpisode(official)) {
                    return !!ep.airdate && official.airdate === ep.airdate;
                }
                return true;
            });
            if (match) result.push({ custom: ep, apiEpisode: match });
        });
        return result;
    }

    // Lista única para la interfaz: TVMaze (con especiales significativos)
    // + manuales visibles, en orden de emisión y con número absoluto.
    function mergeEpisodes(apiEpisodes, customEpisodes) {
        var api = normalizeApiEpisodes(apiEpisodes);
        var supersededIds = {};
        findSupersededCustomEpisodes(apiEpisodes, customEpisodes).forEach(function (pair) {
            supersededIds[pair.custom.id] = true;
        });
        var manual = sanitizeCustomEpisodes(customEpisodes)
            .filter(function (ep) { return !supersededIds[ep.id]; })
            .map(function (ep) {
                var mapped = {
                    id: ep.id, season: ep.season, number: ep.number, name: ep.name,
                    airdate: ep.airdate || null, summary: '', image: null,
                    isCustom: true, isSpecial: ep.season === 0
                };
                if (ep.insertBefore) {
                    mapped.insertBefore = true;
                    mapped.insertOrder = ep.insertOrder;
                }
                return mapped;
            });
        return assignAbsoluteNumbers(api.concat(manual));
    }

    // Si un manual queda sustituido por TVMaze, su «visto» pasa al episodio
    // de TVMaze (se conserva el mayor contador; nunca se pierde progreso).
    function migrateWatchedForSuperseded(episodesWatched, apiEpisodes, customEpisodes) {
        var map = {};
        if (episodesWatched && typeof episodesWatched === 'object' && !Array.isArray(episodesWatched)) {
            Object.keys(episodesWatched).forEach(function (key) { map[key] = episodesWatched[key]; });
        }
        var changed = false;
        findSupersededCustomEpisodes(apiEpisodes, customEpisodes).forEach(function (pair) {
            var manualCount = Math.floor(finiteNumber(map[pair.custom.id], 0));
            var apiKey = String(pair.apiEpisode.id);
            var apiCount = Math.floor(finiteNumber(map[apiKey], 0));
            if (manualCount > apiCount) {
                map[apiKey] = manualCount;
                changed = true;
            }
        });
        return { episodesWatched: map, changed: changed };
    }

    function isAiredEpisode(ep, now) {
        if (!ep) return false;
        var current = now instanceof Date ? now : new Date();
        if (ep.airstamp) {
            var stamp = Date.parse(ep.airstamp);
            if (Number.isFinite(stamp)) return stamp <= current.getTime();
        }
        var parts = parseAirdateParts(ep.airdate);
        if (!parts) return false;
        // Sin hora: cuenta como emitido si su día ya llegó (hora local),
        // sin el desfase de parsear la fecha como UTC.
        var today = Date.UTC(current.getFullYear(), current.getMonth(), current.getDate());
        return Date.UTC(parts.year, parts.month - 1, parts.day) <= today;
    }

    // Episodios emitidos que no estaban en la comprobación anterior. Sin
    // comprobación anterior (null) se crea la base en silencio: [].
    function findNewAiredEpisodes(previousAiredIds, episodes, now) {
        if (!Array.isArray(previousAiredIds)) return [];
        var known = {};
        previousAiredIds.forEach(function (id) { known[String(id)] = true; });
        return (Array.isArray(episodes) ? episodes : []).filter(function (ep) {
            return ep && isAiredEpisode(ep, now) && !known[String(ep.id)];
        });
    }

    var REFRESH_INTERVAL_MS = 18 * 60 * 60 * 1000; // como mucho, cada 18 h por serie

    // Ronda 6: marca de la auditoría completa de terminadas. La primera
    // vez que corre la v6 hay que revisar TODAS las «completed» aunque su
    // última comprobación sea reciente, porque la regla de la Ronda 5
    // dejaba en terminadas las que ya tenían emitidos sin ver de antes.
    var COMPLETED_AUDIT_VERSION = 'v6';

    function needsCompletedAudit(status, stateEntry) {
        return status === 'completed'
            && !(stateEntry && stateEntry.completedAudit === COMPLETED_AUDIT_VERSION);
    }

    // Ronda 7: la primera vez que corre esta versión hay que revisar
    // TODAS las series aunque su última comprobación sea reciente, para
    // que los especiales entren en el total y en el progreso nada más
    // entrar. La marca vive en localStorage, nunca en Firestore.
    var SPECIALS_AUDIT_VERSION = 'v7';

    function needsSpecialsAudit(stateEntry) {
        return !(stateEntry && stateEntry.specialsAudit === SPECIALS_AUDIT_VERSION);
    }

    // En esa primera comprobación los especiales ya emitidos no son
    // «episodios nuevos»: entran en la base en silencio, sin aviso. Sí
    // cuentan para el progreso y para que una terminada con un especial
    // sin ver vuelva a «viendo» (eso lo decide el estado, no el aviso).
    // Ronda 8: la primera vez que corre esta versión hay que revisar
    // TODAS las series para que totalEpisodes pase a ser el total sin
    // especiales (en la v7 los incluía) y para devolver a «terminada»
    // la que solo volvió a «viendo» por un especial sin ver.
    var TOTALS_AUDIT_VERSION = 'v8';

    function needsTotalsAudit(stateEntry) {
        return !(stateEntry && stateEntry.totalsAudit === TOTALS_AUDIT_VERSION);
    }

    function suppressSpecialsOnFirstAudit(freshEpisodes, stateEntry) {
        var list = Array.isArray(freshEpisodes) ? freshEpisodes : [];
        if (!needsSpecialsAudit(stateEntry)) return list;
        return list.filter(function (ep) { return !isSpecialEpisode(ep); });
    }

    function shouldRefreshShow(lastCheckedAt, now, force, opts) {
        if (force) return true;
        if (opts && needsCompletedAudit(opts.status, opts.stateEntry)) return true;
        if (opts && opts.stateEntry && needsSpecialsAudit(opts.stateEntry)) return true;
        if (opts && opts.stateEntry && needsTotalsAudit(opts.stateEntry)) return true;
        var last = finiteNumber(lastCheckedAt, 0);
        var current = now instanceof Date ? now.getTime() : finiteNumber(now, Date.now());
        return !last || current - last >= REFRESH_INTERVAL_MS;
    }

    // Aviso discreto cuando terminadas vuelven a «viendo» (Ronda 6).
    function backToWatchingMessage(names) {
        var list = (Array.isArray(names) ? names : []).filter(Boolean);
        if (!list.length) return '';
        if (list.length === 1) return '«' + list[0] + '» ha vuelto a Viendo porque tiene episodios sin ver';
        return list.length + ' series han vuelto a Viendo porque tienen episodios sin ver';
    }

    // Qué campos guardados hay que actualizar con los datos frescos de
    // TVMaze. Solo devuelve los que cambian; totalEpisodes cuenta también
    // los manuales visibles para que el progreso de biblioteca cuadre.
    function computeShowRefresh(storedShow, apiData, customEpisodes) {
        var stored = storedShow && typeof storedShow === 'object' ? storedShow : {};
        if (!apiData || typeof apiData !== 'object') return { updates: {}, totalEpisodes: finiteNumber(stored.totalEpisodes, 0), mergedEpisodes: [] };
        var apiEpisodes = apiData._embedded && Array.isArray(apiData._embedded.episodes) ? apiData._embedded.episodes : [];
        var merged = mergeEpisodes(apiEpisodes, customEpisodes != null ? customEpisodes : stored.customEpisodes);
        // Ronda 8: el total guardado es el de episodios que cuentan
        // para terminar la serie (sin especiales; los intercalados sí).
        var countedTotal = countedEpisodes(merged).length;
        var updates = {};
        if (finiteNumber(stored.totalEpisodes, -1) !== countedTotal) updates.totalEpisodes = countedTotal;
        if (typeof apiData.name === 'string' && apiData.name.trim() && stored.name !== apiData.name) updates.name = apiData.name.slice(0, 300);
        var image = safeUrl(apiData.image && apiData.image.medium, '');
        if (image && stored.image !== image) updates.image = image;
        var runtime = Math.min(1000, Math.max(1, finiteNumber(apiData.averageRuntime || apiData.runtime, 0)));
        if (runtime > 1 && finiteNumber(stored.runtime, 0) !== runtime) updates.runtime = runtime;
        return { updates: updates, totalEpisodes: countedTotal, mergedEpisodes: merged };
    }

    // Ronda 5, corregida en la Ronda 6 a petición de Víctor: una serie
    // «terminada» con episodios ya emitidos sin ver NO está terminada y
    // vuelve a «viendo» directamente, sean nuevos o de antes. La regla
    // de la Ronda 5 exigía novedad (episodio nuevo desde la última
    // comprobación o total crecido) y dejaba en terminadas las que ya
    // tenían emitidos sin ver.
    // - «dropped» (abandonada) nunca se resucita.
    // - «completed» pasa a «watching» si hay al menos un episodio emitido
    //   sin ver (TVMaze o manual), sin depender de novedad ni del total.
    //   Si todos los emitidos están vistos se queda terminada, aunque
    //   tenga episodios futuros anunciados: los futuros no cuentan.
    // - «planned» con progreso sigue con la regla de la Ronda 5 (solo con
    //   motivo nuevo); sin progreso se queda como está.
    // - El resto no cambia.
    function decideShowStatusAfterRefresh(input) {
        var data = input && typeof input === 'object' ? input : {};
        var status = SHOW_STATUSES.indexOf(data.status) >= 0 ? data.status : 'planned';
        var allEpisodes = Array.isArray(data.episodes) ? data.episodes : [];
        // Ronda 8: solo los episodios que cuentan deciden el estado.
        // Un especial emitido sin ver ni resucita una terminada ni
        // impide terminarla.
        var episodes = countedEpisodes(allEpisodes);
        var watchedMap = data.episodesWatched && typeof data.episodesWatched === 'object' ? data.episodesWatched : {};
        var now = data.now instanceof Date ? data.now : new Date(data.now == null ? Date.now() : data.now);
        var aired = episodes.filter(function (ep) { return ep && isAiredEpisode(ep, now); });
        var unwatchedAired = aired.filter(function (ep) { return !(Number(watchedMap[String(ep.id)]) > 0); });
        var watchedAired = aired.length - unwatchedAired.length;
        var freshIds = Array.isArray(data.freshEpisodeIds) ? data.freshEpisodeIds : null;
        var freshSet = {};
        if (freshIds) freshIds.forEach(function (id) { freshSet[String(id)] = true; });
        var freshUnwatched = freshIds
            ? unwatchedAired.filter(function (ep) { return !!freshSet[String(ep.id)]; }).length
            : 0;
        var hasNewReason = freshIds ? freshUnwatched > 0 : data.totalIncreased === true;
        var result = {
            status: status,
            changed: false,
            reason: 'sin-cambio',
            airedCount: aired.length,
            watchedAiredCount: watchedAired,
            unwatchedAiredCount: unwatchedAired.length,
            freshUnwatchedCount: freshUnwatched
        };
        if (status === 'dropped') { result.reason = 'abandonada-no-se-toca'; return result; }
        if (!unwatchedAired.length) {
            // Auditoría v8 (solo la primera vez): si una serie quedó en
            // «viendo» en la v7 únicamente por un especial sin ver y
            // todos los que cuentan están vistos, vuelve a «terminada».
            // Fuera de la auditoría no se pisa un «viendo» manual.
            var unwatchedSpecials = allEpisodes.filter(function (ep) {
                return ep && isSpecialEpisode(ep) && isAiredEpisode(ep, now)
                    && !(Number(watchedMap[String(ep.id)]) > 0);
            }).length;
            if (data.returnCompletedIfSpecialsOnly === true && status === 'watching'
                && watchedAired > 0 && unwatchedSpecials > 0) {
                result.status = 'completed';
                result.changed = true;
                result.reason = 'solo-especiales-sin-ver';
            }
            return result;
        }
        if (status === 'completed') {
            result.status = 'watching';
            result.changed = true;
            result.reason = 'terminada-con-emitidos-sin-ver';
        } else if (status === 'planned' && watchedAired > 0 && hasNewReason) {
            result.status = 'watching';
            result.changed = true;
            result.reason = 'episodios-nuevos-con-progreso';
        }
        return result;
    }

    // --- Ronda 4 (ampliación): próximos estrenos bien fechados ---
    // TVMaze da airstamp (instante real con zona) en muchos episodios; si no,
    // airdate + airtime en la zona de la cadena/plataforma. Parsear
    // «2026-12-11» con new Date() lo interpreta en UTC y desplaza el día:
    // aquí las fechas sin hora se tratan como día de calendario, sin desfase.
    function parseAirdateParts(value) {
        var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
        if (!match) return null;
        var parts = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
        var check = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
        if (check.getUTCFullYear() !== parts.year || check.getUTCMonth() !== parts.month - 1 || check.getUTCDate() !== parts.day) return null;
        return parts;
    }

    function isValidTimeZone(timeZone) {
        if (!timeZone || typeof timeZone !== 'string') return false;
        try { new Intl.DateTimeFormat('es-ES', { timeZone: timeZone }); return true; } catch (e) { return false; }
    }

    function showTimeZone(apiData) {
        if (!apiData || typeof apiData !== 'object') return null;
        var candidates = [
            apiData.network && apiData.network.country && apiData.network.country.timezone,
            apiData.webChannel && apiData.webChannel.country && apiData.webChannel.country.timezone
        ];
        for (var i = 0; i < candidates.length; i++) {
            if (isValidTimeZone(candidates[i])) return candidates[i];
        }
        return null;
    }

    // Instante UTC de una hora de pared (airdate+airtime) en una zona dada.
    function zonedWallTimeToUtc(parts, hour, minute, timeZone) {
        var guess = Date.UTC(parts.year, parts.month - 1, parts.day, hour, minute);
        if (!isValidTimeZone(timeZone)) return guess;
        for (var i = 0; i < 2; i++) {
            var seen = {};
            new Intl.DateTimeFormat('en-US', {
                timeZone: timeZone, hourCycle: 'h23',
                year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
            }).formatToParts(new Date(guess)).forEach(function (part) { seen[part.type] = Number(part.value); });
            var seenAsUtc = Date.UTC(seen.year, seen.month - 1, seen.day, seen.hour % 24, seen.minute, seen.second);
            var wantedAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, hour, minute);
            var diff = wantedAsUtc - seenAsUtc;
            if (!diff) break;
            guess += diff;
        }
        return guess;
    }

    // { timestamp, hasTime, airdate } o null si el episodio no tiene fecha.
    // Sin hora conocida, timestamp = mediodía UTC del día (solo para ordenar;
    // el día de calendario manda en la agrupación, ver dayDiff).
    function episodeAirInfo(ep, apiData) {
        if (!ep || typeof ep !== 'object') return null;
        if (ep.airstamp) {
            var stamp = Date.parse(ep.airstamp);
            if (Number.isFinite(stamp)) return { timestamp: stamp, hasTime: true, airdate: typeof ep.airdate === 'string' ? ep.airdate : null };
        }
        var parts = parseAirdateParts(ep.airdate);
        if (!parts) return null;
        var timeMatch = /^(\d{1,2}):(\d{2})/.exec(String(ep.airtime || ''));
        if (timeMatch) {
            var hour = Number(timeMatch[1]);
            var minute = Number(timeMatch[2]);
            if (hour <= 23 && minute <= 59) {
                return { timestamp: zonedWallTimeToUtc(parts, hour, minute, showTimeZone(apiData)), hasTime: true, airdate: ep.airdate };
            }
        }
        return { timestamp: Date.UTC(parts.year, parts.month - 1, parts.day, 12), hasTime: false, airdate: ep.airdate };
    }

    function localDateKey(timestamp, timeZone) {
        var options = { year: 'numeric', month: '2-digit', day: '2-digit' };
        if (isValidTimeZone(timeZone)) options.timeZone = timeZone;
        var seen = {};
        new Intl.DateTimeFormat('en-US', options).formatToParts(new Date(timestamp)).forEach(function (part) {
            seen[part.type] = part.value;
        });
        return seen.year + '-' + seen.month + '-' + seen.day;
    }

    function dateKeyToUtcDay(key) {
        var parts = parseAirdateParts(key);
        return parts ? Date.UTC(parts.year, parts.month - 1, parts.day) / 86400000 : null;
    }

    // Días de calendario entre hoy y el estreno, en la zona del usuario.
    // Con hora se usa el día local del instante; sin hora, el propio airdate.
    function episodeDayDiff(info, now, timeZone) {
        if (!info) return null;
        var nowDate = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
        var todayKey = localDateKey(nowDate.getTime(), timeZone);
        var epKey = info.hasTime ? localDateKey(info.timestamp, timeZone) : info.airdate;
        var diff = dateKeyToUtcDay(epKey) - dateKeyToUtcDay(todayKey);
        return Number.isFinite(diff) ? diff : null;
    }

    function countdownLabel(dayDiff) {
        if (dayDiff == null) return '';
        if (dayDiff <= 0) return 'Hoy';
        if (dayDiff === 1) return 'Mañana';
        if (dayDiff < 7) return 'en ' + dayDiff + ' días';
        if (dayDiff < 14) return 'en 1 semana';
        if (dayDiff < 30) return 'en ' + Math.round(dayDiff / 7) + ' semanas';
        if (dayDiff < 60) return 'en 1 mes';
        return 'en ' + Math.round(dayDiff / 30) + ' meses';
    }

    function upcomingBucketKey(dayDiff) {
        if (dayDiff <= 0) return 'today';
        if (dayDiff === 1) return 'tomorrow';
        if (dayDiff <= 7) return 'week';
        return 'later';
    }

    var UPCOMING_BUCKETS = [
        { key: 'today', label: 'Hoy' },
        { key: 'tomorrow', label: 'Mañana' },
        { key: 'week', label: 'Esta semana' },
        { key: 'later', label: 'Más adelante' }
    ];

    function episodeCode(ep) {
        if (isSpecialEpisode(ep)) return 'Especial ' + finiteNumber(ep && ep.number, 0);
        // Intercalado: sin número oficial que confundir con el destino;
        // su sitio lo dice el número absoluto («T3 · nº 53 · Manual»).
        if (isInsertedEpisode(ep)) return 'T' + finiteNumber(ep.season, 0);
        return 'T' + finiteNumber(ep && ep.season, 0) + 'E' + finiteNumber(ep && ep.number, 0);
    }

    // «T3E1–E3» si son consecutivos de la misma temporada; si no, el primero.
    // Los especiales consecutivos van como «Especiales 1–2».
    function episodeRangeLabel(episodes) {
        var eps = (Array.isArray(episodes) ? episodes : []).slice().sort(compareEpisodes);
        if (!eps.length) return '';
        if (eps.length === 1) return episodeCode(eps[0]);
        var first = eps[0];
        var last = eps[eps.length - 1];
        if (eps.some(isInsertedEpisode)) {
            var codes = eps.map(episodeCode);
            return codes.filter(function (code, index) { return codes.indexOf(code) === index; }).join(' + ')
                + (eps.length > 1 ? ' · ' + eps.length + ' episodios' : '');
        }
        var consecutive = eps.every(function (ep, index) {
            return finiteNumber(ep.season, 0) === finiteNumber(first.season, 0)
                && finiteNumber(ep.number, 0) === finiteNumber(first.number, 0) + index;
        });
        if (consecutive && isSpecialEpisode(first)) {
            return 'Especiales ' + finiteNumber(first.number, 0) + '–' + finiteNumber(last.number, 0);
        }
        if (consecutive) return 'T' + finiteNumber(first.season, 0) + 'E' + finiteNumber(first.number, 0) + '–E' + finiteNumber(last.number, 0);
        return episodeCode(first) + ' y ' + (eps.length - 1) + ' más';
    }

    // Construye las tarjetas de próximos estrenos agrupadas por tramo.
    // entries: [{ showId, showName, img, status, apiData, episodes (ya
    // mezclados con manuales), episodesWatched }]. Incluye los de hoy,
    // agrupa varios episodios de la misma serie el mismo día en una tarjeta
    // y calcula cuántos anteriores quedan por ver. Sin series abandonadas.
    function buildUpcomingGroups(entries, now, timeZone) {
        var nowDate = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
        var cards = [];
        (Array.isArray(entries) ? entries : []).forEach(function (entry) {
            if (!entry || entry.status === 'dropped') return;
            var episodes = assignAbsoluteNumbers(Array.isArray(entry.episodes) ? entry.episodes : []);
            var watched = entry.episodesWatched && typeof entry.episodesWatched === 'object' ? entry.episodesWatched : {};
            var byDay = {};
            var dayOrder = [];
            episodes.forEach(function (ep) {
                var info = episodeAirInfo(ep, entry.apiData);
                if (!info) return;
                var dayDiff = episodeDayDiff(info, nowDate, timeZone);
                if (dayDiff == null || dayDiff < 0) return;
                var dayKey = info.hasTime ? localDateKey(info.timestamp, timeZone) : info.airdate;
                if (!byDay[dayKey]) { byDay[dayKey] = { dayDiff: dayDiff, items: [] }; dayOrder.push(dayKey); }
                byDay[dayKey].items.push({ ep: ep, info: info });
            });
            dayOrder.forEach(function (dayKey) {
                var group = byDay[dayKey];
                group.items.sort(function (a, b) {
                    return a.info.timestamp - b.info.timestamp || compareEpisodes(a.ep, b.ep);
                });
                var eps = group.items.map(function (item) { return item.ep; });
                var first = group.items[0];
                // Anteriores ya emitidos (antes de hoy) sin ver que cuentan
                // para terminar (un especial no bloquea): ponerse al día.
                var pendingBefore = episodes.filter(function (ep) {
                    // Ronda 8: un especial anterior sin ver no bloquea
                    // ni cuenta como pendiente para ponerse al día.
                    if (!countsForCompletion(ep)) return false;
                    if (finiteNumber(ep.absoluteNumber, 0) >= finiteNumber(eps[0].absoluteNumber, 0)) return false;
                    if (Number(watched[String(ep.id)]) > 0) return false;
                    var info = episodeAirInfo(ep, entry.apiData);
                    if (!info) return false;
                    var diff = episodeDayDiff(info, nowDate, timeZone);
                    return diff != null && diff < 0;
                }).length;
                cards.push({
                    showId: entry.showId,
                    showName: entry.showName,
                    img: entry.img || '',
                    episodes: eps,
                    firstEpisode: eps[0],
                    episodeCount: eps.length,
                    rangeLabel: episodeRangeLabel(eps),
                    timestamp: first.info.timestamp,
                    hasTime: first.info.hasTime,
                    airdate: first.info.airdate,
                    dayKey: dayKey,
                    dayDiff: group.dayDiff,
                    countdown: countdownLabel(group.dayDiff),
                    bucket: upcomingBucketKey(group.dayDiff),
                    isSeasonPremiere: eps.some(function (ep) { return !isSpecialEpisode(ep) && !isInsertedEpisode(ep) && finiteNumber(ep.number, 0) === 1; }),
                    hasManual: eps.some(function (ep) { return !!ep.isCustom; }),
                    hasSpecial: eps.some(function (ep) { return isSpecialEpisode(ep); }),
                    pendingBefore: pendingBefore
                });
            });
        });
        cards.sort(function (a, b) {
            return a.dayDiff - b.dayDiff
                || a.timestamp - b.timestamp
                || String(a.showName || '').localeCompare(String(b.showName || ''), 'es')
                || compareEpisodes(a.firstEpisode, b.firstEpisode);
        });
        return UPCOMING_BUCKETS.map(function (bucket) {
            return {
                key: bucket.key,
                label: bucket.label,
                cards: cards.filter(function (card) { return card.bucket === bucket.key; })
            };
        }).filter(function (group) { return group.cards.length > 0; });
    }

    // Ejecuta fn sobre items con concurrencia limitada, conservando el
    // orden. Si fn rechaza, ese hueco queda null y el resto sigue.
    function mapWithConcurrency(items, limit, fn) {
        var list = Array.isArray(items) ? items : [];
        var max = Math.max(1, Math.floor(finiteNumber(limit, 3)));
        var results = new Array(list.length);
        var nextIndex = 0;
        function worker() {
            if (nextIndex >= list.length) return Promise.resolve();
            var index = nextIndex++;
            return Promise.resolve()
                .then(function () { return fn(list[index], index); })
                .then(function (value) { results[index] = value; })
                .catch(function () { results[index] = null; })
                .then(worker);
        }
        var workers = [];
        for (var i = 0; i < Math.min(max, list.length); i++) workers.push(worker());
        return Promise.all(workers).then(function () { return results; });
    }

    function sanitizeShow(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        var showId = Number(raw.showId);
        if (!Number.isSafeInteger(showId) || showId <= 0) return null;
        var episodesWatched = {};
        if (raw.episodesWatched && typeof raw.episodesWatched === 'object' && !Array.isArray(raw.episodesWatched)) {
            Object.keys(raw.episodesWatched).forEach(function (episodeId) {
                if (!/^\d+$/.test(episodeId) && !isManualEpisodeId(episodeId)) return;
                var count = Math.floor(finiteNumber(raw.episodesWatched[episodeId], 0));
                if (count > 0 && count <= 1000) episodesWatched[episodeId] = count;
            });
        }
        var show = {
            showId: showId,
            name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 300) : 'Serie ' + showId,
            image: safeUrl(raw.image, ''),
            runtime: Math.min(1000, Math.max(1, finiteNumber(raw.runtime, 30))),
            status: SHOW_STATUSES.indexOf(raw.status) >= 0 ? raw.status : 'planned',
            episodesWatched: episodesWatched,
            rating: Math.min(5, Math.max(0, finiteNumber(raw.rating, 0))),
            totalEpisodes: Math.min(100000, Math.max(0, Math.floor(finiteNumber(raw.totalEpisodes, 0))))
        };
        // Solo si la copia trae la sección: una copia antigua sin
        // customEpisodes no debe borrar los manuales al fusionar.
        if (Array.isArray(raw.customEpisodes)) show.customEpisodes = sanitizeCustomEpisodes(raw.customEpisodes);
        return show;
    }

    function sanitizeEpisodeRating(raw, fallbackId) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        var episodeId = normalizeEpisodeId(raw.episodeId != null ? raw.episodeId : (raw.epId != null ? raw.epId : fallbackId));
        var rating = finiteNumber(raw.rating, 0);
        if (episodeId === null || rating <= 0) return null;
        return { episodeId: episodeId, rating: Math.min(5, Math.max(0, rating)) };
    }

    function sanitizeFollowingUser(raw, fallbackUid) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        var uid = String(raw.uid || fallbackUid || '').trim();
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return null;
        return {
            uid: uid,
            displayName: typeof raw.displayName === 'string' && raw.displayName.trim() ? raw.displayName.slice(0, 200) : 'Usuario',
            photoURL: safeUrl(raw.photoURL, '') || null
        };
    }

    function collectionValues(value) {
        if (Array.isArray(value)) return value.map(function (item) { return { id: null, item: item }; });
        if (value && typeof value === 'object') {
            return Object.keys(value).map(function (id) {
                var item = value[id];
                if (typeof item === 'number') item = { rating: item };
                return { id: id, item: item };
            });
        }
        return null;
    }

    function validateBackupData(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        if (raw.format !== 'bingetracker-backup') return null;
        var source = Array.isArray(raw.shows) ? raw.shows : (raw.shows && typeof raw.shows === 'object' ? Object.values(raw.shows) : null);
        if (!source) return null;
        var byId = {};
        source.forEach(function (item) {
            var show = sanitizeShow(item);
            if (!show) return;
            // En copias v3+ la ausencia de manuales significa «ninguno»;
            // en copias antiguas significa «no tocar los que haya».
            if (finiteNumber(raw.version, 1) >= 3 && !Array.isArray(show.customEpisodes)) show.customEpisodes = [];
            byId[String(show.showId)] = show;
        });
        var settings = raw.settings && typeof raw.settings === 'object' && !Array.isArray(raw.settings) ? raw.settings : {};
        var history = Array.isArray(settings.history) ? settings.history.filter(function (h) {
            return h && typeof h === 'object' && Number.isSafeInteger(Number(h.showId)) && Number(h.showId) > 0;
        }).slice(0, 20).map(function (h) {
            return {
                showId: Number(h.showId),
                showName: typeof h.showName === 'string' ? h.showName.slice(0, 300) : '',
                epId: normalizeEpisodeId(h.epId) !== null ? normalizeEpisodeId(h.epId) : h.epId,
                epName: typeof h.epName === 'string' ? h.epName.slice(0, 300) : '',
                s: finiteNumber(h.s, 0),
                e: finiteNumber(h.e, 0),
                ins: h.ins === true,
                img: safeUrl(h.img, ''),
                date: typeof h.date === 'string' ? h.date.slice(0, 40) : new Date(0).toISOString()
            };
        }) : [];

        // Compatibilidad Ronda 1: si una sección no venía en el archivo, no
        // se interpreta como "vacía" al importar; simplemente no se toca.
        var includesEpisodeRatings = Object.prototype.hasOwnProperty.call(raw, 'episodeRatings');
        var includesFollowing = Object.prototype.hasOwnProperty.call(raw, 'following');
        var episodeRatings = [];
        var ratingEntries = collectionValues(raw.episodeRatings);
        if (ratingEntries) {
            var ratingsById = {};
            ratingEntries.forEach(function (entry) {
                var rating = sanitizeEpisodeRating(entry.item, entry.id);
                if (rating) ratingsById[String(rating.episodeId)] = rating;
            });
            episodeRatings = Object.values(ratingsById);
        }
        var following = [];
        var followingEntries = collectionValues(raw.following);
        if (followingEntries) {
            var followingByUid = {};
            followingEntries.forEach(function (entry) {
                var followed = sanitizeFollowingUser(entry.item, entry.id);
                if (followed) followingByUid[followed.uid] = followed;
            });
            following = Object.values(followingByUid);
        }

        return {
            format: 'bingetracker-backup',
            version: finiteNumber(raw.version, 1),
            exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : null,
            shows: Object.values(byId),
            settings: {
                background: safeUrl(settings.background, ''),
                history: history,
                language: normalizeContentLanguage(settings.language)
            },
            episodeRatings: episodeRatings,
            following: following,
            includesEpisodeRatings: includesEpisodeRatings,
            includesFollowing: includesFollowing,
            includesLanguage: Object.prototype.hasOwnProperty.call(settings, 'language')
        };
    }

    function buildBackupData(input) {
        var data = input && typeof input === 'object' ? input : {};
        var settings = data.settings && typeof data.settings === 'object' ? data.settings : {};
        return validateBackupData({
            format: 'bingetracker-backup',
            version: 3,
            exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
            shows: data.shows || [],
            settings: {
                background: settings.background || '',
                history: settings.history || [],
                language: settings.language || data.language || null
            },
            episodeRatings: data.episodeRatings || [],
            following: data.following || []
        });
    }

    function getInstallState(input) {
        var state = input && typeof input === 'object' ? input : {};
        var displayMode = String(state.displayMode || '').toLowerCase();
        if (state.standalone === true || displayMode === 'standalone' || displayMode === 'fullscreen' || displayMode === 'minimal-ui') {
            return 'installed';
        }
        if (String(state.protocol || '').toLowerCase() === 'file:') return 'file';
        if (state.hasPrompt === true) return 'ready';
        return 'unavailable';
    }

    var api = {
        APP_VERSION: APP_VERSION,
        getInstallState: getInstallState,
        NAV_VIEWS: NAV_VIEWS,
        LIBRARY_FILTERS: LIBRARY_FILTERS,
        LIBRARY_SORTS: LIBRARY_SORTS,
        COMMUNITY_TABS: COMMUNITY_TABS,
        DETAIL_TABS: DETAIL_TABS,
        CONTENT_LANGUAGES: CONTENT_LANGUAGES,
        TRANSLATABLE_KINDS: TRANSLATABLE_KINDS,
        escapeHtml: escapeHtml,
        safeUrl: safeUrl,
        normalizeNavState: normalizeNavState,
        parseNavState: parseNavState,
        restoreNavPlan: restoreNavPlan,
        navOverlayForPersist: navOverlayForPersist,
        debounce: debounce,
        coalesce: coalesce,
        showProgress: showProgress,
        filterAndSortShows: filterAndSortShows,
        sanitizeShow: sanitizeShow,
        isManualEpisodeId: isManualEpisodeId,
        normalizeEpisodeId: normalizeEpisodeId,
        sanitizeCustomEpisode: sanitizeCustomEpisode,
        sanitizeCustomEpisodes: sanitizeCustomEpisodes,
        mergeEpisodes: mergeEpisodes,
        isSpecialEpisode: isSpecialEpisode,
        isInsertedEpisode: isInsertedEpisode,
        countsForCompletion: countsForCompletion,
        countedEpisodes: countedEpisodes,
        normalizeApiEpisodes: normalizeApiEpisodes,
        compareByAirOrder: compareByAirOrder,
        assignAbsoluteNumbers: assignAbsoluteNumbers,
        episodeCode: episodeCode,
        needsSpecialsAudit: needsSpecialsAudit,
        suppressSpecialsOnFirstAudit: suppressSpecialsOnFirstAudit,
        SPECIALS_AUDIT_VERSION: SPECIALS_AUDIT_VERSION,
        needsTotalsAudit: needsTotalsAudit,
        TOTALS_AUDIT_VERSION: TOTALS_AUDIT_VERSION,
        findSupersededCustomEpisodes: findSupersededCustomEpisodes,
        migrateWatchedForSuperseded: migrateWatchedForSuperseded,
        findNewAiredEpisodes: findNewAiredEpisodes,
        shouldRefreshShow: shouldRefreshShow,
        needsCompletedAudit: needsCompletedAudit,
        backToWatchingMessage: backToWatchingMessage,
        COMPLETED_AUDIT_VERSION: COMPLETED_AUDIT_VERSION,
        computeShowRefresh: computeShowRefresh,
        decideShowStatusAfterRefresh: decideShowStatusAfterRefresh,
        REFRESH_INTERVAL_MS: REFRESH_INTERVAL_MS,
        episodeAirInfo: episodeAirInfo,
        episodeDayDiff: episodeDayDiff,
        countdownLabel: countdownLabel,
        episodeRangeLabel: episodeRangeLabel,
        buildUpcomingGroups: buildUpcomingGroups,
        mapWithConcurrency: mapWithConcurrency,
        isAiredEpisode: isAiredEpisode,
        normalizeContentLanguage: normalizeContentLanguage,
        detectSourceLanguage: detectSourceLanguage,
        shouldTranslateContent: shouldTranslateContent,
        splitTextForTranslation: splitTextForTranslation,
        translationCacheKey: translationCacheKey,
        parseMyMemoryResponse: parseMyMemoryResponse,
        sanitizeEpisodeRating: sanitizeEpisodeRating,
        sanitizeFollowingUser: sanitizeFollowingUser,
        validateBackupData: validateBackupData,
        buildBackupData: buildBackupData
    };

    global.BingeTrackerCore = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
