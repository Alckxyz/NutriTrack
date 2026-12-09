import { t } from './i18n.js';

export const editorModals = `
    <!-- Modal for adding/editing exercises -->
    <div id="exercise-modal" class="modal">
        <div class="modal-content" style="max-width: 450px;">
            <span class="close-btn">&times;</span>
            <h2 id="ex-modal-title" data-t="add_exercise">${t('add_exercise')}</h2>
            <form id="exercise-form">
                <input type="hidden" id="ex-routine-id">
                <input type="hidden" id="ex-edit-id">
                <div class="form-group">
                    <label data-t="prompt_exercise_name">${t('prompt_exercise_name')}</label>
                    <input type="text" id="ex-name" required placeholder="Ej: Press de Banca" list="exercise-names-list" autocomplete="off">
                    <datalist id="exercise-names-list"></datalist>
                </div>
                <div class="stats-form-grid">
                    <div class="form-group">
                        <label data-t="sets">${t('sets')}</label>
                        <input type="number" id="ex-sets" value="3" min="1">
                    </div>
                    <div class="form-group">
                        <label id="ex-reps-label" data-t="reps">${t('reps')}</label>
                        <div style="display: flex; gap: 4px; align-items: center;">
                            <input type="number" id="ex-reps" value="10" min="1" placeholder="Objetivo" style="flex: 1;">
                            <div style="display: flex; flex-direction: column; gap: 2px;">
                                <input type="number" id="ex-min-reps" placeholder="Min" style="font-size: 0.75rem; padding: 4px; width: 60px; height: 26px;">
                                <input type="number" id="ex-max-reps" placeholder="Max" style="font-size: 0.75rem; padding: 4px; width: 60px; height: 26px;">
                            </div>
                        </div>
                    </div>
                    <div class="form-group">
                        <label data-t="weight">${t('weight')}</label>
                        <div style="display: flex; gap: 4px;">
                            <input type="number" id="ex-weight" value="0" step="any" min="0" style="flex: 1;">
                            <select id="ex-weight-unit" class="settings-select" style="width: 85px; padding: 10px;">
                                <option value="kg">kg</option>
                                <option value="plates" data-t="unit_plates">${t('unit_plates')}</option>
                            </select>
                        </div>
                    </div>
                </div>

                <div id="ex-weight-per-plate-group" class="form-group hidden">
                    <label data-t="weight_per_plate_label">Peso por placa (opcional)</label>
                    <input type="number" id="ex-weight-per-plate" placeholder="Ej: 5" step="0.5" min="0">
                </div>

                <div class="form-group">
                    <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; background: rgba(var(--secondary-rgb), 0.05); padding: 10px; border-radius: 6px; border: 1px solid rgba(var(--secondary-rgb), 0.1);">
                        <input type="checkbox" id="ex-partial-reps-enabled">
                        <span data-t="partial_reps_hint">Permitir registrar repeticiones parciales</span>
                    </label>
                </div>
                <div class="stats-form-grid">
                    <div class="form-group">
                        <label data-t="tracking_mode_label">Modo seguimiento</label>
                        <select id="ex-tracking-mode" class="settings-select">
                            <option value="reps" data-t="tracking_mode_reps">Repeticiones</option>
                            <option value="time" data-t="tracking_mode_time">Tiempo</option>
                        </select>
                        <div id="prep-time-group" class="hidden">
                            <label for="ex-prep-time" data-t="prep_time_label" style="margin-top: 8px; display: block;">Preparación (seg)</label>
                            <input type="number" id="ex-prep-time" value="10" min="0" max="120" step="1">
                        </div>
                    </div>
                    <div id="time-mode-group" class="form-group hidden">
                        <label data-t="time_mode_label">Modo cronómetro</label>
                        <select id="ex-time-mode" class="settings-select">
                            <option value="single" data-t="time_mode_single">Un solo cronómetro</option>
                            <option value="unilateral" data-t="time_mode_unilateral">Dos (Unilateral)</option>
                        </select>
                        <div style="position: relative;">
                            <!-- Explicación breve: aparece encima del título al tocar el campo -->
                            <small id="ex-stop-delay-hint" data-t="stop_delay_hint" style="position: absolute; left: 0; right: 0; bottom: calc(100% - 6px); font-size: 0.72rem; line-height: 1.2; color: var(--text-light); background: var(--card-bg-alt); padding: 2px 4px; border-radius: 4px; opacity: 0; transition: opacity 0.25s; pointer-events: none;">Segundos que se restan si paras el cronómetro antes de tiempo</small>
                            <label for="ex-stop-delay" data-t="stop_delay_label" style="margin-top: 8px; display: block;">Descuento (seg)</label>
                        </div>
                        <input type="number" id="ex-stop-delay" value="3" min="0" max="30" step="1">
                    </div>
                    <div class="form-group">
                        <label data-t="load_mode_label">Peso</label>
                        <select id="ex-load-mode" class="settings-select">
                            <option value="external_total" data-t="load_mode_total">Total</option>
                            <option value="external_single" data-t="load_mode_single">Por mano</option>
                            <option value="bodyweight" data-t="load_mode_bodyweight">Corporal</option>
                        </select>
                    </div>
                </div>
                <div class="stats-form-grid">
                    <div class="form-group">
                        <label data-t="rest_between_sets">${t('rest_between_sets')}</label>
                        <input type="number" id="ex-rest-sets" value="1" min="0" step="0.1">
                    </div>
                    <div class="form-group">
                        <label data-t="rest_between_exercises">${t('rest_between_exercises')}</label>
                        <input type="number" id="ex-rest-exercises" value="2" min="0" step="0.1">
                    </div>
                </div>
                <button type="submit" id="ex-save-btn" class="primary-btn" style="width: 100%; margin-top: 10px;" data-t="confirm">${t('confirm')}</button>
            </form>
        </div>
    </div>

    <!-- Modal for replacing exercise -->
    <div id="replace-exercise-modal" class="modal">
        <div class="modal-content" style="max-width: 400px;">
            <span class="close-btn">&times;</span>
            <h2 data-t="replace_exercise">${t('replace_exercise')}</h2>
            <div class="form-group" style="margin-top: 1rem;">
                <label data-t="prompt_exercise_name">Nuevo nombre:</label>
                <input type="text" id="replace-ex-name" required autocomplete="off">
            </div>
            <div class="form-group">
                <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
                    <input type="checkbox" id="replace-ex-keep-prog" checked>
                    <span data-t="keep_progression">${t('keep_progression')}</span>
                </label>
            </div>
            <button id="confirm-replace-btn" class="primary-btn" style="width: 100%;">Reemplazar</button>
        </div>
    </div>
`;