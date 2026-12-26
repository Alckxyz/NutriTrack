import { t } from './i18n.js';

export const settingsModals = `
    <!-- Modal for Settings -->
    <div id="settings-modal" class="modal">
        <div class="modal-content" style="max-width: 450px;">
            <span class="close-btn">&times;</span>
            <h2 data-t="settings_title">${t('settings_title')}</h2>
            
            <div class="settings-section">
                <h3 data-t="settings_preferences">${t('settings_preferences')}</h3>
                <div class="form-group">
                    <label data-t="display_name_label">${t('display_name_label')}</label>
                    <div style="display: flex; gap: 8px;">
                        <input type="text" id="display-name-input" placeholder="Tu nombre...">
                        <button id="save-profile-btn" class="primary-btn" data-t="save_profile">${t('save_profile')}</button>
                    </div>
                </div>
                <div class="form-group">
                    <label data-t="mode_label">${t('mode_label')}</label>
                    <select id="mode-selector" class="settings-select">
                        <option value="standard" data-t="mode_standard">${t('mode_standard')}</option>
                        <option value="daily" data-t="mode_daily">${t('mode_daily')}</option>
                    </select>
                </div>
            </div>

            <div class="settings-section">
                <h3 data-t="settings_data_management">${t('settings_data_management')}</h3>
                <div class="settings-grid">
                    <button id="export-db-btn" class="secondary-btn" data-t="export_db">${t('export_db')}</button>
                    <button id="import-db-btn" class="secondary-btn" data-t="import_db">${t('import_db')}</button>
                </div>
            </div>

            <div class="settings-section">
                <h3 data-t="daily_goals_title">${t('daily_goals_title')}</h3>
                <div class="stats-form-grid">
                    <div class="form-group">
                        <label data-t="protein">${t('protein')} (g)</label>
                        <input type="number" id="goal-protein" step="0.1" placeholder="150">
                    </div>
                    <div class="form-group">
                        <label data-t="carbs">${t('carbs')} (g)</label>
                        <input type="number" id="goal-carbs" step="0.1" placeholder="200">
                    </div>
                    <div class="form-group">
                        <label data-t="fat">${t('fat')} (g)</label>
                        <input type="number" id="goal-fat" step="0.1" placeholder="70">
                    </div>
                    <div class="form-group">
                        <label data-t="fiber">${t('fiber')} (g)</label>
                        <input type="number" id="goal-fiber" step="0.1" placeholder="30">
                    </div>
                    <div class="form-group" style="grid-column: span 2; text-align: center; background: #252525; padding: 10px; border-radius: 6px; border: 1px solid var(--border); margin-top: 5px;">
                        <div id="goal-calories-display" style="font-weight: bold; color: var(--primary); font-size: 0.95rem;">Calculated Calories: 0 kcal</div>
                        <input type="hidden" id="goal-calories">
                    </div>
                </div>
                <div class="settings-grid" style="margin-top: 10px;">
                    <button id="save-goals-btn" class="primary-btn" data-t="save_goals">${t('save_goals')}</button>
                    <button id="open-wizard-btn" class="secondary-btn" data-t="calculate_auto">${t('calculate_auto')}</button>
                </div>
            </div>

            <div class="settings-section">
                <h3 data-t="settings_plans">${t('settings_plans')}</h3>
                <div class="settings-grid">
                    <button id="export-plan-btn" class="primary-btn" data-t="export_plan">${t('export_plan')}</button>
                    <button id="import-plan-btn" class="primary-btn" data-t="import_plan">${t('import_plan')}</button>
                </div>
            </div>

            <div class="settings-section">
                <h3 data-t="ai_settings_title">${t('ai_settings_title')}</h3>
                <button type="button" id="ai-settings-btn" class="secondary-btn" style="width: 100%;" data-t="ai_settings_btn">${t('ai_settings_btn')}</button>
            </div>

            <div class="settings-section">
                <h3 data-t="settings_visible_micros">Micronutrientes Visibles</h3>
                <p style="font-size: 0.75rem; color: var(--text-light); margin-bottom: 10px;">Selecciona qué vitaminas y minerales quieres ver en el resumen diario.</p>
                <div id="visible-micros-selection" style="display: flex; flex-direction: column; gap: 8px; max-height: 180px; overflow-y: auto; padding: 10px; background: var(--input-bg); border-radius: 6px; border: 1px solid var(--border);">
                    <!-- Checkboxes will be injected here -->
                </div>
            </div>
        </div>
    </div>

    <!-- Rellenar un alimento con Gemini -->
    <div id="ai-food-modal" class="modal">
        <div class="modal-content">
            <span class="close-btn">&times;</span>
            <h2 data-t="ai_food_title">${t('ai_food_title')}</h2>
            <form id="ai-food-form">
                <div class="form-group">
                    <label for="ai-food-text" data-t="ai_food_label">${t('ai_food_label')}</label>
                    <input type="text" id="ai-food-text" autocomplete="off" maxlength="300" placeholder="${t('ai_food_placeholder')}" data-t-placeholder="ai_food_placeholder">
                </div>
                <p class="external-help" data-t="ai_photo_help">${t('ai_photo_help')}</p>
                <div class="settings-grid">
                    <button type="button" id="ai-camera-btn" class="secondary-btn" data-t="ai_camera_btn">${t('ai_camera_btn')}</button>
                    <button type="button" id="ai-gallery-btn" class="secondary-btn" data-t="ai_gallery_btn">${t('ai_gallery_btn')}</button>
                </div>
                <input type="file" id="ai-camera-input" accept="image/*" capture="environment" hidden>
                <input type="file" id="ai-gallery-input" accept="image/*" hidden>
                <div id="ai-photo" class="ai-photo hidden">
                    <img id="ai-photo-preview" alt="">
                    <button type="button" id="ai-photo-remove" class="secondary-btn" data-t="ai_photo_remove">${t('ai_photo_remove')}</button>
                </div>
                <p id="ai-food-status" class="ai-status" role="status"></p>
                <button type="submit" id="ai-food-submit" class="primary-btn" data-t="ai_submit">${t('ai_submit')}</button>
                <button type="button" id="ai-food-cancel" class="secondary-btn hidden" data-t="ai_cancel">${t('ai_cancel')}</button>
                <p class="ai-usage external-help hidden"><span></span> <a href="https://aistudio.google.com/rate-limit" target="_blank" rel="noopener" data-t="ai_uses_link">${t('ai_uses_link')}</a></p>
            </form>
            <details class="ai-guide ai-other">
                <summary data-t="ai_other_title">${t('ai_other_title')}</summary>
                <ol class="ai-steps">
                    <li data-t="ai_other_1">${t('ai_other_1')}</li>
                    <li data-t="ai_other_2">${t('ai_other_2')}</li>
                    <li data-t="ai_other_3">${t('ai_other_3')}</li>
                </ol>
                <button type="button" id="ai-copy-prompt" class="secondary-btn" data-t="ai_copy_prompt">${t('ai_copy_prompt')}</button>
                <textarea id="ai-paste-area" rows="6" aria-label="${t('ai_paste_placeholder')}" placeholder="${t('ai_paste_placeholder')}" data-t-placeholder="ai_paste_placeholder"></textarea>
                <p id="ai-paste-status" class="ai-status" role="status"></p>
                <button type="button" id="ai-paste-submit" class="primary-btn" data-t="ai_paste_submit">${t('ai_paste_submit')}</button>
            </details>
        </div>
    </div>

    <!-- Clave de Gemini -->
    <div id="ai-key-modal" class="modal">
        <div class="modal-content" style="max-width: 450px;">
            <span class="close-btn">&times;</span>
            <h2 data-t="ai_key_title">${t('ai_key_title')}</h2>
            <p class="external-help" data-t="ai_key_intro">${t('ai_key_intro')}</p>
            <p class="ai-usage external-help hidden"><span></span> <a href="https://aistudio.google.com/rate-limit" target="_blank" rel="noopener" data-t="ai_uses_link">${t('ai_uses_link')}</a></p>
            <details class="ai-guide" open>
                <summary data-t="ai_guide_title">${t('ai_guide_title')}</summary>
                <ol class="ai-steps">
                    <li data-t="ai_guide_1">${t('ai_guide_1')}</li>
                    <li data-t="ai_guide_2">${t('ai_guide_2')}</li>
                    <li data-t="ai_guide_3">${t('ai_guide_3')}</li>
                    <li data-t="ai_guide_4">${t('ai_guide_4')}</li>
                    <li data-t="ai_guide_5">${t('ai_guide_5')}</li>
                    <li data-t="ai_guide_6">${t('ai_guide_6')}</li>
                </ol>
                <a class="ai-guide-link" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" data-t="ai_guide_link">${t('ai_guide_link')}</a>
                <ul class="ai-steps">
                    <li data-t="ai_guide_free">${t('ai_guide_free')}</li>
                    <li data-t="ai_guide_limit">${t('ai_guide_limit')}</li>
                    <li data-t="ai_guide_age">${t('ai_guide_age')}</li>
                </ul>
            </details>
            <form id="ai-key-form">
                <input type="password" id="ai-key-input" autocomplete="off" data-t-placeholder="ai_key_placeholder" placeholder="${t('ai_key_placeholder')}" aria-label="${t('ai_key_title')}">
                <p id="ai-key-status" class="ai-status" role="status"></p>
                <button type="submit" id="ai-key-save" class="primary-btn" data-t="ai_key_save">${t('ai_key_save')}</button>
                <button type="button" id="ai-key-delete" class="secondary-btn hidden" data-t="ai_key_delete">${t('ai_key_delete')}</button>
            </form>
            <p class="external-help" data-t="ai_key_privacy">${t('ai_key_privacy')}</p>
        </div>
    </div>

    <!-- Goals Wizard Modal -->
    <div id="wizard-modal" class="modal">
        <div class="modal-content" style="max-width: 450px;">
            <span class="close-btn">&times;</span>
            <h2 data-t="wizard_title">${t('wizard_title')}</h2>
            <div class="form-group">
                <label data-t="sex_label">${t('sex_label')}</label>
                <select id="wiz-sex" class="settings-select">
                    <option value="male" data-t="sex_male">${t('sex_male')}</option>
                    <option value="female" data-t="sex_female">${t('sex_female')}</option>
                </select>
            </div>
            <div class="stats-form-grid">
                <div class="form-group">
                    <label data-t="age_label">${t('age_label')}</label>
                    <input type="number" id="wiz-age" placeholder="25">
                </div>
                <div class="form-group">
                    <label data-t="height_label">${t('height_label')}</label>
                    <input type="number" id="wiz-height" placeholder="175">
                </div>
            </div>
            <div class="form-group">
                <label data-t="weight_label">${t('weight_label')}</label>
                <input type="number" id="wiz-weight" placeholder="70" step="0.1">
            </div>
            <div class="form-group">
                <label data-t="activity_label">${t('activity_label')}</label>
                <p class="helper-text" data-t="wiz_activity_prompt" style="font-size: 0.75rem; color: var(--text-light); margin-bottom: 8px;">${t('wiz_activity_prompt')}</p>
                <div id="wiz-activity-list" class="activity-list">
                    <label class="activity-option">
                        <input type="radio" name="wiz-activity" value="1.2" checked>
                        <div class="option-content">
                            <strong data-t="act_sedentary">${t('act_sedentary')} (1.2)</strong>
                            <span data-t="act_sedentary_desc">${t('act_sedentary_desc')}</span>
                        </div>
                    </label>
                    <label class="activity-option">
                        <input type="radio" name="wiz-activity" value="1.375">
                        <div class="option-content">
                            <strong data-t="act_light">${t('act_light')} (1.375)</strong>
                            <span data-t="act_light_desc">${t('act_light_desc')}</span>
                        </div>
                    </label>
                    <label class="activity-option">
                        <input type="radio" name="wiz-activity" value="1.55">
                        <div class="option-content">
                            <strong data-t="act_moderate">${t('act_moderate')} (1.55)</strong>
                            <span data-t="act_moderate_desc">${t('act_moderate_desc')}</span>
                        </div>
                    </label>
                    <label class="activity-option">
                        <input type="radio" name="wiz-activity" value="1.725">
                        <div class="option-content">
                            <strong data-t="act_active">${t('act_active')} (1.725)</strong>
                            <span data-t="act_active_desc">${t('act_active_desc')}</span>
                        </div>
                    </label>
                    <label class="activity-option">
                        <input type="radio" name="wiz-activity" value="1.9">
                        <div class="option-content">
                            <strong data-t="act_very_active">${t('act_very_active')} (1.9)</strong>
                            <span data-t="act_very_active_desc">${t('act_very_active_desc')}</span>
                        </div>
                    </label>
                </div>
            </div>
            <div class="stats-form-grid">
                <div class="form-group">
                    <label data-t="goal_label">${t('goal_label')}</label>
                    <select id="wiz-goal" class="settings-select">
                        <option value="lose" data-t="goal_lose">${t('goal_lose')}</option>
                        <option value="maintain" data-t="goal_maintain">${t('goal_maintain')}</option>
                        <option value="gain" data-t="goal_gain">${t('goal_gain')}</option>
                    </select>
                </div>
                <div id="wiz-speed-group" class="form-group">
                    <label data-t="speed_label">${t('speed_label')}</label>
                    <select id="wiz-speed" class="settings-select">
                        <option value="slow" data-t="speed_slow">${t('speed_slow')}</option>
                        <option value="normal" data-t="speed_normal" selected>${t('speed_normal')}</option>
                        <option value="fast" data-t="speed_fast">${t('speed_fast')}</option>
                    </select>
                </div>
            </div>
            <div class="form-group" style="grid-column: 1 / -1;">
                <label data-t="wizard_training_label">${t('wizard_training_label')}</label>
                <div id="wiz-training-list" class="activity-list">
                    <label class="activity-option">
                        <input type="radio" name="wiz-training" value="light_cardio" checked>
                        <div class="option-content">
                            <strong data-t="train_light_cardio">${t('train_light_cardio')}</strong>
                            <span data-t="train_light_cardio_desc">${t('train_light_cardio_desc')}</span>
                        </div>
                    </label>
                    <label class="activity-option">
                        <input type="radio" name="wiz-training" value="intense_cardio">
                        <div class="option-content">
                            <strong data-t="train_intense_cardio">${t('train_intense_cardio')}</strong>
                            <span data-t="train_intense_cardio_desc">${t('train_intense_cardio_desc')}</span>
                        </div>
                    </label>
                    <label class="activity-option">
                        <input type="radio" name="wiz-training" value="strength">
                        <div class="option-content">
                            <strong data-t="train_strength">${t('train_strength')}</strong>
                            <span data-t="train_strength_desc">${t('train_strength_desc')}</span>
                        </div>
                    </label>
                    <label class="activity-option">
                        <input type="radio" name="wiz-training" value="mixed">
                        <div class="option-content">
                            <strong data-t="train_mixed">${t('train_mixed')}</strong>
                            <span data-t="train_mixed_desc">${t('train_mixed_desc')}</span>
                        </div>
                    </label>
                    <label class="activity-option">
                        <input type="radio" name="wiz-training" value="performance">
                        <div class="option-content">
                            <strong data-t="train_performance">${t('train_performance')}</strong>
                            <span data-t="train_performance_desc">${t('train_performance_desc')}</span>
                        </div>
                    </label>
                </div>
            </div>
            <div id="wizard-results" class="hidden" style="margin-top: 15px; padding: 12px; background: rgba(129, 199, 132, 0.1); border: 1px solid var(--primary); border-radius: 8px;">
                <h4 style="color: var(--primary); margin-bottom: 8px; font-size: 0.9rem;">Calculation Summary:</h4>
                <div id="wizard-summary-text" style="font-size: 0.8rem; line-height: 1.4; color: var(--text);"></div>
            </div>
            <div class="settings-grid" style="margin-top: 15px;">
                <button id="calculate-btn" class="secondary-btn" style="width: 100%;">Calculate</button>
                <button id="calculate-apply-btn" class="primary-btn hidden" style="width: 100%;" data-t="calculate_apply">${t('calculate_apply')}</button>
            </div>
        </div>
    </div>
`;