/* печатает все фразы тренера из trainer.js, чтобы записать их голосом. Запуск: node android/phrases.mjs */
import { readFileSync } from 'node:fs';
globalThis.window = globalThis;
globalThis.document = { currentScript: { src: 'https://example.test/trainer.js' } };
(0, eval)(readFileSync(new URL('../trainer.js', import.meta.url), 'utf8'));
if (!(Trainer.PHRASES.length > 20)) throw new Error('Фразы не найдены');
console.log(JSON.stringify(Trainer.PHRASES));
