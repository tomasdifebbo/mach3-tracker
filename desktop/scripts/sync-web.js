const fs = require('fs');
const path = require('path');

const srcDir = path.resolve(__dirname, '..', '..', 'server', 'public');
const destDir = path.resolve(__dirname, '..', 'web');
const iconSrc = path.resolve(__dirname, '..', '..', 'assistente_pastas', 'data', 'oficina_icon.ico');
const iconDest = path.resolve(__dirname, '..', 'assets', 'icon.ico');

if (!fs.existsSync(srcDir)) {
  console.error('[sync-web] Diretório de build não encontrado:', srcDir);
  console.error('[sync-web] Execute primeiro: npm --prefix ../dashboard-v2 run build');
  process.exit(1);
}

fs.rmSync(destDir, { recursive: true, force: true });
fs.cpSync(srcDir, destDir, { recursive: true });
console.log('[sync-web] Frontend sincronizado para:', destDir);

fs.mkdirSync(path.dirname(iconDest), { recursive: true });
if (fs.existsSync(iconSrc) && !fs.existsSync(iconDest)) {
  fs.copyFileSync(iconSrc, iconDest);
  console.log('[sync-web] Ícone copiado para:', iconDest);
}
