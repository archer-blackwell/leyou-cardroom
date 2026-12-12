import {copyFile, mkdir, readdir} from 'node:fs/promises';

const source = new URL('../server/', import.meta.url);
const output = new URL('../dist/server/', import.meta.url);
await mkdir(output, {recursive: true});
const assets = (await readdir(source)).filter(name =>
  /^admin(?:[.-].*)?\.(?:css|js|webp|html)$/.test(name)
);
for (const name of assets) {
  await copyFile(new URL(name, source), new URL(name, output));
}
console.log(`运营后台已构建到 dist/server/（${assets.length} 个静态文件）`);
