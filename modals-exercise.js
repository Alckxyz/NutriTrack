import { routineModals } from './modals-exercise-routine.js';
import { editorModals } from './modals-exercise-editor.js';
import { sessionModals } from './modals-exercise-session.js';
import { statsModals } from './modals-exercise-stats.js';
import { exerciseSettingsModals } from './modals-exercise-settings.js';

export const exerciseModals = `
    ${routineModals}
    ${editorModals}
    ${sessionModals}
    ${statsModals}
    ${exerciseSettingsModals}
`;