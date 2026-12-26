// Ventanas "Buscar en bases de datos" y "Escanear código de barras".
//
// Las dos terminan en el formulario de "Añadir alimento" ya relleno: el usuario cambia lo
// que quiera (nombre, nutrientes, unidades) y al guardar queda como un alimento suyo.

import { state } from './state.js';
import { t } from './i18n.js';
import { escapeHtml, showToast } from './utils.js';
import { searchUsda, searchOff, findByBarcode, hasMacros } from './external-foods.js';
import { decodeImage, isValidBarcode } from './barcode.js';

const $ = (id) => document.getElementById(id);
const isOpen = (modal) => modal.style.display === 'block';

let fillForm = null;   // (food) => abre el formulario de añadir alimento con esos datos
let showOwn = null;    // (food) => enseña un alimento que ya está en la lista

export function initExternalFoods(callbacks) {
    ({ fillForm, showOwn } = callbacks);

    $('external-search-btn').onclick = openSearch;
    $('scan-barcode-btn').onclick = () => openScanner(false);
    $('db-barcode-scan').onclick = () => openScanner(true);
    $('external-search-input').oninput = (e) => search(e.target.value);

    $('scan-code-form').onsubmit = (e) => {
        e.preventDefault();
        const code = $('scan-code-input').value.replace(/\D/g, '');
        if (isValidBarcode(code)) useCode(code);
        else showToast('❌ ' + t('scan_bad_code'));
    };

    // La ventana se puede cerrar de varias formas (×, fuera, botón Atrás): siempre se apaga la cámara
    const modal = $('scan-modal');
    new MutationObserver(() => { if (!isOpen(modal)) stopCamera(); }).observe(modal, { attributes: true, attributeFilter: ['style'] });
    document.addEventListener('visibilitychange', () => {
        if (!isOpen(modal)) return;
        if (document.hidden) stopCamera();
        else if (!busy) startCamera();
    });
}

// ---------- Buscador ----------

let searchId = 0;
let searchTimer = null;
let offRequest = null;

function openSearch() {
    $('external-search-input').value = '';
    search('');
    $('external-food-modal').style.display = 'block';
    setTimeout(() => $('external-search-input').focus(), 10);
}

function renderList(container, foods, emptyText) {
    container.innerHTML = '';
    if (!foods.length) {
        container.innerHTML = `<p class="external-empty">${escapeHtml(emptyText)}</p>`;
        return;
    }
    foods.forEach(food => {
        const kcal = Math.round(food.protein * 4 + food.carbs * 4 + food.fat * 9);
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'external-item';
        item.innerHTML = `
            <strong>${escapeHtml(food.name)}</strong>${food.brand ? ` <span class="external-brand">[${escapeHtml(food.brand)}]</span>` : ''}
            <small>${kcal} kcal/100 ${food.unit} | P: ${food.protein.toFixed(1)}g | C: ${food.carbs.toFixed(1)}g | G: ${food.fat.toFixed(1)}g</small>`;
        item.onclick = () => {
            $('external-food-modal').style.display = 'none';
            fillForm(food);
        };
        container.appendChild(item);
    });
}

function search(text) {
    const query = text.trim();
    const id = ++searchId;
    const usda = $('external-usda-results'), off = $('external-off-results');
    clearTimeout(searchTimer);
    offRequest?.abort();
    $('external-results').classList.toggle('hidden', query.length < 2);
    if (query.length < 2) return;

    searchUsda(query)
        .then(foods => { if (id === searchId) renderList(usda, foods, t('external_none')); })
        .catch(err => {
            console.error('USDA list failed', err);
            if (id === searchId) renderList(usda, [], t('external_usda_error'));
        });

    // Open Food Facts limita las consultas: se espera a que se deje de escribir
    renderList(off, [], t('external_loading'));
    searchTimer = setTimeout(() => {
        offRequest = new AbortController();
        searchOff(query, offRequest.signal)
            .then(foods => { if (id === searchId) renderList(off, foods, t('external_none')); })
            .catch(err => {
                if (id !== searchId) return;
                console.warn('Open Food Facts search failed', err);
                renderList(off, [], t('external_offline'));
            });
    }, 700);
}

// ---------- Escáner ----------

let stream = null;
let cameraId = 0;      // cambia al apagar la cámara, para descartar lo que quedó a medias
let busy = false;      // consultando un código
let onlyCode = false;  // abierto desde el campo del código: solo se rellena ese campo

function setScanStatus(text) { $('scan-status').textContent = text; }

function openScanner(forField) {
    busy = false;
    onlyCode = forField;
    $('scan-find-btn').textContent = t(forField ? 'scan_use' : 'scan_find');
    $('scan-code-input').value = '';
    $('scan-modal').style.display = 'block';
    startCamera();
}

function stopCamera() {
    cameraId++;
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    $('scan-video').srcObject = null;
    $('scan-camera').classList.add('hidden');
}

async function startCamera() {
    stopCamera();
    const id = cameraId;
    setScanStatus(t('scan_starting'));
    try {
        const camera = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false
        });
        if (id !== cameraId) return camera.getTracks().forEach(track => track.stop()); // se cerró mientras tanto
        stream = camera;
        const video = $('scan-video');
        video.srcObject = camera;
        $('scan-camera').classList.remove('hidden');
        await video.play();
        if (id !== cameraId) return;
        setScanStatus(t('scan_hint'));
        scan(video, id);
    } catch (err) {
        if (id !== cameraId) return;
        console.warn('Camera failed', err);
        stopCamera();
        setScanStatus(t(err?.name === 'NotAllowedError' ? 'scan_denied' : 'scan_no_camera'));
    }
}

/** Lector propio del navegador, si lo tiene. */
async function nativeDetector() {
    try {
        const wanted = ['ean_13', 'ean_8', 'upc_a'];
        const formats = (await window.BarcodeDetector.getSupportedFormats()).filter(f => wanted.includes(f));
        return formats.length ? new window.BarcodeDetector({ formats }) : null;
    } catch (e) {
        return null;
    }
}

async function scan(video, id) {
    let detector = await nativeDetector();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    while (id === cameraId) {
        let code = null;
        if (video.videoWidth) {
            if (detector) {
                try {
                    code = (await detector.detect(video)).map(b => b.rawValue).find(isValidBarcode) || null;
                } catch (e) {
                    detector = null; // anunciado pero no disponible en este teléfono
                }
            }
            if (!code) {
                const scale = Math.min(1, 1000 / Math.max(video.videoWidth, video.videoHeight));
                canvas.width = Math.round(video.videoWidth * scale);
                canvas.height = Math.round(video.videoHeight * scale);
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                code = decodeImage(ctx.getImageData(0, 0, canvas.width, canvas.height));
            }
        }
        if (id !== cameraId) return;
        if (code) return useCode(code);
        await new Promise(resolve => setTimeout(resolve, 120));
    }
}

// Un UPC-A de 12 cifras es el mismo código que un EAN-13 con un 0 delante
const sameCode = (a, b) => String(a).replace(/^0+/, '') === String(b).replace(/^0+/, '');

function useCode(code) {
    if (!onlyCode) return lookUp(code);
    $('scan-modal').style.display = 'none'; // también apaga la cámara
    const input = $('db-barcode');
    input.value = code;
    input.dispatchEvent(new Event('input')); // cuenta como escrito a mano
    // Se avisa si otro alimento ya lo tiene, pero se deja usar
    const other = state.foodList.find(f => f?.barcode && sameCode(f.barcode, code) && f.id !== $('db-edit-id').value);
    showToast(other ? '⚠️ ' + t('scan_code_used').replace('{name}', other.name) : '✅ ' + t('scan_code_added'));
}

async function lookUp(code) {
    if (busy) return;
    busy = true;
    stopCamera();
    const modal = $('scan-modal');
    $('scan-code-input').value = code;
    try {
        // Primero, los alimentos que alguien ya guardó con ese código
        const own = state.foodList.find(f => f?.barcode && sameCode(f.barcode, code));
        if (own) {
            modal.style.display = 'none';
            $('db-modal').style.display = 'none';
            showOwn(own);
            showToast('✅ ' + t('scan_already'));
            return;
        }
        setScanStatus(t('scan_searching').replace('{code}', code));
        const food = await findByBarcode(code);
        if (!isOpen(modal)) return; // se cerró mientras se consultaba
        modal.style.display = 'none';
        // Si no está, el código se guarda igual: el próximo que lo escanee ya lo encontrará
        fillForm({ ...(food || { name: '', brand: '', unit: 'g', vitamins: {}, minerals: {}, barcode: code, origin: 'none' }), scanned: true });
        if (!food) showToast(t('scan_not_found'));
        else if (!hasMacros(food)) showToast(t('scan_incomplete'));
    } catch (err) {
        console.warn('Barcode lookup failed', err);
        if (isOpen(modal)) setScanStatus(t('external_offline'));
    } finally {
        busy = false;
    }
}
