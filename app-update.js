// Actualizaciones de la app Android. En la web solo hay un botón para descargar el APK (Ajustes).
//
// La app lleva la web dentro para funcionar sin internet: cualquier cambio, de la web
// o nativo, llega al teléfono instalando un APK nuevo.
// GitHub Actions publica cada APK en la release "android-latest" con el título
// "NutriTrack Android (versión 1.0.N)", y N es el versionCode del APK. Junto al APK va
// version.json con ese número: se lee sin el límite de 60 consultas por hora de la API.
//
// Se compara con la versión instalada una vez al día, al abrir la app o volver a ella, y si
// hay una más nueva sale un aviso que se puede descartar hasta el día siguiente. También se
// puede buscar a mano desde el menú de la foto de perfil. Se instala con el plugin nativo AppUpdate.

import { state } from './state.js';
import { showToast } from './utils.js';

const REPO = 'Alckxyz/NutriTrack';
const RELEASE_TAG = 'android-latest';
const RELEASE_API = `https://api.github.com/repos/${REPO}/releases/tags/${RELEASE_TAG}`;
const RELEASE_PAGE = `https://github.com/${REPO}/releases/tag/${RELEASE_TAG}`;
const APK_URL = `https://github.com/${REPO}/releases/download/${RELEASE_TAG}/NutriTrack.apk`;
const VERSION_URL = `https://github.com/${REPO}/releases/download/${RELEASE_TAG}/version.json`;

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
    return (cap.Plugins && cap.Plugins.AppUpdate) || null;
}

/** Versión instalada: { code, name } o null si el APK es anterior a este botón. */
async function installedVersion() {
    const plugin = updatePlugin();
    if (!plugin) return null;
    try {
        const info = await plugin.getInfo();
        return { code: Number(info.versionCode), name: info.versionName || '' };
    } catch (e) {
        return null;
    }
}

/** Última versión publicada en GitHub: { code, name, apkUrl }. */
async function fetchLatestVersion() {
    try {
        return await fetchVersionFile();
    } catch (e) {
        console.warn('No se pudo leer version.json; se consulta la API', e);
        return fetchLatestRelease();
    }
}

/** Lee version.json con Android (GitHub no deja que lo lea una página web). */
async function fetchVersionFile() {
    const res = await window.Capacitor.Plugins.CapacitorHttp.get({
        url: VERSION_URL, responseType: 'text', connectTimeout: 10000, readTimeout: 10000
    });
    if (res.status !== 200) throw new Error(`version.json respondió ${res.status}`);
    const data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
    if (!Number.isInteger(data?.code) || !data.name) throw new Error('version.json no válido');
    return { code: data.code, name: data.name, apkUrl: APK_URL };
}

/** Lo mismo con la API de GitHub, por si falla el archivo. */
async function fetchLatestRelease() {
    const res = await fetch(RELEASE_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!res.ok) {
        const err = new Error(`GitHub respondió ${res.status}`);
        err.status = res.status;
        throw err;
    }
    const data = await res.json();
    const match = /(\d+)\.(\d+)\.(\d+)/.exec(data.name || '');
    if (!match) throw new Error('Release sin número de versión');
    const asset = (data.assets || []).find(a => /\.apk$/i.test(a.name));
    return {
        code: parseInt(match[3], 10),
        name: `${match[1]}.${match[2]}.${match[3]}`,
        apkUrl: asset ? asset.browser_download_url : APK_URL
    };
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

// ---- Ventana de actualización ----

const CHECK_KEY = 'nutritrack-update-check'; // último día en que se comprobó (o se avisó)
const RETRY_MS = 3000;

let modal = null;
let installed = null;    // { code, name }, o null si el APK es muy antiguo
let latest = null;
let downloading = false;
let checking = false;    // comprobación diaria en marcha
let search = 0;          // la última búsqueda manual es la que vale

const today = () => new Date().toDateString();
const isOpen = () => modal.style.display === 'block';
const closeWindow = () => { modal.style.display = 'none'; };

function buildWindow() {
    modal = document.getElementById('app-update-modal'); // en index.html, para que se cierre como las demás
    modal.innerHTML = `
        <div class="modal-content update-card" role="dialog" aria-labelledby="app-update-title">
            <img src="icon_logo.png" alt="">
            <h2 id="app-update-title"></h2>
            <p id="app-update-versions" class="update-versions"><span></span> → <strong></strong></p>
            <p id="app-update-text" class="update-text" role="status"></p>
            <div id="app-update-bar" class="update-bar"><div></div></div>
            <div class="update-buttons">
                <button type="button" id="app-update-close" class="secondary-btn"></button>
                <button type="button" id="app-update-install" class="primary-btn"></button>
            </div>
        </div>`;
    modal.querySelector('#app-update-close').onclick = closeWindow;
    modal.querySelector('#app-update-install').onclick = install;
}

/** Cambia lo que dice la ventana. install: texto del botón verde (sin él, no sale). */
function render({ title = 'Nueva versión disponible', text, versions = true, percent = null, close = 'Ahora no', install = '' }) {
    const $ = (id) => modal.querySelector('#app-update-' + id);
    $('title').textContent = title;
    $('text').textContent = text;
    $('versions').hidden = !versions;
    if (versions) {
        $('versions').querySelector('span').textContent = installed?.name || 'Versión antigua';
        $('versions').querySelector('strong').textContent = latest.name;
    }
    $('bar').hidden = percent === null;
    $('bar').firstElementChild.style.width = (percent || 0) + '%';
    $('close').textContent = close;
    $('install').hidden = !install;
    $('install').textContent = install;
}

const renderAvailable = () => render({
    text: 'Se instala encima de la actual. No pierdes tus datos ni tu sesión.',
    install: '⬇️ Actualizar'
});

const isNewer = () => !installed || latest.code > installed.code;

/** Botón "Buscar actualización" del menú del perfil. */
async function searchNow() {
    modal.style.display = 'block';
    if (downloading) return; // se había cerrado la ventana: vuelve a verse el progreso
    const run = ++search;
    render({ title: 'Buscando actualización…', text: 'Un momento.', versions: false, close: 'Cerrar' });
    try {
        const [current, published] = await Promise.all([installedVersion(), fetchLatestVersion()]);
        if (run !== search || downloading) return;
        installed = current;
        latest = published;
        localStorage.setItem(CHECK_KEY, today());
        if (isNewer()) renderAvailable();
        else render({ title: 'Todo al día', text: `Ya tienes la última versión (${installed.name}).`, versions: false, close: 'Cerrar' });
    } catch (e) {
        console.warn('No se pudo buscar actualización', e);
        if (run !== search || downloading) return;
        const text = e?.status === 404
            ? 'Ahora mismo no hay ninguna versión publicada. Inténtalo en unos minutos.'
            : e?.status === 403 || e?.status === 429
                ? 'GitHub limitó las consultas desde tu conexión. Inténtalo en un rato.'
                : 'Revisa la conexión e inténtalo otra vez.';
        render({ title: 'No se pudo comprobar', text, versions: false, close: 'Cerrar' });
    }
}

async function install() {
    if (downloading || !latest) return;
    const plugin = updatePlugin();
    // APK antiguo sin el plugin: se descarga con el navegador y se instala desde ahí
    if (!plugin || typeof plugin.downloadAndInstall !== 'function') {
        openLink(latest.apkUrl);
        render({ text: 'Se abrió el navegador. Cuando termine la descarga, ábrela y toca "Instalar".', close: 'Cerrar' });
        return;
    }
    downloading = true;
    const progress = (percent) => render({ text: `Descargando… ${percent}%`, percent, close: 'Seguir usando la app' });
    progress(0);
    let listener = null;
    try {
        listener = await plugin.addListener('downloadProgress', (p) => {
            if (downloading && typeof p?.percent === 'number') progress(p.percent);
        });
    } catch (e) { /* sin progreso, no pasa nada */ }
    try {
        await plugin.downloadAndInstall({ url: latest.apkUrl });
        render({ text: 'Descarga lista. Toca "Actualizar" o "Instalar" en la ventana de Android. Si no apareció, inténtalo otra vez.', close: 'Cerrar', install: 'Reintentar' });
    } catch (err) {
        if (err?.code === 'needs_permission') {
            render({ text: 'Activa "Permitir de esta fuente" para NutriTrack, vuelve aquí y toca "Actualizar" otra vez.', install: '⬇️ Actualizar' });
        } else {
            console.warn('No se pudo descargar la actualización', err);
            render({ text: 'No se pudo descargar. Revisa la conexión e inténtalo otra vez.', install: 'Reintentar' });
            if (!isOpen()) showToast('❌ No se pudo descargar la actualización');
        }
    } finally {
        downloading = false;
        listener?.remove?.();
    }
}

// ---- Aviso diario ----

/** El aviso no interrumpe: espera a que no haya otra ventana, un entreno o algo a medio escribir. */
function isBusy() {
    return document.hidden
        || !!document.getElementById('security-overlay')
        || !!state.activeWorkout
        || [...document.querySelectorAll('.modal')].some(m => m.style.display === 'block')
        || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
}

async function dailyCheck() {
    if (checking || downloading || document.hidden || localStorage.getItem(CHECK_KEY) === today()) return;
    checking = true;
    try {
        const [current, published] = await Promise.all([installedVersion(), fetchLatestVersion()]);
        if (downloading) return;
        installed = current;
        latest = published;
        if (isNewer()) {
            while (isBusy()) await new Promise(resolve => setTimeout(resolve, RETRY_MS));
            // Mientras esperaba, pudo buscarla a mano
            if (downloading || localStorage.getItem(CHECK_KEY) === today()) return;
            renderAvailable();
            modal.style.display = 'block';
        }
        localStorage.setItem(CHECK_KEY, today());
    } catch (e) {
        // Sin internet no se avisa de nada: se prueba la próxima vez que se abra la app
        console.warn('No se pudo comprobar la versión', e);
    } finally {
        checking = false;
    }
}

function initUpdates() {
    buildWindow();
    const button = document.getElementById('app-update-btn');
    button.classList.remove('hidden');
    button.onclick = (e) => {
        e.stopPropagation();
        document.getElementById('logout-dropdown').classList.add('hidden');
        searchNow();
    };
    dailyCheck();
    // La app puede seguir abierta de un día para otro
    document.addEventListener('visibilitychange', dailyCheck);
}

// ---- En la web (navegador): botón para descargar la app Android ----

function buildDownloadSection() {
    const content = document.querySelector('#settings-modal .modal-content');
    if (!content || document.getElementById('app-download-section')) return;

    const section = document.createElement('div');
    section.className = 'settings-section';
    section.id = 'app-download-section';
    section.innerHTML = `
        <h3>App para Android</h3>
        <p style="font-size: 0.8rem; color: var(--text-light); margin-bottom: 10px;">
            Descarga la última versión e instálala en tu teléfono Android.
        </p>
        <div class="settings-grid">
            <a href="${APK_URL}" class="primary-btn" download
               style="text-align: center; text-decoration: none; display: inline-block;">📱 Descargar APK</a>
            <a href="${RELEASE_PAGE}" class="secondary-btn" target="_blank" rel="noopener"
               style="text-align: center; text-decoration: none; display: inline-block;">Ver página</a>
        </div>
    `;
    content.appendChild(section);
}

if (isNativeApp()) initUpdates();
else buildDownloadSection();
