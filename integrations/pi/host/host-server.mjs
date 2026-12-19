// 宿主本地 HTTP 端点：/tools/board_read、/tools/board_propose（127.0.0.1 随机端口 + 一次性令牌）
import http from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';

const MAX_BODY = 256 * 1024;

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body) });
  res.end(body);
}

function tokenOk(expected, got) {
  if (typeof got !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(got);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function startHostServer({ runtime, token = randomBytes(24).toString('hex') }) {
  const server = http.createServer((req, res) => {
    const chunks = [];
    let size = 0;
    let aborted = false;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        aborted = true;
        sendJson(res, 413, { accepted: false, code: 'PAYLOAD_TOO_LARGE', message: '请求体超过 256KB' });
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (aborted) return;
      if (req.method !== 'POST') {
        sendJson(res, 405, { accepted: false, code: 'METHOD_NOT_ALLOWED', message: '仅支持 POST' });
        return;
      }
      if (!tokenOk(token, req.headers['x-meeting-token'])) {
        sendJson(res, 401, { accepted: false, code: 'UNAUTHORIZED', message: '令牌无效' });
        return;
      }
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      } catch {
        sendJson(res, 400, { accepted: false, code: 'BAD_JSON', message: '请求体不是合法 JSON' });
        return;
      }
      try {
        if (req.url === '/tools/board_read') {
          sendJson(res, 200, runtime.read(body || {}));
          return;
        }
        if (req.url === '/tools/board_propose') {
          const { taskId, patches } = body || {};
          const input = { taskId, patches };
          sendJson(res, 200, runtime.propose(taskId, input));
          return;
        }
        if (req.url === '/health') {
          sendJson(res, 200, { ok: true });
          return;
        }
        sendJson(res, 404, { accepted: false, code: 'NOT_FOUND', message: '未知端点' });
      } catch (err) {
        sendJson(res, 500, { accepted: false, code: 'HOST_ERROR', message: String(err?.message || err) });
      }
    });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  return {
    port,
    url: `http://127.0.0.1:${port}`,
    token,
    server,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      }),
  };
}
