// 零依赖开发服务：静态文件 + TypeScript 类型剥离，浏览器直接加载引擎源码（无构建链）
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const PORT = Number(process.env.PORT ?? 5173);

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ts': 'text/javascript; charset=utf-8',
};

const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    const file = resolve(join(ROOT, normalize(path === '/' ? '/src/ui/index.html' : path)));
    if (!file.startsWith(ROOT + sep)) {
      res.writeHead(403).end('forbidden');
      return;
    }
    const mime = MIME[extname(file)];
    if (!mime) {
      res.writeHead(404).end('not found');
      return;
    }
    let body = await readFile(file, 'utf8');
    if (extname(file) === '.ts') body = stripTypeScriptTypes(body, { mode: 'strip' });
    res.writeHead(200, { 'content-type': mime, 'cache-control': 'no-store' }).end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});

server.listen(PORT, () => console.log(`战斗 UI：http://localhost:${PORT}/`));
