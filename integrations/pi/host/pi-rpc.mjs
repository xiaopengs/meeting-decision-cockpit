// Pi RPC 客户端（JSONL over stdio）：严格按 LF 分帧（不用 readline），关联 response.id，等待 agent_settled。
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function resolvePiBin() {
  const candidates = [
    process.env.MEETING_PI_BIN,
    path.join(os.homedir(), '.cache/mdc-e2e/pi-1.10.0/node_modules/.bin/pi'),
    '/tmp/mdc-e2e-runtime/node_modules/.bin/pi',
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return null;
}

export function buildPiArgs(opts) {
  return [
    '--mode', 'rpc',
    '--agent-dir', opts.agentDir,
    '--no-extensions', '-e', opts.extensionPath,
    '--no-skills', '--skill', opts.skillPath,
    '--no-builtin-tools', '--tools', 'board_read,board_propose',
    '--no-context-files', '--no-prompt-templates', '--no-themes', '--no-mcp',
    '--model', opts.model,
    '--thinking', opts.thinking || 'medium',
    '--session-id', opts.sessionId,
    '--name', opts.name || '会议决策系统',
  ];
}

export function summarizeEvents(events) {
  const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0 };
  let finalText = '';
  const toolCalls = [];
  const errors = [];
  for (const rec of events || []) {
    if (rec.type === 'message_end') {
      const msg = rec.message;
      if (!msg || msg.role !== 'assistant') continue;
      if (msg.usage) {
        for (const k of Object.keys(usage)) usage[k] += Number(msg.usage[k] || 0);
      }
      if (msg.stopReason === 'error' || msg.errorMessage) errors.push(msg.errorMessage || 'assistant error');
      const texts = [];
      for (const block of msg.content || []) {
        if (block && block.type === 'text' && typeof block.text === 'string') texts.push(block.text);
      }
      if (texts.length) finalText = texts.join('');
    } else if (rec.type === 'tool_execution_end') {
      toolCalls.push({
        name: rec.toolName,
        isError: !!rec.isError,
        durationMs: rec.durationMs ?? null,
        ...(rec.result?.details?.accepted !== undefined ? { accepted: !!rec.result.details.accepted } : {}),
      });
    }
  }
  return { usage, finalText, toolCalls, errors };
}

export class PiRpcClient {
  constructor(opts) {
    this.opts = opts;
    this.bin = opts.bin || resolvePiBin();
    if (!this.bin) throw new Error('找不到 pi 可执行文件：先运行 scripts/setup-agent-e2e.sh 或设置 MEETING_PI_BIN');
    this.proc = null;
    this.pending = new Map();
    this.listeners = new Set();
    this.stderr = '';
    this.events = [];
    this.seq = 0;
    this.exited = false;
    this.exitInfo = null;
    this.active = false;
    this.decoder = null;
    this.raw = '';
  }

  start() {
    const env = { ...process.env };
    for (const k of Object.keys(env)) {
      if (k.startsWith('PI_CODING_AGENT')) delete env[k];
    }
    Object.assign(env, {
      PI_OFFLINE: '1',
      NO_COLOR: '1',
      MEETING_MODEL_KEY: this.opts.apiKey || '',
      MEETING_HOST_URL: this.opts.hostUrl || '',
      MEETING_HOST_TOKEN: this.opts.hostToken || '',
    }, this.opts.env || {});
    this.proc = spawn(this.bin, buildPiArgs(this.opts), {
      cwd: this.opts.cwd,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.decoder = new TextDecoder('utf-8');
    this.proc.stdout.on('data', (chunk) => this.onStdout(chunk));
    this.proc.stderr.on('data', (chunk) => {
      this.stderr += chunk.toString('utf8');
      if (this.stderr.length > 20000) this.stderr = this.stderr.slice(-20000);
    });
    this.proc.on('error', (err) => this.onExit({ code: -1, signal: null, error: err }));
    this.proc.on('exit', (code, signal) => this.onExit({ code, signal }));
    return this;
  }

  onStdout(chunk) {
    this.raw += this.decoder.decode(chunk, { stream: true });
    let idx;
    while ((idx = this.raw.indexOf('\n')) !== -1) {
      let line = this.raw.slice(0, idx);
      this.raw = this.raw.slice(idx + 1);
      if (line.endsWith('\r')) line = line.slice(0, -1);
      if (!line) continue;
      let rec;
      try {
        rec = JSON.parse(line);
      } catch {
        this.stderr += `\n[non-json stdout] ${line.slice(0, 300)}`;
        continue;
      }
      this.onRecord(rec);
    }
  }

  onRecord(rec) {
    if (rec.type === 'response' && rec.id && this.pending.has(rec.id)) {
      const { resolve, timer } = this.pending.get(rec.id);
      clearTimeout(timer);
      this.pending.delete(rec.id);
      resolve(rec);
      return;
    }
    this.events.push(rec);
    if (this.events.length > 4000) this.events.splice(0, 1000);
    for (const l of [...this.listeners]) {
      try {
        l(rec);
      } catch {
        // 监听器异常不影响读流
      }
    }
  }

  onExit(info) {
    if (this.exited) return;
    this.exited = true;
    this.exitInfo = info;
    for (const [, { reject, timer }] of this.pending) {
      clearTimeout(timer);
      reject(new Error(`pi 进程已退出（code=${info.code} signal=${info.signal}）：${this.stderr.slice(-300)}`));
    }
    this.pending.clear();
    for (const l of [...this.listeners]) {
      try {
        l({ type: '__pi_exit', ...info });
      } catch {
        // ignore
      }
    }
  }

  send(command, { timeoutMs = 15000 } = {}) {
    if (this.exited || !this.proc) return Promise.reject(new Error('pi 进程未运行'));
    const id = command.id || `c-${++this.seq}`;
    const payload = JSON.stringify({ ...command, id }) + '\n';
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`RPC 命令超时：${command.type}`));
        }
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.proc.stdin.write(payload);
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  async getCommands() {
    const r = await this.send({ type: 'get_commands' });
    if (!r.success) throw new Error(r.error || 'get_commands 失败');
    return r.data?.commands || [];
  }

  async getState() {
    const r = await this.send({ type: 'get_state' });
    if (!r.success) throw new Error(r.error || 'get_state 失败');
    return r.data;
  }

  async getAvailableModels() {
    const r = await this.send({ type: 'get_available_models' });
    if (!r.success) return [];
    return r.data?.models || r.data || [];
  }

  async newSession() {
    const r = await this.send({ type: 'new_session' });
    if (!r.success) throw new Error(r.error || 'new_session 失败');
    return r.data;
  }

  async abort() {
    const r = await this.send({ type: 'abort' }, { timeoutMs: 10000 });
    return r;
  }

  async compact(customInstructions) {
    const r = await this.send({ type: 'compact', ...(customInstructions ? { customInstructions } : {}) }, { timeoutMs: 30000 });
    return r;
  }

  async setModel(provider, modelId) {
    const r = await this.send({ type: 'set_model', provider, modelId });
    if (!r.success) throw new Error(r.error || 'set_model 失败');
    return r.data;
  }

  /**
   * 发送一个 prompt 并等到 agent_settled（或超时后 abort）。
   * @returns {{timedOut:boolean, aborted:boolean, events:Array, usage:object, finalText:string, toolCalls:Array, disposition:string}}
   */
  async promptAndWait(promptText, { timeoutMs = 2500, abortGraceMs = 5000 } = {}) {
    if (this.exited) throw new Error('pi 进程已退出，无法发送 prompt');
    if (this.active) throw new Error('worker 忙：同一 worker 不能并发 prompt');
    this.active = true;
    const collected = [];
    let settled = false;
    let settledRec = null;
    let settleResolve;
    const settlePromise = new Promise((resolve) => {
      settleResolve = resolve;
    });
    const listener = (rec) => {
      collected.push(rec);
      if (rec.type === 'agent_settled') {
        settled = true;
        settledRec = rec;
        settleResolve(rec);
      } else if (rec.type === '__pi_exit') {
        settleResolve(rec);
      }
    };
    this.listeners.add(listener);
    let timedOut = false;
    let hardTimer = null;
    try {
      const resp = await this.send({ type: 'prompt', message: promptText });
      if (!resp.success) throw new Error(`prompt 被拒绝：${resp.error || 'unknown'}`);
      const disposition = resp.data?.disposition || 'started';
      if (disposition === 'handled') {
        return { timedOut: false, aborted: false, disposition, events: collected, ...summarizeEvents(collected) };
      }
      const timer = setTimeout(() => {
        timedOut = true;
        this.send({ type: 'abort' }, { timeoutMs: 8000 }).catch(() => {});
      }, timeoutMs);
      const hard = new Promise((resolve) => {
        hardTimer = setTimeout(() => resolve({ type: '__hard_timeout' }), timeoutMs + abortGraceMs);
      });
      const rec = await Promise.race([settlePromise, hard]);
      clearTimeout(timer);
      clearTimeout(hardTimer);
      if (rec.type === '__hard_timeout' || rec.type === '__pi_exit') {
        const err = new Error(rec.type === '__pi_exit' ? 'pi 进程在任务中途退出' : 'agent 未在宽限期内 settle（看门狗将重启）');
        err.events = collected;
        err.timedOut = timedOut;
        err.fatal = true;
        throw err;
      }
      const summary = summarizeEvents(collected);
      return { timedOut, aborted: !!settledRec?.aborted || timedOut, disposition, settled: settled || true, ...summary };
    } finally {
      this.listeners.delete(listener);
      this.active = false;
    }
  }

  async shutdown() {
    if (!this.proc || this.exited) return;
    try {
      this.proc.stdin.end();
    } catch {
      // ignore
    }
    await new Promise((resolve) => {
      const t1 = setTimeout(() => {
        try {
          this.proc.kill('SIGTERM');
        } catch {
          // ignore
        }
      }, 1500);
      const t2 = setTimeout(() => {
        try {
          this.proc.kill('SIGKILL');
        } catch {
          // ignore
        }
        resolve();
      }, 3000);
      if (this.exited) {
        clearTimeout(t1);
        clearTimeout(t2);
        resolve();
      } else {
        this.proc.once('exit', () => {
          clearTimeout(t1);
          clearTimeout(t2);
          resolve();
        });
      }
    });
  }
}
