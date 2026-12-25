import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function stripEsModuleSyntax(code) {
  return code
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    .replace(/^\s*export\s+(?=(const|let|var|function|class)\b)/gm, '');
}

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const solarData = stripEsModuleSyntax(fs.readFileSync(path.join(root, 'src/solarData.js'), 'utf8'));
const knowledgeBase = stripEsModuleSyntax(fs.readFileSync(path.join(root, 'src/knowledgeBase.js'), 'utf8'));
const inferenceEngine = stripEsModuleSyntax(fs.readFileSync(path.join(root, 'src/inferenceEngine.js'), 'utf8'));
const qaKnowledgeBase = stripEsModuleSyntax(fs.readFileSync(path.join(root, 'src/qaKnowledgeBase.js'), 'utf8'));
const appJs = stripEsModuleSyntax(fs.readFileSync(path.join(root, 'src/app.js'), 'utf8'));

const combinedJs = [
  '/* === Bundled Solar Expert System (Zero External Dependencies) === */',
  '(function () {',
  '"use strict";',
  solarData,
  knowledgeBase,
  inferenceEngine,
  qaKnowledgeBase,
  appJs,
  '})();'
].join('\n\n');

const standaloneHtml = html
  .replace('<link rel="stylesheet" href="styles.css" />', () => `<style>\n${css}\n</style>`)
  .replace('<script type="module" src="src/app.js"></script>', () => `<script>\n${combinedJs}\n</script>`);

const distDir = path.join(root, 'dist');
fs.mkdirSync(distDir, { recursive: true });
const outFile = path.join(distDir, 'solar-expert-system.html');
fs.writeFileSync(outFile, standaloneHtml, 'utf8');

console.log(`Built standalone HTML: ${outFile} (${Buffer.byteLength(standaloneHtml, 'utf8')} bytes)`);
