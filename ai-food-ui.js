// Ventanas de "Rellenar con IA" y de la clave de Gemini (también se abre desde Ajustes).

import { state, isUserDataReady } from './state.js';
import { t } from './i18n.js';
import { showToast, confirmAction } from './utils.js';
import { getKey, setKey, checkKey, askFood, buildPrompt, readAnswer, remainingUses } from './ai-food.js';

const $ = (id) => document.getElementById(id);
const isOpen = (modal) => modal.style.display === 'block';

const SLOW_MS = 10000; // a partir de aquí se avisa de que sigue buscando

let fillForm = null;
let photo = null;
let pending = null;          // consulta en marcha
let askingCancel = false;    // se está preguntando si cancelarla
let continueToFood = false;  // la clave se pidió al ir a consultar un alimento

export function initAiFood(callbacks) {
    ({ fillForm } = callbacks);

    // La clave está en la cuenta: hace falta la sesión y que ya hayan llegado los datos
    const withAccount = (action) => () => {
        if (!state.user) showToast('🔒 ' + t('ai_need_login'));
        else if (!isUserDataReady()) showToast('⏳ ' + t('ai_loading_account'));
        else action();
    };
    $('ai-food-btn').onclick = openFood; // pegar la respuesta de otra IA no necesita clave
    $('ai-settings-btn').onclick = withAccount(() => openKey(false));

    $('ai-key-form').onsubmit = (e) => { e.preventDefault(); saveKey(); };
    $('ai-key-delete').onclick = async () => {
        try {
            await setKey('');
            $('ai-key-modal').style.display = 'none';
            showToast('✅ ' + t('ai_key_deleted'));
        } catch (err) {
            console.error('Gemini key delete failed', err);
            setStatus('ai-key-status', t('ai_key_save_error'));
        }
    };

    $('ai-camera-btn').onclick = () => $('ai-camera-input').click();
    $('ai-gallery-btn').onclick = () => $('ai-gallery-input').click();
    for (const id of ['ai-camera-input', 'ai-gallery-input']) {
        $(id).onchange = (e) => {
            if (e.target.files[0]) setPhoto(e.target.files[0]);
            e.target.value = ''; // para poder elegir otra vez la misma foto
        };
    }
    $('ai-photo-remove').onclick = () => setPhoto(null);
    const consult = withAccount(fill);
    $('ai-food-form').onsubmit = (e) => { e.preventDefault(); consult(); };
    $('ai-food-cancel').onclick = () => askCancel();
    $('ai-copy-prompt').onclick = copyPrompt;
    $('ai-paste-submit').onclick = fillFromPaste;

    // Durante una consulta la ventana no se cierra (ni con la x, ni tocando fuera, ni con Escape
    // o Atrás) hasta que se confirma. Se vuelve a mostrar antes de que llegue a verse cerrada.
    const modal = $('ai-food-modal');
    new MutationObserver(() => {
        if (isOpen(modal) || !pending) return;
        $('db-modal').style.display = 'block'; // Escape cierra todas
        modal.style.display = 'block';
        askCancel(true);
    }).observe(modal, { attributes: true, attributeFilter: ['style'] });
}

// ---------- Clave ----------

function openKey(thenFood) {
    continueToFood = thenFood;
    $('ai-key-input').value = '';
    $('ai-key-delete').classList.toggle('hidden', !getKey());
    setStatus('ai-key-status', getKey() ? t('ai_key_saved_here') : '');
    $('ai-key-modal').querySelector('details').open = !getKey(); // con clave ya puesta no hace falta
    showUsage();
    $('ai-key-modal').style.display = 'block';
}

async function saveKey() {
    const key = $('ai-key-input').value.trim();
    // Una clave tiene solo estos caracteres: otra cosa es un texto pegado por error
    if (!/^[\w.-]{20,}$/.test(key)) return setStatus('ai-key-status', t('ai_error_key'));
    setBusy('ai-key-save', true, 'ai_key_checking');
    setStatus('ai-key-status', '');
    try {
        await checkKey(key);
        try {
            await setKey(key);
        } catch (err) {
            console.error('Gemini key save failed', err);
            return setStatus('ai-key-status', t('ai_key_save_error'));
        }
        showToast('✅ ' + t('ai_key_saved'));
        if (!isOpen($('ai-key-modal'))) return;
        $('ai-key-modal').style.display = 'none';
        if (continueToFood) fill();
    } catch (err) {
        console.warn('Gemini key check failed', err.code);
        setStatus('ai-key-status', errorText(err));
    } finally {
        setBusy('ai-key-save', false, 'ai_key_save');
    }
}

// ---------- Rellenar ----------

function openFood() {
    // Lo que ya esté escrito en el formulario sirve de pregunta
    $('ai-food-text').value = [$('db-name').value, $('db-brand').value].map(s => s.trim()).filter(Boolean).join(' ');
    setPhoto(null);
    setStatus('ai-food-status', '');
    $('ai-paste-area').value = '';
    setStatus('ai-paste-status', '');
    showUsage();
    $('ai-food-modal').style.display = 'block';
}

function setPhoto(file) {
    URL.revokeObjectURL($('ai-photo-preview').src);
    photo = file;
    $('ai-photo').classList.toggle('hidden', !file);
    if (file) $('ai-photo-preview').src = URL.createObjectURL(file);
    else $('ai-photo-preview').removeAttribute('src');
}

async function fill() {
    if (pending) return;
    const text = $('ai-food-text').value.trim();
    if (!text && !photo) return setStatus('ai-food-status', t('ai_need_input'));
    if (!getKey()) return openKey(true);

    const request = pending = new AbortController();
    document.activeElement?.blur(); // en el celular, el teclado taparía el aviso
    setBusy('ai-food-submit', true, 'ai_searching');
    $('ai-food-cancel').classList.remove('hidden');
    $('ai-paste-submit').disabled = true;
    setStatus('ai-food-status', t('ai_thinking'));
    const slow = setTimeout(() => setStatus('ai-food-status', t('ai_slow')), SLOW_MS);
    try {
        const food = await askFood({ text, photo, signal: request.signal });
        if (request.signal.aborted) return;
        useFood(food);
    } catch (err) {
        if (request.signal.aborted) return;
        console.warn('Gemini failed', err);
        setStatus('ai-food-status', errorText(err));
    } finally {
        clearTimeout(slow);
        if (pending === request) pending = null;
        // Llegó la respuesta antes de que decidiera: la pregunta ya no hace falta
        if (askingCancel) $('confirm-modal').style.display = 'none';
        setBusy('ai-food-submit', false, 'ai_submit');
        $('ai-food-cancel').classList.add('hidden');
        $('ai-paste-submit').disabled = false;
        showUsage();
    }
}

/** Pregunta antes de cancelar. Mientras se decide, la consulta sigue. closing: se quería cerrar la ventana. */
async function askCancel(closing = false) {
    const request = pending;
    if (!request || askingCancel) return;
    askingCancel = true;
    const yes = await confirmAction(t('ai_cancel_confirm'), t('ai_cancel_title'),
        { okText: t('ai_cancel_yes'), cancelText: t('ai_cancel_no'), isDanger: true });
    askingCancel = false;
    if (!yes || pending !== request) return;
    request.abort();
    pending = null;
    setStatus('ai-food-status', t('ai_cancelled')); // lo escrito y la foto se quedan
    if (closing) {
        $('ai-food-modal').style.display = 'none';
        showToast('⚠️ ' + t('ai_cancelled'));
    }
}

/** Consultas gratuitas que quedan hoy, en la ventana de rellenar y en la de la clave. */
function showUsage() {
    const { best, basic, renews } = remainingUses();
    const text = t(best + basic ? 'ai_uses_left' : 'ai_uses_none')
        .replace('{total}', best + basic).replace('{best}', best).replace('{basic}', basic)
        .replace('{time}', renews.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
    document.querySelectorAll('.ai-usage').forEach(box => {
        box.classList.toggle('hidden', !getKey());
        box.querySelector('span').textContent = text;
    });
}

function useFood(food) {
    food.brand ||= $('db-brand').value.trim();
    $('ai-food-modal').style.display = 'none';
    fillForm(food);
}

// ---------- Otra IA, sin clave ----------

async function copyPrompt() {
    try {
        await navigator.clipboard.writeText(buildPrompt($('ai-food-text').value.trim(), photo));
        setStatus('ai-paste-status', '✅ ' + t('ai_prompt_copied'));
    } catch (err) {
        console.error('Prompt copy failed', err);
        setStatus('ai-paste-status', t('ai_copy_error'));
    }
}

function fillFromPaste() {
    const answer = $('ai-paste-area').value.trim();
    if (!answer) return setStatus('ai-paste-status', t('ai_paste_empty'));
    try {
        useFood(readAnswer(answer, photo));
    } catch (err) {
        if (!err.code) throw err;
        setStatus('ai-paste-status', t(err.code === 'mismatch' ? 'paste_mismatch_msg' : 'paste_invalid_msg'));
    }
}

/** Botón con la ruedita de carga: se ve que está trabajando y no se puede tocar otra vez. */
function setBusy(id, busy, textKey) {
    const button = $(id);
    button.disabled = busy;
    button.classList.toggle('is-busy', busy);
    button.textContent = t(textKey);
}

function setStatus(id, text) { $(id).textContent = text; }

function errorText(err) {
    const known = ['key', 'limit', 'busy', 'offline', 'unreadable', 'mismatch', 'photo'];
    return t('ai_error_' + (known.includes(err.code) ? err.code : 'failed'));
}
