// Builds the Firefox flavour of the extension into artifacts/starbook-firefox (gitignored).
// Same pages and scripts as the Chrome one; only the manifest differs, because Firefox needs an
// extension ID and Chrome warns about keys it does not know.
import { cpSync, mkdirSync, rmSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const src = dirname(fileURLToPath(import.meta.url));
const out = join(src, '..', 'artifacts', 'starbook-firefox');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of ['newtab.html', 'newtab.js', 'options.html', 'options.js']) copyFileSync(join(src, f), join(out, f));
copyFileSync(join(src, 'manifest.firefox.json'), join(out, 'manifest.json'));
console.log(`Firefox extension written to ${out}`);
