// Bundles the exec area's page, and turns ../.pages.yml (the list of editable fields) into src/schema.json.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { parse } from 'yaml';

const at = (p) => new URL(p, import.meta.url).pathname;
const { content } = parse(readFileSync(at('../.pages.yml'), 'utf8'));
writeFileSync(at('src/schema.json'), JSON.stringify(content));
copyFileSync(at('client/app.css'), at('public/app.css'));
copyFileSync(at('../public/images/site/dubc-logo.png'), at('public/logo.png'));
await build({ entryPoints: [at('client/app.js')], outfile: at('public/app.js'), bundle: true, minify: true, format: 'esm', target: 'es2022', logLevel: 'warning' });
