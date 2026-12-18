export type WhoId = 'us' | 'zhang' | 'li' | 'b';

export interface ChartCol {
  t: string;
  w: string;
  segs: [WhoId, number][];
  q: string;
}

export interface InsightItem {
  id: string;
  dot: 'black' | 'mint' | 'lilac' | 'pink' | 'gray';
  title: string;
  meta: string;
  detail: string;
}

export interface TodoItem {
  id: string;
  text: string;
  owner: string;
  av: WhoId;
  avText: string;
  done: boolean;
}

export interface StratCardItem {
  id: string;
  tag: string;
  tagClass: string;
  who?: string;
  main: string;
  sub: string;
  quote?: string;
  copy: string;
  done?: boolean;
}

export interface MapLeaf {
  id: string;
  title: string;
  text: string;
  time: string;
  parent: 'b1' | 'b2' | 'b3';
  lockable: boolean;
  locked: boolean;
}

export interface MapBranch {
  id: 'b1' | 'b2' | 'b3';
  tone: 'mint' | 'lilac' | 'pink';
  title: string;
  text: string;
  meta: string;
}

export const SPEAKER_NAMES: Record<WhoId, string> = {
  us: '我方',
  zhang: '张明远',
  li: '李敏',
  b: '发言人B',
};

export const MAX_COLS = 21;

export const INITIAL_COLS: ChartCol[] = [
  { t: '14:00', w: '张明远', segs: [['zhang', 2], ['us', 1]], q: '先过一遍议程，价格和工期今天必须落定。' },
  { t: '14:02', w: '我方', segs: [['us', 2]], q: '可以，先对范围，再谈商务条款。' },
  { t: '14:04', w: '张明远', segs: [['zhang', 3], ['li', 1]], q: '9 月底核心报表必须上线，时间不能再让。' },
  { t: '14:06', w: '我方', segs: [['us', 3], ['zhang', 1]], q: '首年预算不低于 180 万，这是我们的底线。' },
  { t: '14:08', w: '李敏', segs: [['li', 2], ['us', 1]], q: '分阶段灰度更稳妥，第一期先上核心报表。' },
  { t: '14:10', w: '张明远', segs: [['zhang', 2], ['b', 1]], q: '竞品 140 万全包，你们是不是可以再让一点？' },
  { t: '14:12', w: '发言人B', segs: [['b', 2]], q: '140 万包含三期迁移，签约两周就能启动。' },
  { t: '14:14', w: '我方', segs: [['us', 4]], q: '请把交付清单和实施人天拆开看，再对比总价。' },
  { t: '14:16', w: '张明远', segs: [['zhang', 1], ['us', 1]], q: '时间只有四周，我这里经不起折腾。' },
  { t: '14:18', w: '我方', segs: [['us', 3], ['li', 1]], q: '加人可以，但范围要重新切分，三期不进首期。' },
  { t: '14:20', w: '李敏', segs: [['li', 2]], q: '老 ERP 脏数据量级还没评估，需要一天时间。' },
  { t: '14:22', w: '张明远', segs: [['zhang', 3]], q: '9 月 30 日上线节点不能动，一天都不能。' },
  { t: '14:24', w: '我方', segs: [['us', 2], ['b', 1]], q: '那请在“缩范围”和“加预算”之间做个选择。' },
  { t: '14:26', w: '发言人B', segs: [['b', 1]], q: '我们这边可以免费送两周驻场支持。' },
  { t: '14:28', w: '我方', segs: [['us', 3], ['zhang', 1]], q: '驻场解决不了停机风险，SLA 条款才是关键。' },
  { t: '14:30', w: '李敏', segs: [['li', 1], ['zhang', 1]], q: '技术上需要 48 小时回滚窗口，否则风险太大。' },
  { t: '14:32', w: '张明远', segs: [['zhang', 2], ['li', 1]], q: '回头看看能不能把回滚放到周末做。' },
  { t: '14:34', w: '我方', segs: [['us', 2]], q: '周末窗口可以谈，但需按人天单独计价。' },
  { t: '14:36', w: '发言人B', segs: [['b', 2]], q: '竞品那边是含在总价里的，不用另算。' },
  { t: '14:38', w: '我方', segs: [['us', 3], ['zhang', 1]], q: '含在总价里的是没有 SLA 的版本，风险请自担。' },
  { t: '14:40', w: '张明远', segs: [['zhang', 2]], q: '这样吧，今天先定范围，价格下周再谈一轮。' },
];

export const MORE_COLS: Omit<ChartCol, 't'>[] = [
  { w: '我方', segs: [['us', 2], ['li', 1]], q: '可以，那我们先把首期范围清单发出来。' },
  { w: '李敏', segs: [['li', 2]], q: '清单里我会标注数据迁移的风险等级。' },
  { w: '张明远', segs: [['zhang', 2], ['us', 1]], q: '价格窗口最晚下周一，别拖。' },
  { w: '我方', segs: [['us', 3]], q: '下周一会把对标表发您，逐项对功能和人天。' },
  { w: '发言人B', segs: [['b', 1], ['zhang', 1]], q: '我们可以同步准备演示环境。' },
  { w: '我方', segs: [['us', 2]], q: '演示可以，但以功能清单为唯一口径。' },
  { w: '李敏', segs: [['li', 1], ['us', 1]], q: '环境搭建需要客户方开放测试账号。' },
  { w: '张明远', segs: [['zhang', 2]], q: '账号没问题，今天下班前给到。' },
];

export const US_STRATEGIES: StratCardItem[] = [
  {
    id: 's1',
    tag: '优制切入',
    tagClass: 'tag-mint',
    main: '借力架构师李敏，拆解“加人硬塞范围”诉求',
    sub: '先让对方承认三期迁移的脏数据量级未知，再抛出分阶段灰度方案，把“加人”转化为“分期”。',
    copy: '借力架构师李敏，拆解“加人硬塞范围”诉求。先让对方承认三期迁移的脏数据量级未知，再抛出分阶段灰度方案，把“加人”转化为“分期”。',
  },
  {
    id: 's2',
    tag: '商务反制',
    tagClass: 'tag-lilac',
    main: '反问竞品 140 万报价的交付清单与停机赔偿条款',
    sub: '没有 SLA 的全包价，省下的是预算，赔进去的是上线窗口。',
    copy: '商务反制：反问竞品 140 万报价的交付清单与停机赔偿条款——没有 SLA 的全包价，省下的是预算，赔进去的是上线窗口。',
    done: true,
  },
  {
    id: 's3',
    tag: '价值锚定',
    tagClass: 'tag-gray',
    main: '把 180 万锚定到“零事故上线 + 48 小时回滚”',
    sub: '同口径拆人天：我方单价比竞品更低，贵的是风险兜底，不是报价。',
    copy: '价值锚定：首年 180 万对应核心报表 9 月底零事故上线 + 48 小时回滚窗口 + 分阶段灰度，单看人天已经低于竞品同口径报价。',
  },
];

export const THEM_STRATEGIES: StratCardItem[] = [
  {
    id: 't1',
    tag: '逻辑漏洞',
    tagClass: 'tag-pink',
    who: '张明远',
    main: '工期约束与范围扩张冲突',
    sub: '既要求 9 月底零事故上线，又要求免费并入高风控的三期数据迁移。',
    quote: '“如果迁移导致老系统停机超 48 小时，是否接受 Q3 上线节点延后至 Q4？”',
    copy: '追问张明远：既要求 9 月底零事故上线，又要求免费并入高风控的三期数据迁移——如果迁移导致老系统停机超 48 小时，是否接受 Q3 上线节点延后至 Q4？',
  },
  {
    id: 't2',
    tag: '发言缺口',
    tagClass: 'tag-pink',
    who: '发言人B',
    main: '空口竞品压价，无明细支撑',
    sub: '声称竞品 140 万全包，但未提供模块明细、实施人天及 SLA 违约赔付。',
    quote: '“请把 140 万拆成模块清单和人天；没有停机赔付条款的报价，我们不进比价表。”',
    copy: '追问发言人B：140 万全包的交付边界在哪里？请提供模块明细、实施人天与 SLA 违约赔付比例；空口压价不进入比价表。',
  },
  {
    id: 't3',
    tag: '节奏预警',
    tagClass: 'tag-pink',
    who: '张明远',
    main: '用上线节点挤压评估窗口',
    sub: '对方 7 次提及 9 月 30 日，意图让我方在信息不全时先承诺范围。',
    copy: '时间挤压预警：对方反复用 9 月 30 日节点压缩我方评估时间，建议把“数据量级评估”设为下次会谈前置条件。',
  },
];

export const MAP_ROOT = {
  title: 'Q3 ERP 重构 · 总共识',
  text: '终审议题：在 9 月底上线、首年预算与三期迁移范围之间达成可执行的一致。当前已锁定 3 项、待办 2 项。',
  meta: '3 项已锁 · 2 项待办',
};

export const MAP_BRANCHES: MapBranch[] = [
  {
    id: 'b1',
    tone: 'mint',
    title: '讨论主题与共识',
    text: '双方已就 9 月底核心报表上线时间点达成一致，具体范围与切换方式仍待细化。',
    meta: '2 项 · 已锁 1',
  },
  {
    id: 'b2',
    tone: 'lilac',
    title: '主要变量与分歧',
    text: '价格、工期、数据风险三条线索尚未收敛，是下一轮追问的主战场。',
    meta: '2 项 · 未锁',
  },
  {
    id: 'b3',
    tone: 'pink',
    title: '待办与责任人',
    text: '两项待办均有明确责任人与时间点，明早 10:00 前收口。',
    meta: '2 项在途',
  },
];

export const MAP_LEAVES: MapLeaf[] = [
  {
    id: 'l1',
    parent: 'b1',
    title: '9 月底核心报表上线',
    text: '双方确认的时间硬约束：首期只上核心报表，可作为范围切割的支点。出处：14:04 张明远。',
    time: '14:04',
    lockable: true,
    locked: true,
  },
  {
    id: 'l2',
    parent: 'b1',
    title: '首期分阶段灰度切换',
    text: '架构师李敏提出的稳健路径：核心报表先灰度，其余模块二期切换。出处：14:08 李敏。',
    time: '14:08',
    lockable: true,
    locked: false,
  },
  {
    id: 'l3',
    parent: 'b2',
    title: '价格：180 万 vs 140 万',
    text: '我方首年底线 180 万；对方引用竞品 140 万全包报价施压，但未给明细与 SLA。出处：14:10 张明远。',
    time: '14:10',
    lockable: true,
    locked: false,
  },
  {
    id: 'l4',
    parent: 'b2',
    title: '工期：9 月 30 日硬约束',
    text: '张明远反复强调 9 月 30 日上线不动，与三期迁移范围扩张形成直接冲突。出处：14:22 张明远。',
    time: '14:22',
    lockable: true,
    locked: false,
  },
  {
    id: 'l5',
    parent: 'b3',
    title: '功能矩阵对标表',
    text: '我方（林知远）今晚 22:00 前输出：首期功能 vs 竞品逐项对标。',
    time: '今晚',
    lockable: false,
    locked: false,
  },
  {
    id: 'l6',
    parent: 'b3',
    title: 'ERP 脏数据量级评估',
    text: '李敏明早 10:00 前提供：老 ERP 脏数据量级与迁移风险等级。',
    time: '明早',
    lockable: false,
    locked: false,
  },
];

export interface StanceItem {
  who: WhoId;
  name: string;
  role: string;
  av: string;
  avClass: string;
  /** 立场标签：支持 / 偏支持 / 偏反对 / 反对 */
  stanceLabel: string;
  /** 立场得分 -1（强烈反对）~ +1（强烈支持） */
  stanceScore: number;
  coreView: string;
  coreViewSub: string;
  demand: string;
  demandSub: string;
  /** 决策权重 0~1 */
  weight: number;
  /** 推进紧迫度 0~1 */
  urgency: number;
  meta: string;
  advice: string;
}

export const STANCE_ROWS: StanceItem[] = [
  {
    who: 'us',
    name: '我方 · 林知远',
    role: '我方主讲 · 表态 6 次',
    av: '林',
    avClass: 'av-us',
    stanceLabel: '支持',
    stanceScore: 0.8,
    coreView: '首年 180 万，不降价换范围',
    coreViewSub: '分期交付保 9 月底上线；贵的是风险兜底，不是报价',
    demand: '主打：分阶段灰度 + 48h 回滚',
    demandSub: '筹码：驻场支持、周末回滚窗口单独计价',
    weight: 0.9,
    urgency: 0.7,
    meta: '我方 · 林知远 · 支持 +0.8 · 权重 0.9',
    advice: '守住 180 万锚点，把“加人”转化为“分期”，所有让步都要换回范围或付款节点。',
  },
  {
    who: 'zhang',
    name: '张明远',
    role: '客户方 · 决策拍板人',
    av: '张',
    avClass: 'av-zhang',
    stanceLabel: '偏反对',
    stanceScore: -0.2,
    coreView: '9 月 30 日上线节点一天不让',
    coreViewSub: '把三期迁移打包进范围，价格往 140 万压',
    demand: '诉求：保节点、缩范围，三期想免费打包',
    demandSub: '筹码：预算审批权、竞品 140 万比价口径',
    weight: 0.8,
    urgency: 0.9,
    meta: '张明远 · 客户方决策人 · 偏反对 -0.2 · 权重 0.8',
    advice: '不接 140 万口价：先让三期脏数据量级上桌，用“保 9 月底节点”换“分期范围”。',
  },
  {
    who: 'li',
    name: '李敏',
    role: '客户方 · 架构师',
    av: '李',
    avClass: 'av-li',
    stanceLabel: '偏支持',
    stanceScore: 0.4,
    coreView: '分阶段灰度更稳妥',
    coreViewSub: '首期只上核心报表，其余模块二期再切',
    demand: '诉求：先评估脏数据量级与风险等级',
    demandSub: '筹码：技术方案话语权，明确要 48h 回滚窗口',
    weight: 0.5,
    urgency: 0.6,
    meta: '李敏 · 客户方架构师 · 偏支持 +0.4 · 权重 0.5',
    advice: '借力技术支点：让李敏先把“脏数据量级未知”说出口，再顺势抛出分期灰度方案。',
  },
  {
    who: 'b',
    name: '发言人B',
    role: '竞品关联 · 待绑定声纹',
    av: 'B',
    avClass: 'av-b',
    stanceLabel: '反对',
    stanceScore: -0.7,
    coreView: '140 万全包，签约两周即可启动',
    coreViewSub: '用免费驻场与演示替代 SLA 与停机赔付',
    demand: '意图：阻止我方拆开人天逐项对标',
    demandSub: '筹码：低价口径、两周免费驻场',
    weight: 0.3,
    urgency: 0.4,
    meta: '发言人B · 竞品关联 · 反对 -0.7 · 权重 0.3',
    advice: '不进比价表：要求 140 万拆成模块清单、实施人天与停机赔付，否则只当参考口径。',
  },
];

export interface SpeakerProfile {
  who: WhoId;
  av: string;
  avClass: string;
  conf: string;
}

/** 实时字幕流中每位发言人的头像、声纹置信度与样式 */
export const SPEAKER_PROFILES: Record<WhoId, SpeakerProfile> = {
  us: { who: 'us', av: '林', avClass: 'av-us', conf: '99%' },
  zhang: { who: 'zhang', av: '张', avClass: 'av-zhang', conf: '94%' },
  li: { who: 'li', av: '李', avClass: 'av-li', conf: '97%' },
  b: { who: 'b', av: 'B', avClass: 'av-b', conf: '97%' },
};

export const INITIAL_TODOS: TodoItem[] = [
  { id: 'd1', text: '提供老 ERP 脏数据量级评估', owner: '李敏 · 明早 10:00 前', av: 'li', avText: '李', done: false },
  { id: 'd2', text: '输出首期 vs 竞品功能矩阵对标表', owner: '我方（林知远）· 今晚 22:00 前', av: 'us', avText: '林', done: true },
  { id: 'd3', text: '确认 9 月底上线的首期范围清单', owner: '张明远 · 下次会谈前', av: 'zhang', avText: '张', done: false },
  { id: 'd4', text: '准备停机赔偿条款的反提案', owner: '我方 · 周一会谈前', av: 'us', avText: '林', done: false },
];

export const INSIGHTS: InsightItem[] = [
  { id: 'i1', dot: 'black', title: '首年预算底线 180 万', meta: '我方立场 · 14:06', detail: '不降价换范围。若对方继续压价，用分期交付清单与风险拆解对冲，守住首年 180 万。' },
  { id: 'i2', dot: 'mint', title: '9 月底核心报表上线', meta: '双方共识 · 14:04', detail: '双方确认的时间硬约束，可作为“缩范围”谈判的支点：保节点，就要砍范围。' },
  { id: 'i3', dot: 'lilac', title: '三期迁移脏数据量级未知', meta: '核心分歧 · 14:20', detail: '对方“打包免费”诉求的最大漏洞：没有任何人知道脏数据量级，报价与工期都无法成立。' },
  { id: 'i4', dot: 'pink', title: '竞品 140 万全包报价', meta: '压价信号 · 14:12', detail: '无模块明细、无实施人天、无 SLA 赔偿——属于空口压价，应拆开逐项对标。' },
  { id: 'i5', dot: 'gray', title: '停机 48 小时回滚窗口', meta: '待确认 · 14:30', detail: '建议追问：若迁移导致停机超 48 小时，上线节点是否顺延？把技术风险转成对方的决策压力。' },
  { id: 'i6', dot: 'mint', title: '驻场支持不含 SLA', meta: '口径细节 · 14:26', detail: '对方用“免费两周驻场”替代赔偿条款，属于典型的口径置换，需拉回到书面 SLA。' },
  { id: 'i7', dot: 'lilac', title: '周末回滚窗口可谈', meta: '可交换条件 · 14:32', detail: '张明远首次松动：周末窗口可以作为交换筹码，换取三期迁移的单独计价。' },
];

export const SHARES: { who: WhoId; label: string; pct: number; color: string; av: string; avText: string }[] = [
  { who: 'us', label: '我方', pct: 38, color: '#15171a', av: 'av-us', avText: '林' },
  { who: 'zhang', label: '张明远', pct: 31, color: '#c3c9cf', av: 'av-zhang', avText: '张' },
  { who: 'li', label: '李敏', pct: 19, color: '#8dbdb0', av: 'av-li', avText: '李' },
  { who: 'b', label: '发言人B', pct: 12, color: '#c4b1e9', av: 'av-b', avText: 'B' },
];
