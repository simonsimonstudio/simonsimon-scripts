// Concatène chaque dossier de src/ (ordre alphabétique = ordre d'exécution)
// puis minifie avec esbuild. Usage : npm run build
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { transformSync } from 'esbuild';

for (const bundle of ['global', 'home', 'projet']) {
  const dir = `src/${bundle}`;
  const files = readdirSync(dir).filter(f => f.endsWith('.js')).sort();
  const source = files
    .map(f => `/* ${f} */\n${readFileSync(`${dir}/${f}`, 'utf8')};\n`)
    .join('\n');
  writeFileSync(`dist/${bundle}.js`, source);
  const { code } = transformSync(source, {
    minify: true, target: 'es2020', legalComments: 'none', charset: 'utf8',
  });
  writeFileSync(`dist/${bundle}.min.js`, code);
  console.log(`${bundle}: ${files.length} fichiers, ${(source.length / 1024).toFixed(1)} Ko → ${(code.length / 1024).toFixed(1)} Ko minifié`);
}
