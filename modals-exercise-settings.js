import { t } from './i18n.js';

export const exerciseSettingsModals = `
    <!-- Modal for Exercise Settings -->
    <div id="exercise-settings-modal" class="modal">
        <div class="modal-content" style="max-width: 400px;">
            <span class="close-btn">&times;</span>
            <h2 data-t="exercise_settings_title">Ajustes de Entrenamiento</h2>
            
            <div class="settings-section" style="margin-top: 1.5rem;">
                <h3 data-t="settings_preferences">Preferencias</h3>
                <div class="form-group" style="display: flex; justify-content: space-between; align-items: center; background: var(--input-bg); padding: 12px; border-radius: 8px; border: 1px solid var(--border);">
                    <label data-t="enable_timer_label" style="margin-bottom: 0;">Temporizador de descanso</label>
                    <label class="switch">
                        <input type="checkbox" id="timer-enabled-checkbox">
                        <span class="slider round"></span>
                    </label>
                </div>
                <div class="form-group" style="background: var(--input-bg); padding: 12px; border-radius: 8px; border: 1px solid var(--border);">
                    <label for="timer-volume-range" style="display: flex; justify-content: space-between; margin-bottom: 8px;">
                        <span data-t="timer_volume_label">Volumen del cronómetro</span>
                        <span id="timer-volume-value" style="color: var(--primary); font-weight: bold;">80%</span>
                    </label>
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <span>🔈</span>
                        <input type="range" id="timer-volume-range" class="volume-range" min="0" max="100" step="5" value="80" style="flex: 1; --fill: 80%;">
                        <span>🔊</span>
                        <button id="timer-volume-test" class="secondary-btn" type="button" style="padding: 6px 10px;" data-t="timer_volume_test">Probar</button>
                    </div>
                </div>
                <div class="form-group" style="display: flex; justify-content: space-between; align-items: center; gap: 10px; background: var(--input-bg); padding: 12px; border-radius: 8px; border: 1px solid var(--border);">
                    <label for="timer-stop-delay-input" style="margin-bottom: 0;">
                        <span data-t="timer_stop_delay_label">Descontar al parar antes (seg)</span><br>
                        <small style="color: var(--text-light);" data-t="timer_stop_delay_hint">En ejercicios por tiempo, si paras el cronómetro antes de que termine, se resta este tiempo (lo que tardas en tomar el móvil). Pon 0 para no restar nada</small>
                    </label>
                    <input type="number" id="timer-stop-delay-input" min="0" max="30" step="1" value="3" inputmode="numeric" style="width: 70px; text-align: center;">
                </div>
                <!-- Solo en la app Android -->
                <div id="timer-phase-notify-row" class="form-group hidden" style="display: flex; justify-content: space-between; align-items: center; gap: 10px; background: var(--input-bg); padding: 12px; border-radius: 8px; border: 1px solid var(--border);">
                    <label for="timer-phase-notify-checkbox" style="margin-bottom: 0;">
                        <span data-t="timer_phase_notify_label">Avisos al terminar la preparación, el ejercicio y el descanso</span><br>
                        <small style="color: var(--text-light);" data-t="timer_phase_notify_hint">Se borran solos a los 5 segundos. El sonido y la vibración suenan igual aunque esté apagado</small>
                    </label>
                    <label class="switch">
                        <input type="checkbox" id="timer-phase-notify-checkbox">
                        <span class="slider round"></span>
                    </label>
                </div>
                <div id="timer-vibrate-row" class="form-group hidden" style="display: flex; justify-content: space-between; align-items: center; background: var(--input-bg); padding: 12px; border-radius: 8px; border: 1px solid var(--border);">
                    <label data-t="timer_vibrate_label" style="margin-bottom: 0;">Vibrar con la alarma de descanso</label>
                    <label class="switch">
                        <input type="checkbox" id="timer-vibrate-checkbox">
                        <span class="slider round"></span>
                    </label>
                </div>
            </div>

            <div class="settings-section">
                <h3 data-t="settings_data_management">Gestión de Datos</h3>
                <div class="settings-grid">
                    <button id="export-routines-btn" class="secondary-btn" data-t="export_routines">Exportar Rutinas</button>
                    <button id="import-routines-btn" class="secondary-btn" data-t="import_routines">Importar Rutinas</button>
                </div>
            </div>
        </div>
    </div>
`;