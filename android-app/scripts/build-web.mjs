// Copia la web a www/ para que vaya dentro del APK (la app no necesita internet para abrir).
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = join(root, 'android-app', 'www');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// sw.js es solo para el navegador
const files = readdirSync(root).filter(f => /\.(js|css)$/.test(f) && f !== 'sw.js');
for (const f of [...files, 'icon_logo.png', 'vendor']) cpSync(join(root, f), join(out, f), { recursive: true });

// data-bundled: la página sabe que va dentro del APK
const html = readFileSync(join(root, 'index.html'), 'utf8');
if (!html.includes('<html lang="es">')) throw new Error('index.html: no se encontró <html lang="es">');
writeFileSync(join(out, 'index.html'), html.replace('<html lang="es">', '<html lang="es" data-bundled>'));

// Un archivo cargado desde internet rompería el modo sin conexión
const remote = /(?:from\s*|import\s*\(?\s*|src=|"[\w.]+":\s*|url\(\s*)["']?https?:\/\//;
const bad = ['index.html', ...files].filter(f => remote.test(readFileSync(join(out, f), 'utf8')));
if (bad.length) throw new Error('Cargan archivos de internet: ' + bad.join(', '));

console.log(`www/ listo: ${files.length + 2} archivos y vendor/`);
