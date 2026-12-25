import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const distApk = path.join(root, 'dist/solar-expert-system-v1.0.0.apk');
const outDir = path.join(root, 'dist/verify');
fs.mkdirSync(outDir, { recursive: true });

// استخراج assets/index.html من ملف الـ APK الفعلي للتحقق مما سيُشغّله تطبيق أندرويد بالضبط
const apkHtmlPath = path.join(outDir, 'apk_extracted_index.html');
const htmlBuf = execFileSync('unzip', ['-p', distApk, 'assets/index.html']);
fs.writeFileSync(apkHtmlPath, htmlBuf);

// استيراد playwright إن وجد، وإلا سنبحث عن الحزمة المثبتة عالميًا أو عبر مسار chrome
let chromiumPath = '/opt/ms-playwright/chromium-1255/chrome-linux64/chrome';
if (!fs.existsSync(chromiumPath)) {
  chromiumPath = '/opt/ms-playwright/chromium-1255/chrome-linux/chrome';
}

console.log('Extracted APK assets/index.html bytes:', htmlBuf.length);
console.log('Chromium binary exists:', fs.existsSync(chromiumPath), chromiumPath);
