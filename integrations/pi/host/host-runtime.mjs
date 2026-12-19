// 宿主运行时：任务注册表（STALE_TASK）、整批原子 propose、重试上限、预算熔断、黑板工具读取。
import { validatePatches } from '../../../skills/meeting-decision/scripts/lib/validate.mjs';

export const RETRY_LIMIT_DEFAULT = 3; // 首次 + 2 次重试

export class HostRuntime {
  constructor({ board, meeting, budgetTokens = 300000, maxRejects = RETRY_LIMIT_DEFAULT, onPatch = null }) {
    this.board = board;
    this.meeting = meeting;
    this.budgetTokens = budgetTokens;
    this.tokensUsed = 0;
    this.maxRejects = maxRejects;
    this.onPatch = onPatch;
    this.tasks = new Map();
    this.acceptedTotal = 0;
    this.rejectedTotal = 0;
    this.proposals = 0;
  }

  registerTask(envelope) {
    const id = envelope.task.id;
    const task = {
      id,
      envelope,
      sources: this.board.sourcesSnapshot(),
      attempts: 0,
      rejections: 0,
      rejectCodes: [],
      status: 'active',
      acceptedCount: 0,
      createdAt: Date.now(),
    };
    this.tasks.set(id, task);
    return task;
  }

  task(id) {
    return this.tasks.get(id);
  }

  read(params = {}) {
    return this.board.read(params);
  }

  stale(taskId, message) {
    return {
      accepted: false,
      acceptedCount: 0,
      results: [{ index: -1, ok: false, code: 'STALE_TASK', message }],
      stateVersion: this.board.version,
    };
  }

  propose(taskId, input) {
    const task = this.tasks.get(taskId);
    if (!task || task.status === 'stale' || task.status === 'expired') {
      return this.stale(taskId, `任务 ${taskId} 不存在或已失效`);
    }
    if (input && typeof input.taskId === 'string' && input.taskId !== taskId) {
      return this.stale(taskId, `taskId ${input.taskId} 与登记任务 ${taskId} 不一致`);
    }
    if (!input || typeof input.taskId !== 'string') {
      const err = [{ index: -1, ok: false, code: 'STALE_TASK', message: 'board_propose 缺少 taskId' }];
      return { accepted: false, acceptedCount: 0, results: err, stateVersion: this.board.version };
    }
    if (task.status === 'failed') {
      return {
        accepted: false,
        acceptedCount: 0,
        results: [{ index: -1, ok: false, code: 'RETRY_EXCEEDED', message: `任务 ${taskId} 已达重试上限，不再受理` }],
        stateVersion: this.board.version,
        code: 'RETRY_EXCEEDED',
      };
    }
    if (task.status === 'accepted') {
      // 幂等：同一任务重复提交已接受批次时不再重复写库
      return {
        accepted: false,
        acceptedCount: 0,
        results: [{ index: -1, ok: false, code: 'STALE_TASK', message: `任务 ${taskId} 已提交完成` }],
        stateVersion: this.board.version,
      };
    }

    task.attempts += 1;
    this.proposals += 1;
    // 校验始终以黑板当前状态为准：人工锁、议题与 id 池可能在任务登记后变化
    const validationTask = { ...task.envelope, digest: { ...(task.envelope?.digest || {}), ...this.board.digest() }, sources: task.sources };
    const report = validatePatches(validationTask, input);

    if (!report.ok) {
      task.rejections += 1;
      this.rejectedTotal += 1;
      for (const e of report.errors) {
        if (!task.rejectCodes.includes(e.code)) task.rejectCodes.push(e.code);
      }
      const results = report.errors.map((e) => ({ index: e.index, ok: false, code: e.code, message: e.message }));
      const exhausted = task.rejections >= this.maxRejects;
      if (exhausted) task.status = 'failed';
      return {
        accepted: false,
        acceptedCount: 0,
        results: exhausted
          ? [...results, { index: -1, ok: false, code: 'RETRY_EXCEEDED', message: `已达最大重试次数（${this.maxRejects}），放弃本任务` }]
          : results,
        stateVersion: this.board.version,
        warnings: report.warnings,
        ...(exhausted ? { code: 'RETRY_EXCEEDED', retriesExhausted: true } : {}),
      };
    }

    const patches = Array.isArray(input.patches) ? input.patches : [];
    const stateVersion = this.board.applyValidated(patches);
    task.status = 'accepted';
    task.acceptedCount = patches.length;
    task.acceptedVersion = stateVersion;
    this.acceptedTotal += patches.length;
    if (this.onPatch) {
      try {
        this.onPatch({ taskId, stateVersion, patches });
      } catch {
        // 观察者异常不影响落库
      }
    }
    return {
      accepted: true,
      acceptedCount: patches.length,
      results: patches.map((_, index) => ({ index, ok: true })),
      stateVersion,
      warnings: report.warnings || [],
    };
  }

  expireTask(taskId) {
    const task = this.tasks.get(taskId);
    if (task && task.status === 'active') task.status = 'expired';
  }

  addUsage(tokens) {
    this.tokensUsed += Math.max(0, tokens || 0);
    return this.tokensUsed;
  }

  remainingBudget() {
    return Math.max(0, this.budgetTokens - this.tokensUsed);
  }

  budgetExhausted() {
    return this.tokensUsed >= this.budgetTokens;
  }
}
