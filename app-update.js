// Aviso de nueva versión de la app Android de NutriTrack.
//
// La web se actualiza sola (la app carga la web publicada), pero los cambios nativos
// (sonidos, notificaciones...) necesitan instalar un APK nuevo. GitHub Actions publica
// cada APK en la release "android-latest" con el título "NutriTrack Android (versión 1.0.N)",
// y N es el versionCode del APK. Aquí se compara con el instalado y, si hay uno más nuevo,
// se muestra un aviso con el botón "Actualizar" (descarga e instala desde la app).
//
// En el navegador no hace nada.

const REPO = 'Alckxyz/NutriTrack';
const RELEASE_TAG = 'android-latest';
const RELEASE_API = `https://api.github.com/repos/${REPO}/releases/tags/${RELEASE_TAG}`;
const RELEASE_PAGE = `https://github.com/${REPO}/releases/tag/${RELEASE_TAG}`;
const APK_URL = `https://github.com/${REPO}/releases/download/${RELEASE_TAG}/NutriTrack.apk`;

// Los APK publicados antes de esta fecha no traen el plugin AppUpdate. Si la app instalada
// no lo tiene y la release es posterior, seguro que la instalada es más vieja.
const PLUGIN_SINCE = Date.parse('2026-12-09T15:00:00Z');

const CHECK_EVERY_MS = 3 * 60 * 60 * 1000;   // como mucho una consulta a GitHub cada 3 h
const SNOOZE_MS = 24 * 60 * 60 * 1000;       // "Más tarde" lo oculta un día
const CACHE_KEY = 'nt_appUpdateRelease';
const SNOOZE_KEY = 'nt_appUpdateSnooze';

function isNativeApp() {
    try {
        return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    } catch (e) {
        return false;
    }
}

function updatePlugin() {
    const cap = window.Capacitor;
    if (!cap) return null;
    if (typeof cap.isPluginAvailable === 'function' && !cap.isPluginAvailable('AppUpdate')) return null;
    if (cap.Plugins && cap.Plugins.AppUpdate) return cap.Plugins.AppUpdate;
    return null;
}

function readJSON(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
}

/** Última versión publicada en GitHub: { code, name, publishedAt, apkUrl } o null. */
async function fetchLatestRelease(force) {
    const cached = readJSON(CACHE_KEY);
    if (!force && cached && Date.now() - cached.checkedAt < CHECK_EVERY_MS) return cached.release;

    const res = await fetch(RELEASE_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!res.ok) return cached ? cached.release : null; // p. ej. justo mientras se publica una nueva
    const data = await res.json();

    const match = /(\d+)\.(\d+)\.(\d+)/.exec(data.name || '');
    if (!match) return null;
    const asset = (data.assets || []).find(a => /\.apk$/i.test(a.name));
    const release = {
        code: parseInt(match[3], 10),
        name: `${match[1]}.${match[2]}.${match[3]}`,
        publishedAt: Date.parse(data.published_at || data.created_at || '') || 0,
        apkUrl: asset ? asset.browser_download_url : APK_URL
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify({ checkedAt: Date.now(), release }));
    return release;
}

// ---- Aviso en pantalla ----

function injectStyles() {
    if (document.getElementById('app-update-styles')) return;
    const style = document.createElement('style');
    style.id = 'app-update-styles';
    style.textContent = `
        .app-update-banner {
            position: fixed; left: 12px; right: 12px; bottom: calc(16px + env(safe-area-inset-bottom, 0px));
            z-index: 3000; max-width: 480px; margin: 0 auto;
            background: #14201a; color: #f1f5f2; border: 1px solid #2f6b4a; border-radius: 14px;
            box-shadow: 0 10px 30px rgba(0,0,0,.45); padding: 14px 16px;
            font-size: 0.95rem; line-height: 1.35;
        }
        .app-update-banner .app-update-title { font-weight: 700; margin-bottom: 4px; }
        .app-update-banner .app-update-text { opacity: .85; font-size: .88rem; }
        .app-update-banner .app-update-status { margin-top: 8px; font-size: .85rem; color: #9fe0b8; }
        .app-update-banner .app-update-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px; flex-wrap: wrap; }
        .app-update-banner button {
            border: none; border-radius: 10px; padding: 8px 14px; font-size: .9rem; cursor: pointer;
        }
        .app-update-banner .app-update-later { background: transparent; color: #c9d3cd; }
        .app-update-banner .app-update-link { background: transparent; color: #9fe0b8; text-decoration: underline; }
        .app-update-banner .app-update-go { background: #2e9e5b; color: #fff; font-weight: 600; }
        .app-update-banner button:disabled { opacity: .6; }
    `;
    document.head.appendChild(style);
}

function openLink(url) {
    const plugin = updatePlugin();
    if (plugin && typeof plugin.openUrl === 'function') {
        plugin.openUrl({ url }).catch(() => window.open(url, '_blank'));
    } else {
        // Dentro de la app, un enlace a otra web se abre en el navegador del teléfono
        window.open(url, '_blank');
    }
}

let banner = null;

function showBanner(release, installed) {
    if (banner) banner.remove();
    injectStyles();

    const plugin = updatePlugin();
    banner = document.createElement('div');
    banner.className = 'app-update-banner';
    banner.setAttribute('role', 'dialog');
    banner.innerHTML = `
        <div class="app-update-title">🆕 Nueva versión de NutriTrack disponible</div>
        <div class="app-update-text">
            Versión ${release.name}${installed ? ` (tienes la ${installed})` : ''}.
            Se instala encima de la actual sin perder nada.
        </div>
        <div class="app-update-status" hidden></div>
        <div class="app-update-actions">
            <button type="button" class="app-update-later">Más tarde</button>
            <button type="button" class="app-update-link">Ver página</button>
            <button type="button" class="app-update-go">${plugin ? 'Actualizar' : 'Descargar'}</button>
        </div>
    `;
    document.body.appendChild(banner);

    const status = banner.querySelector('.app-update-status');
    const goBtn = banner.querySelector('.app-update-go');
    const setStatus = (text) => { status.hidden = !text; status.textContent = text || ''; };

    banner.querySelector('.app-update-later').onclick = () => {
        localStorage.setItem(SNOOZE_KEY, JSON.stringify({ code: release.code, until: Date.now() + SNOOZE_MS }));
        banner.remove();
        banner = null;
    };
    banner.querySelector('.app-update-link').onclick = () => openLink(RELEASE_PAGE);

    goBtn.onclick = async () => {
        // App antigua sin el plugin: se descarga con el navegador y se instala desde ahí
        if (!plugin || typeof plugin.downloadAndInstall !== 'function') {
            openLink(release.apkUrl);
            setStatus('Cuando termine la descarga, ábrela y toca "Instalar".');
            return;
        }
        goBtn.disabled = true;
        setStatus('Descargando…');
        let listener = null;
        try {
            listener = await plugin.addListener('downloadProgress', (p) => {
                if (typeof p?.percent === 'number') setStatus(`Descargando… ${p.percent}%`);
            });
        } catch (e) { /* sin progreso, no pasa nada */ }
        try {
            await plugin.downloadAndInstall({ url: release.apkUrl });
            setStatus('Toca "Actualizar" o "Instalar" en la ventana de Android.');
        } catch (err) {
            if (err && err.code === 'needs_permission') {
                setStatus('Activa "Permitir de esta fuente" para NutriTrack, vuelve aquí y toca Actualizar otra vez.');
            } else {
                setStatus('No se pudo descargar. Prueba con "Ver página" para bajarla desde el navegador.');
            }
        } finally {
            goBtn.disabled = false;
            if (listener && typeof listener.remove === 'function') listener.remove();
        }
    };
}

// ---- Comprobación ----

let checking = false;

export async function checkForAppUpdate({ force = false } = {}) {
    if (!isNativeApp() || checking) return;
    checking = true;
    try {
        const release = await fetchLatestRelease(force);
        if (!release) return;

        const plugin = updatePlugin();
        let installedCode = null;
        let installedName = '';
        if (plugin) {
            try {
                const info = await plugin.getInfo();
                installedCode = Number(info.versionCode);
                installedName = info.versionName || '';
            } catch (e) { /* se trata como app antigua */ }
        }

        const isNewer = installedCode != null
            ? release.code > installedCode
            : release.publishedAt > PLUGIN_SINCE; // app antigua sin el plugin
        if (!isNewer) {
            if (banner) { banner.remove(); banner = null; }
            return;
        }

        const snooze = readJSON(SNOOZE_KEY);
        if (!force && snooze && snooze.code === release.code && Date.now() < snooze.until) return;
        if (banner) return; // ya se está mostrando
        showBanner(release, installedName);
    } catch (e) {
        console.warn('No se pudo comprobar si hay versión nueva de la app', e);
    } finally {
        checking = false;
    }
}

function init() {
    if (!isNativeApp()) return;
    // Un poco después de abrir, para no competir con la carga de la sesión
    setTimeout(() => checkForAppUpdate(), 4000);
    // Al volver a la app (la consulta a GitHub se limita a una cada 3 h)
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkForAppUpdate();
    });
}

init();
