/*
 * BingeTracker — utilidades puras compartidas (script clásico).
 *
 * Se carga antes del módulo principal para que la navegación guardada pueda
 * aplicarse sin esperar a Firebase y para que estas funciones se puedan
 * probar en Node sin navegador. No contiene credenciales ni accede a datos.
 */
(function (global) {
    'use strict';

    var APP_VERSION = 'v1 · 11 dic 2026';
    var NAV_VIEWS = ['dashboard', 'library', 'search', 'community', 'profile'];
    var LIBRARY_FILTERS = ['all', 'watching', 'planned', 'completed', 'dropped'];
    var LIBRARY_SORTS = ['name', 'progress', 'rating', 'episodes'];
    var COMMUNITY_TABS = ['following', 'search'];
    var DETAIL_TABS = ['eps', 'comm', 'sim'];
    var SHOW_STATUSES = ['planned', 'watching', 'completed', 'dropped'];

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
            updatedAt: finiteNumber(state.updatedAt, 0)
        };
    }

    function parseNavState(json) {
        if (!json) return null;
        try { return normalizeNavState(JSON.parse(json)); } catch (e) { return null; }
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
        return {
            format: 'bingetracker-backup',
            version: finiteNumber(raw.version, 1),
            exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : null,
            shows: Object.values(byId),
            settings: {
                background: safeUrl(settings.background, ''),
                history: history
            }
        };
    }

    var api = {
        APP_VERSION: APP_VERSION,
        NAV_VIEWS: NAV_VIEWS,
        LIBRARY_FILTERS: LIBRARY_FILTERS,
        LIBRARY_SORTS: LIBRARY_SORTS,
        COMMUNITY_TABS: COMMUNITY_TABS,
        DETAIL_TABS: DETAIL_TABS,
        escapeHtml: escapeHtml,
        safeUrl: safeUrl,
        normalizeNavState: normalizeNavState,
        parseNavState: parseNavState,
        showProgress: showProgress,
        filterAndSortShows: filterAndSortShows,
        sanitizeShow: sanitizeShow,
        validateBackupData: validateBackupData
    };

    global.BingeTrackerCore = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
