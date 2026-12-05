import { renderMeals } from './ui-meals.js';
import { updateSummary } from './ui-summary.js';
import { renderLibraryList, renderFoodResults, renderRecipeLibraryList } from './ui-library.js';

export function renderAll(options) {
    renderMeals({ ...options, onRenderAll: () => renderAll(options) });
    updateSummary();
}

export {
    renderMeals,
    updateSummary,
    renderLibraryList,
    renderFoodResults,
    renderRecipeLibraryList
};
