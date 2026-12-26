import { isValidBarcode } from './barcode.js';
import { state } from './state.js';
import { dom } from './dom-elements.js';
import * as FB from './firebase-config.js';
import { t } from './i18n.js';
import * as Utils from './utils.js';
import * as Nutrients from './nutrient-utils.js';
import { parsePastedFood, exceedsBaseAmount } from './food-paste-parser.js';

export const AI_PROMPT = `Eres una base de datos de nutrición. Te diré un alimento y me darás sus nutrientes, para copiarlos en una app que lee tu respuesta línea por línea.

Si no hay ningún alimento al final de este mensaje, responde solo: Estoy listo
Después, cada mensaje mío será un alimento. Responde solo con el formato, sin saludos, explicaciones, negritas ni viñetas.

FORMATO:
Nombre
Proteína: número
Carbohidratos: número
Grasas: número
Fibra: número
Unidades:
g: número
Vitaminas:
Vit C: número
Minerales:
Potasio: número
Calcio: número
Magnesio: número
Hierro: número

CANTIDAD
1. Si digo gramos o mililitros, usa esa cantidad. Si no digo ninguna cantidad, usa 100.
2. Escribe "g:". Solo para bebidas, leche y caldos escribe "ml:" en su lugar. El aceite, la miel y el yogur van en g.
3. Si digo una medida sin peso (una taza, 2 unidades, un vaso), calcula cuánto pesa en total, pon ese peso en g o ml y añade debajo la medida con su número. Ejemplo: 2 huevos son "g: 100" y debajo "unidad: 2".
4. No añadas medidas que yo no haya dicho.
5. TODOS los valores deben ser para la cantidad escrita en g o ml. Si conoces los valores por 100, multiplícalos por la cantidad y divídelos entre 100. Comprueba al final: proteína + carbohidratos + grasas nunca puede superar la cantidad en g o ml.

NOMBRE
6. Escribe solo el nombre, sin cantidad ni envase.
7. Si digo cómo está preparado, ponlo entre paréntesis: Trucha (frita). Usa los valores de esa preparación.
8. Si no digo cómo está preparado y es carne, pescado, huevo, arroz, pasta, legumbre, papa u otro alimento que se cocina, es SIEMPRE crudo: escribe (crudo) o (cruda) en el nombre y usa los valores en crudo. Arroz, pasta y legumbres crudos están secos: tienen entre 60 y 80 de carbohidratos por 100 g, no entre 20 y 30, que es el valor cocido.
9. Si se come tal cual (fruta, verdura de ensalada, pan, queso, yogur, leche, aceite, producto envasado), no pongas paréntesis.
10. Solo si digo una marca, añade debajo del nombre una línea "Marca: " con la marca, y no la repitas en el nombre.

VALORES
11. Usa valores promedio de tablas oficiales, como USDA. Si te doy los datos de una etiqueta, usa esos datos.
12. Da los valores del alimento que pedí, no de otra versión. Pan es pan blanco, no integral, salvo que yo diga integral.
13. Los carbohidratos son los totales, con la fibra incluida.
14. No olvides la fibra. Pon 0 solo si el alimento no tiene, como la carne, el huevo, la leche o el aceite.
15. Escribe solo números, con punto decimal: 5.8. No escribas unidades, rangos ni el signo ~.

VITAMINAS Y MINERALES
16. Usa solo estos nombres, escritos igual, y calcula cada valor en la unidad indicada:
Vitaminas en mg: Vit B1, Vit B2, Vit B3, Vit B5, Vit B6, Vit C, Vit E
Vitaminas en mcg: Vit A, Vit B7, Vit B9, Vit B12, Vit D, Vit K
Minerales en mg: Potasio, Calcio, Magnesio, Hierro, Fósforo, Zinc, Sodio, Cobre, Manganeso
Minerales en mcg: Selenio, Yodo
17. Vitaminas: pon de 2 a 5, las más abundantes en ese alimento. Si no tiene, deja la lista vacía.
18. Minerales: pon siempre Potasio, Calcio, Magnesio y Hierro, y hasta 3 más si son abundantes.
19. No repitas ningún nombre. Niacina es Vit B3, riboflavina es Vit B2, folato es Vit B9 y vitamina D3 es Vit D.

EJEMPLO 1. Si escribo: 2 cucharadas de aceite de oliva
Aceite de oliva
Proteína: 0
Carbohidratos: 0
Grasas: 27
Fibra: 0
Unidades:
g: 27
cucharada: 2
Vitaminas:
Vit E: 3.9
Vit K: 16.3
Minerales:
Potasio: 0.3
Calcio: 0.3
Magnesio: 0
Hierro: 0.2

EJEMPLO 2. Si escribo: arroz
Arroz (crudo)
Proteína: 7.1
Carbohidratos: 80
Grasas: 0.7
Fibra: 1.3
Unidades:
g: 100
Vitaminas:
Vit B3: 1.6
Vit B6: 0.16
Minerales:
Potasio: 115
Calcio: 28
Magnesio: 25
Hierro: 0.8

EJEMPLO 3. Si escribo: un vaso de leche entera
Leche entera
Proteína: 7.9
Carbohidratos: 12
Grasas: 8.1
Fibra: 0
Unidades:
ml: 250
vaso: 1
Vitaminas:
Vit A: 115
Vit B2: 0.42
Vit B12: 1.1
Minerales:
Potasio: 330
Calcio: 283
Magnesio: 25
Hierro: 0.1
Fósforo: 210

Los ejemplos solo muestran el formato: no copies sus números para otros alimentos.`;

export async function handlePasteFood(refreshCallback, refreshLibrary) {
    if (!state.user) return alert("Please login to import foods.");
    const text = dom.pasteArea.value.trim();
    if (!text) return;

    const btn = dom.confirmPasteBtn;
    btn.disabled = true;
    btn.style.opacity = '0.6';

    const parsed = parsePastedFood(text);
    if (parsed && exceedsBaseAmount(parsed)) {
        Utils.showToast("❌ " + t('paste_mismatch_msg'));
        btn.disabled = false;
        btn.style.opacity = '1';
    } else if (parsed) {
        try {
            const { conversions, ...foodData } = parsed;

            // El código escaneado o escrito en el formulario se guarda con el alimento pegado
            const barcodeInput = document.getElementById('db-barcode');
            const barcode = barcodeInput.dataset.own ? barcodeInput.value.replace(/\D/g, '') : '';
            if (isValidBarcode(barcode)) foodData.barcode = barcode;
            
            const existing = state.foodList.find(f => 
                f.name.toLowerCase() === foodData.name.toLowerCase() && 
                (f.brand || '').toLowerCase() === foodData.brand.toLowerCase() &&
                f.ownerId === state.user.uid
            );

            let savedId;
            if (existing) {
                savedId = existing.id;
                const foodDocRef = FB.doc(FB.db, 'users', state.user.uid, 'foods', existing.id);
                await FB.updateDoc(foodDocRef, {
                    ...foodData,
                    ownerName: FB.deleteField(),
                    updated_at: FB.serverTimestamp()
                }).catch(async () => {
                   const legacyRef = FB.doc(FB.db, 'foodList', existing.id);
                   await FB.updateDoc(legacyRef, { ...foodData, updated_at: FB.serverTimestamp() });
                });
            } else {
                const foodCollection = FB.collection(FB.db, 'users', state.user.uid, 'foods');
                const newDoc = await FB.addDoc(foodCollection, { 
                    ...foodData, 
                    ownerId: state.user.uid,
                    created_at: FB.serverTimestamp(), 
                    updated_at: FB.serverTimestamp() 
                });
                savedId = newDoc.id;
            }

            if (conversions && Array.isArray(conversions)) {
                // Al volver a pegar un alimento, no se repiten las unidades que ya tiene
                const known = existing ? (state.foodConversions[savedId] || []).map(c => c.name.toLowerCase()) : [];
                for (const c of conversions.filter(c => !known.includes(c.name.toLowerCase()))) {
                    const convCol = FB.collection(FB.db, 'foodList', savedId, 'conversions');
                    await FB.addDoc(convCol, { 
                        ...c, 
                        ownerId: state.user.uid,
                        createdAt: FB.serverTimestamp()
                    });
                }
                await import('./state.js').then(m => m.fetchFoodConversions(savedId));
            }
            
            Utils.showToast("✅ " + t('paste_success_msg'));
            dom.pasteArea.value = '';
            barcodeInput.value = '';
            delete barcodeInput.dataset.own;
            
            setTimeout(() => {
                if (refreshLibrary) refreshLibrary();
                Nutrients.updateNutrientSuggestions();
                if (refreshCallback) refreshCallback();
            }, 500); 

        } catch (e) {
            console.error("Paste failed", e);
            Utils.showToast("❌ " + t('paste_error_msg'));
        } finally {
            setTimeout(() => {
                btn.disabled = false;
                btn.style.opacity = '1';
            }, 2000);
        }
    } else {
        Utils.showToast("❌ " + t('paste_invalid_msg'));
        btn.disabled = false;
        btn.style.opacity = '1';
    }
}