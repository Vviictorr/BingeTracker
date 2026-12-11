/*
 * BingeTracker — utilidades puras compartidas (script clásico).
 *
 * Se carga antes del módulo principal para que la navegación guardada pueda
 * aplicarse sin esperar a Firebase y para que estas funciones se puedan
 * probar en Node sin navegador. No contiene credenciales ni accede a datos.
 */
(function (global) {
    'use strict';

    var APP_VERSION = 'v3 · 11 dic 2026';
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
            detailEpisodeId: Number.isSafeInteger(Number(state.detailEpisodeId)) && Number(state.detailEpisodeId) > 0 ? Number(state.detailEpisodeId) : null,
            publicProfileUid: typeof state.publicProfileUid === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(state.publicProfileUid) ? state.publicProfileUid : null,
            updatedAt: finiteNumber(state.updatedAt, 0)
        };
    }

    function parseNavState(json) {
        if (!json) return null;
        try { return normalizeNavState(JSON.parse(json)); } catch (e) { return null; }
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
        var watched = Object.keys(map).filter(function (k) { return Number(map[k]) > 0; }).length;
        var total = Math.max(1, finiteNumber(show && show.totalEpisodes, 1));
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

    function sanitizeShow(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        var showId = Number(raw.showId);
        if (!Number.isSafeInteger(showId) || showId <= 0) return null;
        var episodesWatched = {};
        if (raw.episodesWatched && typeof raw.episodesWatched === 'object' && !Array.isArray(raw.episodesWatched)) {
            Object.keys(raw.episodesWatched).forEach(function (episodeId) {
                if (!/^\d+$/.test(episodeId)) return;
                var count = Math.floor(finiteNumber(raw.episodesWatched[episodeId], 0));
                if (count > 0 && count <= 1000) episodesWatched[episodeId] = count;
            });
        }
        return {
            showId: showId,
            name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 300) : 'Serie ' + showId,
            image: safeUrl(raw.image, ''),
            runtime: Math.min(1000, Math.max(1, finiteNumber(raw.runtime, 30))),
            status: SHOW_STATUSES.indexOf(raw.status) >= 0 ? raw.status : 'planned',
            episodesWatched: episodesWatched,
            rating: Math.min(5, Math.max(0, finiteNumber(raw.rating, 0))),
            totalEpisodes: Math.min(100000, Math.max(0, Math.floor(finiteNumber(raw.totalEpisodes, 0))))
        };
    }

    function sanitizeEpisodeRating(raw, fallbackId) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        var episodeId = Number(raw.episodeId != null ? raw.episodeId : (raw.epId != null ? raw.epId : fallbackId));
        var rating = finiteNumber(raw.rating, 0);
        if (!Number.isSafeInteger(episodeId) || episodeId <= 0 || rating <= 0) return null;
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
            if (show) byId[String(show.showId)] = show;
        });
        var settings = raw.settings && typeof raw.settings === 'object' && !Array.isArray(raw.settings) ? raw.settings : {};
        var history = Array.isArray(settings.history) ? settings.history.filter(function (h) {
            return h && typeof h === 'object' && Number.isSafeInteger(Number(h.showId)) && Number(h.showId) > 0;
        }).slice(0, 20).map(function (h) {
            return {
                showId: Number(h.showId),
                showName: typeof h.showName === 'string' ? h.showName.slice(0, 300) : '',
                epId: /^\d+$/.test(String(h.epId)) ? Number(h.epId) : h.epId,
                epName: typeof h.epName === 'string' ? h.epName.slice(0, 300) : '',
                s: finiteNumber(h.s, 0),
                e: finiteNumber(h.e, 0),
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
            version: 2,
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
        showProgress: showProgress,
        filterAndSortShows: filterAndSortShows,
        sanitizeShow: sanitizeShow,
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
