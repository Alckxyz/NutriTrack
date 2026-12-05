import { translations } from './translations.js';

// La app solo está en español. El segundo parámetro se ignora; se mantiene
// para no romper llamadas antiguas del tipo t('clave', algo).
export function t(key) {
    return translations.es[key] || key;
}

export function tUnit(unitCode, _lang, isRecipe = false) {
    if (isRecipe && unitCode === 'unit') return t('portions_unit');
    const key = 'unit_' + unitCode;
    const translated = t(key);
    // Si no hay traducción se muestra el código tal cual
    return (translated === key) ? unitCode : translated;
}

export function updateUILanguage() {
    document.querySelectorAll('[data-t]').forEach(el => {
        el.textContent = t(el.getAttribute('data-t'));
    });
    document.querySelectorAll('[data-t-placeholder]').forEach(el => {
        el.placeholder = t(el.getAttribute('data-t-placeholder'));
    });
}
