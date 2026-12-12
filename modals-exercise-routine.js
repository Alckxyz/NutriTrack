import { t } from './i18n.js';

export const routineModals = `
    <!-- Modal for prompting routine name -->
    <div id="routine-prompt-modal" class="modal">
        <div class="modal-content" style="max-width: 350px; position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); margin: 0;">
            <span class="close-btn">&times;</span>
            <h2 id="routine-prompt-title" data-t="add_routine">Nueva Rutina</h2>
            <div class="form-group" style="margin-top: 1rem;">
                <label id="routine-prompt-label" data-t="prompt_new_routine">Nombre de la rutina:</label>
                <input type="text" id="routine-prompt-input" placeholder="Ej: Empuje A">
            </div>
            <button id="confirm-routine-btn" class="primary-btn" style="width: 100%;">Crear</button>
        </div>
    </div>

    <!-- Modal for Managing Exercise Plans -->
    <div id="exercise-plans-modal" class="modal">
        <div class="modal-content" style="max-width: 400px;">
            <span class="close-btn">&times;</span>
            <h2>Mis planes</h2>
            <p style="font-size: 0.75rem; color: var(--text-light); margin: 0.25rem 0 0 0;">Toca un plan para verlo. ✏️ cambia el nombre.</p>
            <div id="exercise-plans-list" class="library-list" style="margin: 1rem 0; max-height: 300px;">
                <!-- List of exercise plans with rename/delete -->
            </div>
            <button id="add-exercise-plan-btn" class="add-btn" style="width: 100%;">+ Nuevo Plan</button>
        </div>
    </div>

    <!-- Modal for Managing Routines -->
    <div id="manage-routines-modal" class="modal">
        <div class="modal-content" style="max-width: 400px;">
            <span class="close-btn">&times;</span>
            <h2 data-t="manage_routines_title">Gestionar Rutinas</h2>
            <div id="manage-routines-list" class="library-list" style="margin: 1rem 0; max-height: 300px;">
                <!-- List of routines with rename/delete -->
            </div>
            <button id="add-routine-modal-btn" class="add-btn" style="width: 100%;">+ Nueva Rutina</button>
        </div>
    </div>

    <!-- Modal "Mis Ejercicios": lista de ejercicios con borrado completo -->
    <div id="manage-exercises-modal" class="modal">
        <div class="modal-content" style="max-width: 450px;">
            <span class="close-btn">&times;</span>
            <h2 data-t="manage_exercises_title">Mis Ejercicios</h2>
            <button id="new-library-exercise-btn" class="primary-btn" style="width: 100%; margin-top: 0.5rem;">➕ Nuevo ejercicio</button>
            <div id="manage-extra-exercises" style="margin: 0.75rem 0; padding-bottom: 0.5rem; border-bottom: 1px solid var(--border);"></div>
            <p data-t="manage_exercises_hint" style="font-size: 0.8rem; color: var(--text-light); margin: 0.5rem 0;">Aquí se crean tus ejercicios; en las rutinas solo se eligen. Al borrar un ejercicio se quita de todas tus rutinas y se elimina todo su historial de progresión. No se puede deshacer.</p>
            <div style="display: flex; gap: 8px; margin-bottom: 0.5rem;">
                <input type="text" id="manage-exercises-search" data-t-placeholder="search_exercise_placeholder" placeholder="Buscar ejercicio..." style="flex: 1; min-width: 0;">
                <select id="manage-exercises-sort" class="settings-select" style="width: auto; padding: 6px 8px;" title="Ordenar">
                    <option value="name" data-t="sort_name">Nombre (A-Z)</option>
                    <option value="created_desc" data-t="sort_created_desc">Más recientes</option>
                    <option value="created_asc" data-t="sort_created_asc">Más antiguos</option>
                    <option value="modified" data-t="sort_modified">Última modificación</option>
                </select>
            </div>
            <div id="manage-exercises-list" class="library-list" style="margin: 0.5rem 0 1rem 0; max-height: 400px; overflow-y: auto;">
                <!-- Lista de ejercicios -->
            </div>
        </div>
    </div>

    <!-- Modal for Editing Exercises within a Routine (Reordering) -->
    <div id="routine-editor-modal" class="modal">
        <div class="modal-content" style="max-width: 450px;">
            <span class="close-btn">&times;</span>
            <h2 id="routine-editor-title">Editar Rutina</h2>
            
            <div class="form-group" style="margin-top: 1rem; margin-bottom: 1.5rem;">
                <label>Nombre de la Rutina</label>
                <input type="text" id="routine-editor-name-input" style="width: 100%; background: var(--input-bg); color: var(--text); border: 1px solid var(--border); border-radius: 6px; padding: 10px;">
            </div>

            <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; margin: 0.5rem 0; border-top: 1px solid var(--border); padding-top: 1rem;">
                <strong style="font-size: 0.9rem;">Ejercicios</strong>
                <button id="routine-reorder-btn" class="secondary-btn" style="padding: 6px 12px; font-size: 0.85rem;">↕️ Cambiar orden de los ejercicios</button>
            </div>
            <div id="routine-reorder-hint" class="hidden" style="font-size: 0.8rem; color: var(--primary); margin-bottom: 0.5rem; text-align: center;">
                Mantén pulsado un ejercicio y arrástralo a su nuevo lugar. Luego pulsa «Guardar orden».
            </div>
            <div id="routine-editor-exercises-list" class="library-list" style="margin-bottom: 1rem; max-height: 350px; overflow-y: auto; background: rgba(0,0,0,0.2);">
            </div>
            <!-- Solo mientras se cambia el orden -->
            <div id="routine-reorder-actions" class="hidden" style="display: flex; gap: 10px; margin-top: 20px;">
                <button id="routine-reorder-cancel-btn" class="secondary-btn" style="flex: 1; padding: 12px;">Cancelar</button>
                <button id="routine-reorder-save-btn" class="primary-btn" style="flex: 2; padding: 12px;">💾 Guardar orden</button>
            </div>
            <div id="routine-editor-main-actions" style="display: flex; gap: 10px; margin-top: 20px;">
                <button class="delete-btn delete-routine-btn-editor" style="flex: 1; padding: 12px;">Borrar Rutina</button>
                <button class="primary-btn close-routine-editor-btn" style="flex: 2; padding: 12px;">Hecho</button>
            </div>
        </div>
    </div>
`;