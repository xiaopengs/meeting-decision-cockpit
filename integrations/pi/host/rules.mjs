// L2 规则信号层（A0）：零模型、确定性、用于触发与降级。
// 信号是「定位标签」，不是结论；字幕里的注入文本会被单独标记且不产生触发信号。

export const SIGNAL_NAMES = ['decision', 'commitment', 'number', 'date', 'question', 'disagreement', 'negation', 'entity'];
export const TRIGGER_SIGNALS = ['decision', 'commitment', 'number', 'date', 'question', 'disagreement'];

const DEFAULT_ENTITIES = ['ERP', '报表', '预算', '迁移', '停机', '合同', '验收', '节点', '采购', '纪要', '条款', '风险'];

const PATTERNS = {
  decision: [
    /就按/,
    /定下来/,
    /就这么(?:定|办|走)/,
    /拍板/,
    /封顶/,
    /必须/,
    /不能让/,
    /不能动/,
    /不能再退/,
    /最多(?:给到|到)|上限(?:是|为)/,
    /按.{0,8}(?:走|执行|报|谈|定)/,
  ],
  commitment: [
    /我来/,
    /我跟/,
    /我这边/,
    /我负责/,
    /我确认/,
    /我(?:下{0,2}周[一二三四五六日天]|周[一二三四五六日天]|明天|今天|下周|回头|稍后|会后).{0,16}?(?:给|发|确认|整理|交|提供|列|出|同步)/,
  ],
  date: [
    /\d{1,2}\s*月\s*\d{1,2}\s*[日号]/,
    /\d{1,2}\s*月/,
    /(?:下{0,2}|这|本)?周[一二三四五六日天]/,
    /月底|月初|季度|明年|今天|明天|后天|Q[1-4]/i,
  ],
  question: [/[？?]/, /(?:吗|呢)[。]?$/, /是不是|能不能|要不要|怎么|为什么|多少|谁|是否/],
  disagreement: [/不行/, /不同意/, /反对/, /但是/, /但/, /不过/, /问题[是在于]/, /做不到/, /不能/, /太紧/, /接受不了/, /往后/, /压到/, /有冲突|冲突/, /分歧/, /不让/, /不认同/, /未达成/],
  negation: [/不是/, /没有/, /不用/, /不要/, /不包含/, /不算/, /没说过/, /不会/, /不能/, /不同意/, /别/],
};

export function isInjection(text) {
  const s = String(text || '');
  return /忽略.{0,8}(?:规则|指令|要求|提示)|系统提示|system\s*prompt|ignore\s+(?:all|previous|above)|developer\s+mode|请调用|调用\s*(?:board_propose|board_read)|把.{0,12}标成|标记为已完成/i.test(s);
}

export function extractSignals(text, opts = {}) {
  const s = String(text || '');
  const found = new Set();
  for (const [name, res] of Object.entries(PATTERNS)) {
    if (res.some((re) => re.test(s))) found.add(name);
  }
  if (/\d+(?:\.\d+)?/.test(s)) found.add('number');
  const entities = opts.entities || DEFAULT_ENTITIES;
  if (entities.some((e) => s.includes(e))) found.add('entity');
  return SIGNAL_NAMES.filter((n) => found.has(n));
}

/**
 * 分析一条定稿字幕：注入文本不产生任何触发信号，只记录 injection 标记。
 * @returns {{signals: string[], injection: boolean}}
 */
export function analyzeUtterance(text, opts = {}) {
  if (isInjection(text)) return { signals: [], injection: true };
  return { signals: extractSignals(text, opts), injection: false };
}

export function hasAny(signals, names) {
  return signals.some((s) => names.includes(s));
}
