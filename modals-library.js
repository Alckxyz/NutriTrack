import { t } from './i18n.js';

export const libraryModals = `
    <!-- Modal for adding/editing food in Food List -->
    <div id="db-modal" class="modal">
        <div class="modal-content">
            <span class="close-btn">&times;</span>
            <h2 id="db-modal-title" data-t="db_modal_title_add">${t('db_modal_title_add')}</h2>
            <div id="db-sources" class="db-sources">
                <button type="button" id="external-search-btn" class="secondary-btn" data-t="external_search_btn">${t('external_search_btn')}</button>
                <button type="button" id="scan-barcode-btn" class="secondary-btn" data-t="external_scan_btn">${t('external_scan_btn')}</button>
                <button type="button" id="ai-food-btn" class="secondary-btn" data-t="ai_fill_btn">${t('ai_fill_btn')}</button>
                <button type="button" id="paste-food-btn" class="secondary-btn" data-t="paste_food">${t('paste_food')}</button>
            </div>
            <p id="db-source-note" class="db-source-note hidden"></p>
            <form id="new-food-form">
                <input type="hidden" id="db-edit-id">
                <div class="stats-form-grid">
                    <div class="form-group">
                        <label data-t="name_label">${t('name_label')}</label>
                        <input type="text" id="db-name" required>
                    </div>
                    <div class="form-group">
                        <label data-t="brand_label">${t('brand_label')}</label>
                        <input type="text" id="db-brand">
                    </div>
                </div>
                <div class="form-group">
                    <label for="db-barcode" data-t="barcode_label">${t('barcode_label')}</label>
                    <div class="scan-code-row">
                        <input type="text" id="db-barcode" inputmode="numeric" autocomplete="off" maxlength="16" placeholder="7501234567893">
                        <button type="button" id="db-barcode-scan" class="secondary-btn" title="${t('scan_title')}" aria-label="${t('scan_title')}">📷</button>
                    </div>
                </div>
                <div class="stats-form-grid">
                    <div class="form-group">
                        <label data-t="base_amount_label">${t('base_amount_label')}</label>
                        <input type="number" id="db-base-amount" step="any" min="0.001" value="100" required>
                    </div>
                    <div class="form-group">
                        <label data-t="default_unit_label">${t('default_unit_label')}</label>
                        <input type="text" id="db-default-unit" class="settings-select" list="default-units-list" placeholder="e.g. g, ml, cup, glass...">
                        <datalist id="default-units-list">
                            <option value="g">
                            <option value="ml">
                            <option value="unit">
                            <option value="cup">
                            <option value="tbsp">
                            <option value="tsp">
                            <option value="oz">
                        </datalist>
                    </div>
                </div>
                <div class="stats-form-grid">
                    <div class="form-group">
                        <label><span data-t="protein">${t('protein')}</span> (g)*</label>
                        <input type="number" id="db-protein" step="any" required>
                    </div>
                    <div class="form-group">
                        <label><span data-t="carbs">${t('carbs')}</span> (g)*</label>
                        <input type="number" id="db-carbs" step="any" required>
                    </div>
                    <div class="form-group">
                        <label><span data-t="fat">${t('fat')}</span> (g)*</label>
                        <input type="number" id="db-fat" step="any" required>
                    </div>
                    <div class="form-group">
                        <label><span data-t="fiber">${t('fiber')}</span> (g)</label>
                        <input type="number" id="db-fiber" step="any">
                    </div>
                </div>

                <div class="dynamic-nutrients-section">
                    <div class="section-header-mini">
                        <h3 data-t="vitamins">${t('vitamins')}</h3>
                        <button type="button" class="add-mini-btn" id="add-vitamin-btn" data-t="add_btn">${t('add_btn')}</button>
                    </div>
                    <div id="db-vitamins-container" class="nutrients-input-list"></div>

                    <div class="section-header-mini">
                        <h3 data-t="minerals">${t('minerals')}</h3>
                        <button type="button" class="add-mini-btn" id="add-mineral-btn" data-t="add_btn">${t('add_btn')}</button>
                    </div>
                    <div id="db-minerals-container" class="nutrients-input-list"></div>
                </div>

                <div class="conversions-section">
                    <div class="section-header-mini">
                        <h3 data-t="conversions_title">${t('conversions_title')}</h3>
                        <button type="button" class="add-mini-btn" id="add-conversion-btn" data-t="add_unit_conversion">${t('add_unit_conversion')}</button>
                    </div>
                    <div id="db-conversions-container" class="nutrients-input-list"></div>
                    <p style="font-size:0.7rem; color:var(--text-light); margin-top:5px; font-style:italic;">* Estas conversiones son públicas y visibles para todos los usuarios.</p>
                </div>

                <div style="display: flex; flex-direction: column; gap: 10px; margin-top: 20px;">
                    <button type="submit" id="db-save-btn" class="primary-btn" style="width: 100%;" data-t="save_to_list">${t('save_to_list')}</button>
                    <button type="button" id="db-to-recipe-btn" class="secondary-btn hidden" style="width: 100%; color: var(--primary); border: 1px solid var(--primary);" data-t="to_recipe_btn">👨‍🍳 Convertir en Receta</button>
                </div>
            </form>
        </div>
    </div>

    <!-- Modal for managing the food list -->
    <div id="library-modal" class="modal">
        <div class="modal-content" style="max-width: 600px;">
            <span class="close-btn">&times;</span>
            <h2 data-t="library_title">${t('library_title')}</h2>
            <div class="library-controls">
                <input type="text" id="library-search-input" placeholder="${t('search_library_placeholder')}" data-t-placeholder="search_library_placeholder" style="flex: 1; padding:10px; border-radius:6px; border:1px solid var(--border); background:var(--input-bg); color:var(--text);">
                <select id="library-sort-select" style="padding:10px; border-radius:6px; border:1px solid var(--border); background:var(--input-bg); color:var(--text); cursor:pointer;">
                    <option value="name" data-t="sort_name">${t('sort_name')}</option>
                    <option value="newest" data-t="sort_newest">${t('sort_newest')}</option>
                    <option value="edited" data-t="sort_edited">${t('sort_edited')}</option>
                </select>
            </div>
            <div id="library-list" class="library-list"></div>
        </div>
    </div>
`;