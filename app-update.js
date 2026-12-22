// Ajustes: en la app Android, botón "Buscar actualización"; en la web, botón para descargar el APK.
//
// La app lleva la web dentro para funcionar sin internet: cualquier cambio, de la web
// o nativo, llega al teléfono instalando un APK nuevo.
// GitHub Actions publica cada APK en la release "android-latest" con el título
// "NutriTrack Android (versión 1.0.N)", y N es el versionCode del APK. Junto al APK va
// version.json con ese número: se lee sin el límite de 60 consultas por hora de la API.
// Al tocar el botón se compara con la versión instalada y, si hay una más nueva,
// se ofrece descargarla e instalarla (plugin nativo AppUpdate).
//
// No hay comprobación automática: solo cuando se toca el botón.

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

// ---- Sección en Ajustes ----

function buildSection() {
    const content = document.querySelector('#settings-modal .modal-content');
    if (!content || document.getElementById('app-update-section')) return;

    const section = document.createElement('div');
    section.className = 'settings-section';
    section.id = 'app-update-section';
    section.innerHTML = `
        <h3>Actualizaciones de la app</h3>
        <p id="app-update-installed" style="font-size: 0.8rem; color: var(--text-light); margin-bottom: 10px;"></p>
        <div class="settings-grid">
            <button type="button" id="app-update-check-btn" class="secondary-btn">🔄 Buscar actualización</button>
            <button type="button" id="app-update-install-btn" class="primary-btn" hidden>⬇️ Descargar e instalar</button>
        </div>
        <p id="app-update-status" style="font-size: 0.85rem; margin-top: 10px;" hidden></p>
    `;
    content.appendChild(section);

    const installedEl = section.querySelector('#app-update-installed');
    const checkBtn = section.querySelector('#app-update-check-btn');
    const installBtn = section.querySelector('#app-update-install-btn');
    const statusEl = section.querySelector('#app-update-status');
    const setStatus = (text, color) => {
        statusEl.hidden = !text;
        statusEl.textContent = text || '';
        statusEl.style.color = color || 'var(--text-light)';
    };

    let installed = null;
    let latest = null;

    installedVersion().then(v => {
        installed = v;
        installedEl.textContent = v ? `Versión instalada: ${v.name}` : 'Versión instalada: antigua (anterior a este botón)';
    });

    checkBtn.onclick = async () => {
        checkBtn.disabled = true;
        installBtn.hidden = true;
        setStatus('Buscando…');
        try {
            latest = await fetchLatestVersion();
            const isNewer = installed ? latest.code > installed.code : true;
            if (isNewer) {
                setStatus(`Hay una versión nueva: ${latest.name}. Se instala encima de la actual sin perder nada.`, 'var(--primary)');
                installBtn.hidden = false;
            } else {
                setStatus(`Ya tienes la última versión (${latest.name}).`);
            }
        } catch (e) {
            console.warn('No se pudo buscar actualización', e);
            const msg = e && e.status === 404
                ? 'Ahora mismo no hay ninguna versión publicada en GitHub. Inténtalo en unos minutos.'
                : e && (e.status === 403 || e.status === 429)
                    ? 'GitHub limitó las consultas desde tu conexión. Inténtalo en un rato.'
                    : 'No se pudo comprobar. Revisa la conexión e inténtalo otra vez.';
            setStatus(msg, '#e57373');
        } finally {
            checkBtn.disabled = false;
        }
    };

    installBtn.onclick = async () => {
        if (!latest) return;
        const plugin = updatePlugin();
        // APK antiguo sin el plugin: se descarga con el navegador y se instala desde ahí
        if (!plugin || typeof plugin.downloadAndInstall !== 'function') {
            openLink(latest.apkUrl);
            setStatus('Se abrió el navegador. Cuando termine la descarga, ábrela y toca "Instalar".');
            return;
        }
        installBtn.disabled = true;
        setStatus('Descargando…');
        let listener = null;
        try {
            listener = await plugin.addListener('downloadProgress', (p) => {
                if (typeof p?.percent === 'number') setStatus(`Descargando… ${p.percent}%`);
            });
        } catch (e) { /* sin progreso, no pasa nada */ }
        try {
            await plugin.downloadAndInstall({ url: latest.apkUrl });
            setStatus('Toca "Actualizar" o "Instalar" en la ventana de Android.');
        } catch (err) {
            if (err && err.code === 'needs_permission') {
                setStatus('Activa "Permitir de esta fuente" para NutriTrack, vuelve aquí y toca "Descargar e instalar" otra vez.');
            } else {
                setStatus('No se pudo descargar. Se abre la página de descarga en el navegador.', '#e57373');
                openLink(RELEASE_PAGE);
            }
        } finally {
            installBtn.disabled = false;
            if (listener && typeof listener.remove === 'function') listener.remove();
        }
    };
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

if (isNativeApp()) buildSection();
else buildDownloadSection();
