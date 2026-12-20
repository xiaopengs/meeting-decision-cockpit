/* 会议决策系统 · 演示数据（与 prototype/meeting_decision_cockpit.html 同步）
 * 发言人注册表 / 发言分布计算等纯逻辑位于 src/core/speakerRegistry.js，可被 Node 直接单测。
 */
import {
  SPEAKERS as CORE_SPEAKERS,
  SPEAKER_ORDER as CORE_SPEAKER_ORDER,
  NEW_SPEAKERS as CORE_NEW_SPEAKERS,
  type Speaker,
} from '../core/speakerRegistry';

export type WhoId = string;
export type { Speaker };

export const SPEAKERS: Record<string, Speaker> = CORE_SPEAKERS;
export const SPEAKER_ORDER: string[] = CORE_SPEAKER_ORDER;
export const NEW_SPEAKERS: Speaker[] = CORE_NEW_SPEAKERS;

export interface ChartCol {
  t: string;
  w: string;
  segs: [WhoId, number][];
  q: string;
}

export const MAX_COLS = 21;

export const INITIAL_COLS: ChartCol[] = [
  {
    "t": "14:00",
    "w": "张明远",
    "segs": [
      [
        "zhang",
        2
      ],
      [
        "us",
        1
      ]
    ],
    "q": "先过一遍议程，价格和工期今天必须落定。"
  },
  {
    "t": "14:02",
    "w": "我方",
    "segs": [
      [
        "us",
        2
      ]
    ],
    "q": "可以，先对范围，再谈商务条款。"
  },
  {
    "t": "14:04",
    "w": "张明远",
    "segs": [
      [
        "zhang",
        3
      ],
      [
        "li",
        1
      ]
    ],
    "q": "9 月底核心报表必须上线，时间不能再让。"
  },
  {
    "t": "14:06",
    "w": "我方",
    "segs": [
      [
        "us",
        3
      ],
      [
        "zhang",
        1
      ]
    ],
    "q": "首年预算不低于 180 万，这是我们的底线。"
  },
  {
    "t": "14:08",
    "w": "李敏",
    "segs": [
      [
        "li",
        2
      ],
      [
        "us",
        1
      ]
    ],
    "q": "分阶段灰度更稳妥，第一期先上核心报表。"
  },
  {
    "t": "14:10",
    "w": "张明远",
    "segs": [
      [
        "zhang",
        2
      ],
      [
        "b",
        1
      ]
    ],
    "q": "竞品 140 万全包，你们是不是可以再让一点？"
  },
  {
    "t": "14:12",
    "w": "发言人B",
    "segs": [
      [
        "b",
        2
      ]
    ],
    "q": "140 万包含三期迁移，签约两周就能启动。"
  },
  {
    "t": "14:14",
    "w": "我方",
    "segs": [
      [
        "us",
        4
      ]
    ],
    "q": "请把交付清单和实施人天拆开看，再对比总价。"
  },
  {
    "t": "14:16",
    "w": "张明远",
    "segs": [
      [
        "zhang",
        1
      ],
      [
        "us",
        1
      ]
    ],
    "q": "时间只有四周，我这里经不起折腾。"
  },
  {
    "t": "14:18",
    "w": "我方",
    "segs": [
      [
        "us",
        3
      ],
      [
        "li",
        1
      ]
    ],
    "q": "加人可以，但范围要重新切分，三期不进首期。"
  },
  {
    "t": "14:20",
    "w": "李敏",
    "segs": [
      [
        "li",
        2
      ]
    ],
    "q": "老 ERP 脏数据量级还没评估，需要一天时间。"
  },
  {
    "t": "14:22",
    "w": "张明远",
    "segs": [
      [
        "zhang",
        3
      ]
    ],
    "q": "9 月 30 日上线节点不能动，一天都不能。"
  },
  {
    "t": "14:24",
    "w": "我方",
    "segs": [
      [
        "us",
        2
      ],
      [
        "b",
        1
      ]
    ],
    "q": "那请在“缩范围”和“加预算”之间做个选择。"
  },
  {
    "t": "14:26",
    "w": "发言人B",
    "segs": [
      [
        "b",
        1
      ]
    ],
    "q": "我们这边可以免费送两周驻场支持。"
  },
  {
    "t": "14:28",
    "w": "我方",
    "segs": [
      [
        "us",
        3
      ],
      [
        "zhang",
        1
      ]
    ],
    "q": "驻场解决不了停机风险，SLA 条款才是关键。"
  },
  {
    "t": "14:30",
    "w": "李敏",
    "segs": [
      [
        "li",
        1
      ],
      [
        "zhang",
        1
      ]
    ],
    "q": "技术上需要 48 小时回滚窗口，否则风险太大。"
  },
  {
    "t": "14:32",
    "w": "张明远",
    "segs": [
      [
        "zhang",
        2
      ],
      [
        "li",
        1
      ]
    ],
    "q": "回头看看能不能把回滚放到周末做。"
  },
  {
    "t": "14:34",
    "w": "我方",
    "segs": [
      [
        "us",
        2
      ]
    ],
    "q": "周末窗口可以谈，但需按人天单独计价。"
  },
  {
    "t": "14:36",
    "w": "发言人B",
    "segs": [
      [
        "b",
        2
      ]
    ],
    "q": "竞品那边是含在总价里的，不用另算。"
  },
  {
    "t": "14:38",
    "w": "我方",
    "segs": [
      [
        "us",
        3
      ],
      [
        "zhang",
        1
      ]
    ],
    "q": "含在总价里的是没有 SLA 的版本，风险请自担。"
  },
  {
    "t": "14:40",
    "w": "张明远",
    "segs": [
      [
        "zhang",
        2
      ]
    ],
    "q": "这样吧，今天先定范围，价格下周再谈一轮。"
  }
];

export const MORE_COLS: Omit<ChartCol, 't'>[] = [
  {
    "w": "我方",
    "segs": [
      [
        "us",
        2
      ],
      [
        "li",
        1
      ]
    ],
    "q": "可以，那我们先把首期范围清单发出来。"
  },
  {
    "w": "李敏",
    "segs": [
      [
        "li",
        2
      ]
    ],
    "q": "清单里我会标注数据迁移的风险等级。"
  },
  {
    "w": "张明远",
    "segs": [
      [
        "zhang",
        2
      ],
      [
        "us",
        1
      ]
    ],
    "q": "价格窗口最晚下周一，别拖。"
  },
  {
    "w": "我方",
    "segs": [
      [
        "us",
        3
      ]
    ],
    "q": "下周一会把对标表发您，逐项对功能和人天。"
  },
  {
    "w": "发言人B",
    "segs": [
      [
        "b",
        1
      ],
      [
        "zhang",
        1
      ]
    ],
    "q": "我们可以同步准备演示环境。"
  },
  {
    "w": "我方",
    "segs": [
      [
        "us",
        2
      ]
    ],
    "q": "演示可以，但以功能清单为唯一口径。"
  },
  {
    "w": "李敏",
    "segs": [
      [
        "li",
        1
      ],
      [
        "us",
        1
      ]
    ],
    "q": "环境搭建需要客户方开放测试账号。"
  },
  {
    "w": "张明远",
    "segs": [
      [
        "zhang",
        2
      ]
    ],
    "q": "账号没问题，今天下班前给到。"
  }
];

export interface TodoItem {
  id: string;
  text: string;
  owner: string;
  who: WhoId;
  done: boolean;
}

export const INITIAL_TODOS: TodoItem[] = [
  {
    "id": "d1",
    "text": "提供老 ERP 脏数据量级评估",
    "owner": "李敏 · 明早 10:00 前",
    "who": "li",
    "done": false
  },
  {
    "id": "d2",
    "text": "输出首期 vs 竞品功能矩阵对标表",
    "owner": "我方（林知远）· 今晚 22:00 前",
    "who": "us",
    "done": true
  },
  {
    "id": "d3",
    "text": "确认 9 月底上线的首期范围清单",
    "owner": "张明远 · 下次会谈前",
    "who": "zhang",
    "done": false
  },
  {
    "id": "d4",
    "text": "准备停机赔偿条款的反提案",
    "owner": "我方 · 周一会谈前",
    "who": "us",
    "done": false
  }
];

export interface InsightItem {
  dot: string;
  title: string;
  meta: string;
  detail: string;
}

export const INSIGHTS: InsightItem[] = [
  {
    "dot": "black",
    "title": "首年预算底线 180 万",
    "meta": "我方立场 · 14:06",
    "detail": "不降价换范围。若对方继续压价，用分期交付清单与风险拆解对冲，守住首年 180 万。"
  },
  {
    "dot": "mint",
    "title": "9 月底核心报表上线",
    "meta": "双方共识 · 14:04",
    "detail": "双方确认的时间硬约束，可作为“缩范围”谈判的支点：保节点，就要砍范围。"
  },
  {
    "dot": "lilac",
    "title": "三期迁移脏数据量级未知",
    "meta": "核心分歧 · 14:20",
    "detail": "对方“打包免费”诉求的最大漏洞：没有任何人知道脏数据量级，报价与工期都无法成立。"
  },
  {
    "dot": "pink",
    "title": "竞品 140 万全包报价",
    "meta": "压价信号 · 14:12",
    "detail": "无模块明细、无实施人天、无 SLA 赔偿——属于空口压价，应拆开逐项对标。"
  },
  {
    "dot": "gray",
    "title": "停机 48 小时回滚窗口",
    "meta": "待确认 · 14:30",
    "detail": "建议追问：若迁移导致停机超 48 小时，上线节点是否顺延？把技术风险转成对方的决策压力。"
  },
  {
    "dot": "mint",
    "title": "驻场支持不含 SLA",
    "meta": "口径细节 · 14:26",
    "detail": "对方用“免费两周驻场”替代赔偿条款，属于典型的口径置换，需拉回到书面 SLA。"
  },
  {
    "dot": "lilac",
    "title": "周末回滚窗口可谈",
    "meta": "可交换条件 · 14:32",
    "detail": "张明远首次松动：周末窗口可以作为交换筹码，换取三期迁移的单独计价。"
  }
];

export interface StanceCol {
  col: string;
  av: string;
  avCls: string;
  name: string;
  score: string;
  tone: 'pos' | 'neg' | string;
  role: string;
}

export interface StanceCell {
  who: string;
  tone: string;
  sel: boolean;
  meta: string;
  note: string;
  speaker: string;
  av: string;
  avCls: string;
  stance: string;
  b: string;
  small: string;
}

export interface StanceRow {
  no: string;
  time: string;
  tag: string;
  tagCls: string;
  title: string;
  desc: string;
  cells: StanceCell[];
}

export const STANCE_COLS: StanceCol[] = [
  {
    "col": "us",
    "av": "林",
    "avCls": "av-us",
    "name": "林知远",
    "score": "+0.8",
    "tone": "pos",
    "role": "我方 · 主讲"
  },
  {
    "col": "zhang",
    "av": "张",
    "avCls": "av-zhang",
    "name": "张明远",
    "score": "-0.2",
    "tone": "neg",
    "role": "客户方 · 决策人"
  },
  {
    "col": "li",
    "av": "李",
    "avCls": "av-li",
    "name": "李敏",
    "score": "+0.4",
    "tone": "pos",
    "role": "客户方 · 架构师"
  },
  {
    "col": "b",
    "av": "B",
    "avCls": "av-b",
    "name": "发言人B",
    "score": "-0.7",
    "tone": "neg",
    "role": "竞品关联 · 未绑定"
  }
];

export const STANCE_ROWS: StanceRow[] = [
  {
    "no": "01",
    "time": "14:04–14:14",
    "tag": "预算",
    "tagCls": "tag-mint",
    "title": "首年预算：守 180 万，还是压到 140 万？",
    "desc": "张明远引用竞品 140 万全包价压价；我方报价 180 万。分歧在按总价比价，还是按「模块 × 人天」同口径比价。",
    "cells": [
      {
        "who": "us",
        "tone": "pos",
        "sel": true,
        "meta": "01 预算口径 × 我方 · 林知远 · 反对降价",
        "note": "守住 180 万锚点：把两家报价都拆成“模块清单 × 实施人天”逐项对表再谈总价；任何让步都要换回范围或付款节点。",
        "speaker": "我方 · 林知远",
        "av": "林",
        "avCls": "av-us",
        "stance": "反对降价",
        "b": "180 万锚定零事故上线",
        "small": "同口径拆模块与人天，贵的是风险兜底"
      },
      {
        "who": "zhang",
        "tone": "neg",
        "sel": false,
        "meta": "01 预算口径 × 张明远 · 主张压价",
        "note": "不接 140 万口价：先让他把“预算上限”落到书面数字，再用分期交付清单换让价空间。",
        "speaker": "张明远",
        "av": "张",
        "avCls": "av-zhang",
        "stance": "主张压价",
        "b": "按 140 万全包口径比价",
        "small": "预算审批有上限，要求本周给出让价空间"
      },
      {
        "who": "li",
        "tone": "mid",
        "sel": false,
        "meta": "01 预算口径 × 李敏 · 中立偏我方",
        "note": "借力技术支点：请李敏在桌上讲清“不唯低价、先看交付清单与 SLA”，把比价标准从总价拉回口径。",
        "speaker": "李敏",
        "av": "李",
        "avCls": "av-li",
        "stance": "中立偏我方",
        "b": "先对齐交付清单与 SLA",
        "small": "不唯低价，先看迁移范围与回滚条款"
      },
      {
        "who": "b",
        "tone": "neg",
        "sel": false,
        "meta": "01 预算口径 × 发言人B · 支持 140 万",
        "note": "不进比价表：要求把 140 万拆成模块清单、实施人天与停机赔付；没有 SLA 的全包价只当参考口径。",
        "speaker": "发言人B",
        "av": "B",
        "avCls": "av-b",
        "stance": "支持 140 万",
        "b": "140 万全包、两周启动",
        "small": "不拆人天，用低价锚定比价基准"
      }
    ]
  },
  {
    "no": "02",
    "time": "14:18–14:26",
    "tag": "范围",
    "tagCls": "tag-lilac",
    "title": "三期迁移：并入首期免费打包，还是单独立项？",
    "desc": "老 ERP 三期脏数据量级没人评估过；张明远要求随首期 9 月底上线且不另计价，李敏承认量级还没盘。",
    "cells": [
      {
        "who": "us",
        "tone": "pos",
        "sel": false,
        "meta": "02 三期迁移 × 我方 · 林知远 · 反对打包",
        "note": "先让李敏承认“脏数据量级未知”，再抛出分阶段灰度方案，把“加人硬塞范围”转成“先盘点、再分期”。",
        "speaker": "我方 · 林知远",
        "av": "林",
        "avCls": "av-us",
        "stance": "反对打包",
        "b": "三期单独立项、单独计价",
        "small": "先评估脏数据量级，再谈范围与工期"
      },
      {
        "who": "zhang",
        "tone": "neg",
        "sel": false,
        "meta": "02 三期迁移 × 张明远 · 支持打包",
        "note": "用节点压力反制：把“缩范围”和“加预算”摆成二选一——9 月底要零事故，三期就必须单独计价。",
        "speaker": "张明远",
        "av": "张",
        "avCls": "av-zhang",
        "stance": "支持打包",
        "b": "三期随首期一并交付",
        "small": "不另立项、不追加预算，视为首期范围"
      },
      {
        "who": "li",
        "tone": "mid",
        "sel": false,
        "meta": "02 三期迁移 × 李敏 · 偏反对打包",
        "note": "把盘点变成共同动作：请李敏牵头一天脏数据盘点，用真实量级决定三期范围与报价。",
        "speaker": "李敏",
        "av": "李",
        "avCls": "av-li",
        "stance": "偏反对打包",
        "b": "先做一天脏数据盘点",
        "small": "量级清楚前，不承诺 9 月底同步切换"
      },
      {
        "who": "b",
        "tone": "neg",
        "sel": false,
        "meta": "02 三期迁移 × 发言人B · 附和张明远",
        "note": "当众要清单：请发言人B说明 140 万里含多少迁移人天、谁来做盘点——说不出来，“全包”就不成立。",
        "speaker": "发言人B",
        "av": "B",
        "avCls": "av-b",
        "stance": "附和张明远",
        "b": "全包价已含迁移",
        "small": "无需另付费，可作压价佐证"
      }
    ]
  },
  {
    "no": "03",
    "time": "14:04–14:24",
    "tag": "节点",
    "tagCls": "tag-lilac",
    "title": "9 月 30 日核心报表上线，一天都不让？",
    "desc": "客户方把 9 月 30 日定为硬节点；我方主张节点可与范围绑定——分期交付同样能保住上线。",
    "cells": [
      {
        "who": "us",
        "tone": "pos",
        "sel": false,
        "meta": "03 上线节点 × 我方 · 林知远 · 有条件支持",
        "note": "接住节点再换范围：承诺核心报表 9 月底上线，其余模块二期切换，把“缩范围”落实成书面分期清单。",
        "speaker": "我方 · 林知远",
        "av": "林",
        "avCls": "av-us",
        "stance": "有条件支持",
        "b": "保 9 月底核心报表，其余二期切",
        "small": "节点不动，范围按灰度切分"
      },
      {
        "who": "zhang",
        "tone": "neg",
        "sel": false,
        "meta": "03 上线节点 × 张明远 · 支持硬节点",
        "note": "把顺延摆上桌：追问“零事故”的验收口径——若迁移导致停机超 48 小时，节点是否顺延？逼他二选一。",
        "speaker": "张明远",
        "av": "张",
        "avCls": "av-zhang",
        "stance": "支持硬节点",
        "b": "9 月 30 日零事故上线",
        "small": "节点与预算一起考核，不接受顺延"
      },
      {
        "who": "li",
        "tone": "pos",
        "sel": false,
        "meta": "03 上线节点 × 李敏 · 条件支持",
        "note": "顺势绑定李敏：把“分期灰度 + 48h 回滚”写成技术方案附议，让节点承诺与回滚窗口同时生效。",
        "speaker": "李敏",
        "av": "李",
        "avCls": "av-li",
        "stance": "条件支持",
        "b": "分阶段灰度可保节点",
        "small": "前提是预留 48 小时回滚窗口"
      },
      {
        "who": "b",
        "tone": "neg",
        "sel": false,
        "meta": "03 上线节点 × 发言人B · 附和支持",
        "note": "追问交付边界：两周启动是否含数据迁移与联调？请把“全量上线”拆成可验收的里程碑，空口速度不进方案。",
        "speaker": "发言人B",
        "av": "B",
        "avCls": "av-b",
        "stance": "附和支持",
        "b": "两周启动、9 月底全量上线",
        "small": "无需分期，用速度换信任"
      }
    ]
  },
  {
    "no": "04",
    "time": "14:28–14:38",
    "tag": "风险",
    "tagCls": "tag-pink",
    "title": "停机超 48 小时谁负责，节点顺不顺延？",
    "desc": "切换若导致老系统停机超过 48 小时，赔偿与节点顺延尚无书面约定；对方用“免费驻场”替代 SLA。",
    "cells": [
      {
        "who": "us",
        "tone": "pos",
        "sel": false,
        "meta": "04 风险兜底 × 我方 · 林知远 · 主张对等",
        "note": "给出对等条款：48 小时回滚窗口单独计价；超时则节点顺延并触发赔付——把风险变成双方共同约束。",
        "speaker": "我方 · 林知远",
        "av": "林",
        "avCls": "av-us",
        "stance": "主张对等",
        "b": "回滚窗口单独计价，超时顺延",
        "small": "风险与责任对等，写进合同条款"
      },
      {
        "who": "zhang",
        "tone": "neg",
        "sel": false,
        "meta": "04 风险兜底 × 张明远 · 回避书面",
        "note": "把“不书面”的代价摆明：没有顺延与赔付条款，我方无法承诺 9 月底零事故上线，请他在两个诉求里取舍。",
        "speaker": "张明远",
        "av": "张",
        "avCls": "av-zhang",
        "stance": "回避书面",
        "b": "先上线再谈 SLA，不顺延",
        "small": "不接受节点顺延，避免自加约束"
      },
      {
        "who": "li",
        "tone": "pos",
        "sel": false,
        "meta": "04 风险兜底 × 李敏 · 支持书面化",
        "note": "请李敏背书：让架构师在桌上确认“没有 48h 回滚就不签字”，把书面 SLA 变成客户内部共识。",
        "speaker": "李敏",
        "av": "李",
        "avCls": "av-li",
        "stance": "支持书面化",
        "b": "SLA 与 48h 回滚写进合同",
        "small": "没有回滚窗口，技术侧不敢签字"
      },
      {
        "who": "b",
        "tone": "neg",
        "sel": false,
        "meta": "04 风险兜底 × 发言人B · 不支持赔付",
        "note": "戳破口径置换：驻场是人力支持，不是结果担保——追问“停机 48 小时，两位驻场工程师能赔回上线窗口吗？”",
        "speaker": "发言人B",
        "av": "B",
        "avCls": "av-b",
        "stance": "不支持赔付",
        "b": "免费驻场两周替代赔付",
        "small": "不设停机赔偿，只给口头包票"
      }
    ]
  }
];

export interface ArgueAltItem {
  title: string;
  copy: string;
  aria: string;
  text: string;
}

export interface ArgueItem {
  q: string;
  title: string;
  desc: string;
  chip: string;
  chipCls: string;
  time: string;
  side: { no: string; tag: string; tagCls: string; b: string; small: string };
  us: {
    chip: { label: string; cls: string };
    tag: string;
    tagCls: string;
    say: string;
    whyLabel: string;
    whyText: string;
    copy: string;
  };
  alt: { chip: { label: string; cls: string }; items: ArgueAltItem[] };
  them: { tag: string; chain: { k: string; p: string }[] };
  hole: {
    chip: { label: string; cls: string };
    holeLabel: string;
    holeText: string;
    quoteLabel: string;
    quoteText: string;
    copy: string;
  };
}

export const ARGUE: ArgueItem[] = [
  {
    "q": "1",
    "title": "首年预算：守 180 万，还是压到 140 万？",
    "desc": "张明远引用竞品 140 万全包价要求让价，我方首年报价 180 万——真正的分歧是「按总价比价」，还是「按模块 × 人天同口径比价」。",
    "chip": "问题 01 · 预算",
    "chipCls": "chip-mint",
    "time": "14:04–14:14",
    "us": {
      "chip": {
        "label": "主推",
        "cls": "chip-mint"
      },
      "tag": "同口径拆解",
      "tagCls": "tag-mint",
      "say": "把 180 万和 140 万都拆成「模块清单 × 实施人天」逐项对表——同口径下我方单价并不高，贵的是 48 小时回滚与停机兜底。",
      "whyLabel": "为什么有效",
      "whyText": "把“贵 40 万”翻译成“买的是零事故上线”，让价格回到可比较的口径上。",
      "copy": "同口径拆解：把 180 万和 140 万都拆成模块清单 × 实施人天逐项对表——同口径下我方单价并不高，贵的是 48 小时回滚与停机兜底。"
    },
    "alt": {
      "chip": {
        "label": "还能找到 2 条",
        "cls": "chip-lilac"
      },
      "items": [
        {
          "title": "借力李敏",
          "copy": "借力李敏：请李敏先讲清不唯低价、先看交付清单与 SLA，把比价标准从总价拉回口径。",
          "aria": "复制切入点：借力李敏",
          "text": "请李敏先讲清「不唯低价、先看交付清单与 SLA」，把比价标准从总价拉回口径。"
        },
        {
          "title": "风险兜底单列价",
          "copy": "风险兜底单列价：把 48 小时回滚窗口与停机赔付单独列价，让 180 万里的每一分钱都对应一条可核对的条款。",
          "aria": "复制切入点：风险兜底单列价",
          "text": "把 48 小时回滚窗口与停机赔付单独列价，让 180 万里的每一分钱都对应一条可核对的条款。"
        }
      ]
    },
    "them": {
      "tag": "张明远 · 发言人B",
      "chain": [
        {
          "k": "前提",
          "p": "发言人B称“140 万全包、含三期迁移、两周启动”；张明远称预算审批有上限。"
        },
        {
          "k": "推论",
          "p": "同口径下你方贵 40 万，启动还更慢，没有理由选你。"
        },
        {
          "k": "结论",
          "p": "按 140 万重报，否则把预算转给竞品。"
        }
      ]
    },
    "hole": {
      "chip": {
        "label": "1 处待追问",
        "cls": "chip-pink"
      },
      "holeLabel": "漏洞",
      "holeText": "「全包」没有交付边界——无模块明细、无实施人天、无 SLA 赔付条款。",
      "quoteLabel": "追问",
      "quoteText": "“请把 140 万拆成模块清单和人天；没有停机赔付条款的报价，我们不进比价表。”",
      "copy": "追问发言人B：请把 140 万拆成模块清单和人天；没有停机赔付条款的报价，我们不进比价表。"
    },
    "side": {
      "no": "01",
      "tag": "预算",
      "tagCls": "tag-mint",
      "b": "守 180 万，还是压到 140 万？",
      "small": "总价比价，还是同口径拆人天"
    }
  },
  {
    "q": "2",
    "title": "三期迁移：并入首期免费打包，还是单独立项？",
    "desc": "老 ERP 三期数据脏、量级没人评估过；张明远要求随首期 9 月底一起上线且不另计价，连李敏都承认「脏数据量级还没盘」。",
    "chip": "问题 02 · 范围",
    "chipCls": "chip-lilac",
    "time": "14:18–14:26",
    "us": {
      "chip": {
        "label": "主推",
        "cls": "chip-mint"
      },
      "tag": "借力李敏 · 量级未知",
      "tagCls": "tag-mint",
      "say": "三期脏数据量级连李敏都还没评估——量级未知，没人能对「9 月底零事故上线」负责。建议三期单独立项，先给一天做盘点再定价。",
      "whyLabel": "为什么有效",
      "whyText": "把“加人硬塞范围”的诉求，转成“先盘点、再分期”的流程问题，不正面拒绝对方。",
      "copy": "借力李敏：三期脏数据量级连李敏都还没评估——量级未知，没人能对 9 月底零事故上线负责。建议三期单独立项，先给一天做盘点再定价。"
    },
    "alt": {
      "chip": {
        "label": "还能找到 2 条",
        "cls": "chip-lilac"
      },
      "items": [
        {
          "title": "分期换范围",
          "copy": "分期换范围：核心报表 9 月底上线不变，其余模块二期切——用分期交付接住对方的节点诉求，把加人变成分期。",
          "aria": "复制切入点：分期换范围",
          "text": "核心报表 9 月底上线不变，其余模块二期切——用「分期交付」接住对方的节点诉求，把“加人”变成“分期”。"
        },
        {
          "title": "灰度样板",
          "copy": "灰度样板：先迁一个业务域做样板，用真实的脏数据比例说话，再谈剩余模块的范围与报价。",
          "aria": "复制切入点：灰度样板",
          "text": "先迁一个业务域做样板，用真实的脏数据比例说话，再谈剩余模块的范围与报价。"
        }
      ]
    },
    "them": {
      "tag": "张明远 · 发言人B",
      "chain": [
        {
          "k": "前提",
          "p": "发言人B称“全包价已含迁移、无需另付费”；张明远称 9 月底必须上线。"
        },
        {
          "k": "推论",
          "p": "三期应随首期一并交付，不另立项、不追加预算。"
        },
        {
          "k": "结论",
          "p": "三期不进首期，就是没诚意配合节点。"
        }
      ]
    },
    "hole": {
      "chip": {
        "label": "1 处待追问",
        "cls": "chip-pink"
      },
      "holeLabel": "漏洞",
      "holeText": "把「未评估的脏数据」当成「零成本的范围」——量级未知时，工期与报价都不成立。",
      "quoteLabel": "追问",
      "quoteText": "“如果迁移导致老系统停机超 48 小时，是否接受 Q3 上线节点顺延至 Q4？”",
      "copy": "追问张明远：如果迁移导致老系统停机超 48 小时，是否接受 Q3 上线节点顺延至 Q4？"
    },
    "side": {
      "no": "02",
      "tag": "范围",
      "tagCls": "tag-lilac",
      "b": "三期迁移能不能免费打包进首期？",
      "small": "脏数据量级未评估，节点却不让"
    }
  },
  {
    "q": "3",
    "title": "9 月 30 日硬节点：停机 48 小时谁来兜底？",
    "desc": "张明远把 9 月 30 日定为一天不让的硬节点，却不愿谈顺延；李敏坚持要 48 小时回滚窗口——SLA 至今没有书面约定。",
    "chip": "问题 03 · 节点与风险",
    "chipCls": "chip-pink",
    "time": "14:28–14:38",
    "us": {
      "chip": {
        "label": "主推",
        "cls": "chip-mint"
      },
      "tag": "保节点 · 换条款",
      "tagCls": "tag-mint",
      "say": "节点我们可以保，前提是把 48 小时回滚窗口与停机赔付写进合同：超时则节点顺延——这是对双方都公平的兜底。",
      "whyLabel": "为什么有效",
      "whyText": "先接住节点诉求，再用“顺延”把技术风险变成双方共担的决策。",
      "copy": "保节点换条款：节点我们可以保，前提是把 48 小时回滚窗口与停机赔付写进合同：超时则节点顺延——这是对双方都公平的兜底。"
    },
    "alt": {
      "chip": {
        "label": "还能找到 2 条",
        "cls": "chip-lilac"
      },
      "items": [
        {
          "title": "周末窗口换计价",
          "copy": "周末窗口换计价：张明远已松口回滚放周末做——顺势提出周末窗口单独计价，换三期迁移另行立项。",
          "aria": "复制切入点：周末窗口换计价",
          "text": "张明远已松口“回滚放周末做”——顺势提出周末窗口单独计价，换三期迁移另行立项。"
        },
        {
          "title": "技术背书",
          "copy": "技术背书：请李敏以架构师身份在桌上确认没有回滚窗口就不签字，把风险约束变成客户内部共识。",
          "aria": "复制切入点：技术背书",
          "text": "请李敏以架构师身份在桌上确认“没有回滚窗口就不签字”，把风险约束变成客户内部共识。"
        }
      ]
    },
    "them": {
      "tag": "张明远 · 发言人B",
      "chain": [
        {
          "k": "前提",
          "p": "张明远称“9·30 一天不让、不接受顺延”；发言人B称免费驻场两周。"
        },
        {
          "k": "推论",
          "p": "SLA 与节点顺延都是多余条款，先签约上线。"
        },
        {
          "k": "结论",
          "p": "风险以后再谈，节点与预算先锁死。"
        }
      ]
    },
    "hole": {
      "chip": {
        "label": "1 处待追问",
        "cls": "chip-pink"
      },
      "holeLabel": "漏洞",
      "holeText": "用「免费驻场」偷换「停机赔付」——驻场是人力支持，不是结果担保。",
      "quoteLabel": "追问",
      "quoteText": "“如果切换当天老系统停机 48 小时，两位免费驻场的工程师，能赔回上线窗口吗？”",
      "copy": "追问发言人B：如果切换当天老系统停机 48 小时，两位免费驻场的工程师，能赔回上线窗口吗？"
    },
    "side": {
      "no": "03",
      "tag": "节点与风险",
      "tagCls": "tag-pink",
      "b": "9·30 硬节点，停机 48 小时谁兜底？",
      "small": "要节点、拒顺延、SLA 不书面"
    }
  }
];

export interface HistLine {
  t: string;
  who: string;
  text: string;
  key?: string;
}

export interface HistoryMeeting {
  id: string;
  date: string;
  week: string;
  fullDate: string;
  time: string;
  dur: string;
  title: string;
  tag: string;
  tagCls: string;
  lines: HistLine[];
}

export const HISTORY: HistoryMeeting[] = [
  {
    "id": "h1",
    "date": "12-18",
    "week": "周四",
    "fullDate": "2026-12-18",
    "time": "10:00–10:52",
    "dur": "52 分钟",
    "title": "Q3 ERP 需求澄清会",
    "tag": "需求澄清",
    "tagCls": "tag-mint",
    "lines": [
      {
        "t": "10:02",
        "who": "zhang",
        "text": "先对齐一下范围：这次 Q3 ERP 重构，财务、采购、库存三个模块都要进来。"
      },
      {
        "t": "10:08",
        "who": "li",
        "text": "库存模块的老表结构字段太多，迁移前需要先做一轮字段清理。",
        "key": "风险"
      },
      {
        "t": "10:14",
        "who": "us",
        "text": "字段清理可以放进首期，但历史数据要按三年归档还是全量迁移？"
      },
      {
        "t": "10:21",
        "who": "zhang",
        "text": "至少保留三年，审计那边会抽查 2023 年以后的单据。"
      },
      {
        "t": "10:33",
        "who": "li",
        "text": "那迁移清单下周先出一版，我按财务、采购、库存分模块列字段和清洗规则。"
      },
      {
        "t": "10:41",
        "who": "us",
        "text": "好，清单出来后我们再评估工作量和排期。",
        "key": "待办"
      }
    ]
  },
  {
    "id": "h2",
    "date": "12-16",
    "week": "周二",
    "fullDate": "2026-12-16",
    "time": "15:30–16:20",
    "dur": "50 分钟",
    "title": "技术架构与回滚方案评审",
    "tag": "技术评审",
    "tagCls": "tag-lilac",
    "lines": [
      {
        "t": "15:32",
        "who": "li",
        "text": "按现有方案，数据库切换放在周六凌晨，业务低峰窗口只有 6 小时。"
      },
      {
        "t": "15:39",
        "who": "us",
        "text": "如果切换失败，回滚要多久？有没有做过演练？"
      },
      {
        "t": "15:46",
        "who": "li",
        "text": "理论上 4 小时能回滚，但需要保留旧库只读，停机窗口要预留 48 小时。",
        "key": "关键风险"
      },
      {
        "t": "15:58",
        "who": "b",
        "text": "我们之前的项目是双写过渡两周，切换和回滚都不会影响主流程。"
      },
      {
        "t": "16:07",
        "who": "us",
        "text": "双写会增加改造量，可以评估；但 SLA 里必须写明回滚时限和赔付。",
        "key": "待确认"
      },
      {
        "t": "16:15",
        "who": "li",
        "text": "我这边出回滚演练方案，下周评审时给到具体步骤和耗时。"
      }
    ]
  },
  {
    "id": "h3",
    "date": "12-14",
    "week": "周一",
    "fullDate": "2026-12-14",
    "time": "14:00–14:45",
    "dur": "45 分钟",
    "title": "首期范围与 9·30 节点对齐",
    "tag": "节点对齐",
    "tagCls": "tag-pink",
    "lines": [
      {
        "t": "14:03",
        "who": "zhang",
        "text": "9 月 30 日是集团定的上线节点，核心报表必须在那之前跑通。"
      },
      {
        "t": "14:10",
        "who": "us",
        "text": "核心报表没问题，但三期迁移如果也压进首期，节点就会顺延两周。"
      },
      {
        "t": "14:18",
        "who": "zhang",
        "text": "三期迁移不能砍，竞争对手给客户的方案里是包含迁移的。",
        "key": "分歧"
      },
      {
        "t": "14:27",
        "who": "us",
        "text": "那请明确：是保 9·30 节点，还是保三期迁移？两个都要，就要加预算或加人。"
      },
      {
        "t": "14:36",
        "who": "zhang",
        "text": "先按保节点做，迁移范围我回去和业务再确认一次。",
        "key": "待办"
      }
    ]
  },
  {
    "id": "h4",
    "date": "12-11",
    "week": "周四",
    "fullDate": "2026-12-11",
    "time": "11:00–11:40",
    "dur": "40 分钟",
    "title": "商务报价预沟通",
    "tag": "商务沟通",
    "tagCls": "tag-mint",
    "lines": [
      {
        "t": "11:04",
        "who": "zhang",
        "text": "先透个底，竞品给我们的报价是 140 万全包，还带两周驻场。"
      },
      {
        "t": "11:12",
        "who": "b",
        "text": "140 万包含三期迁移和两周驻场，签约后两周就能启动。"
      },
      {
        "t": "11:20",
        "who": "us",
        "text": "报价里包含 48 小时回滚和书面 SLA 吗？如果没有，这个价格不可比。",
        "key": "立场"
      },
      {
        "t": "11:28",
        "who": "zhang",
        "text": "SLA 可以谈，但预算上限基本就是 140 万，你们看能不能往下走一点。"
      },
      {
        "t": "11:35",
        "who": "us",
        "text": "价格要在同口径下比，我们把模块清单和人天拆开，下次会上逐项对。",
        "key": "待办"
      }
    ]
  }
];

export interface MapRoot { title: string; text: string; meta: string; }
export interface MapBranch { id: 'b1' | 'b2' | 'b3'; tone: 'mint' | 'lilac' | 'pink'; title: string; text: string; meta: string; }
export interface MapLeaf { id: string; title: string; text: string; time: string; parent: 'b1' | 'b2' | 'b3'; lockable: boolean; locked: boolean; }

export const MAP_ROOT: MapRoot = {
  "title": "Q3 ERP 重构 · 总共识",
  "text": "终审议题：在 9 月底上线、首年预算与三期迁移范围之间达成可执行的一致。当前已锁定 3 项、待办 2 项。",
  "meta": "3 项已锁 · 2 项待办"
};

export const MAP_BRANCHES: MapBranch[] = [
  {
    "id": "b1",
    "tone": "mint",
    "title": "讨论主题与共识",
    "text": "双方已就 9 月底核心报表上线时间点达成一致，具体范围与切换方式仍待细化。",
    "meta": "2 项 · 已锁 1"
  },
  {
    "id": "b2",
    "tone": "lilac",
    "title": "主要变量与分歧",
    "text": "价格、工期、数据风险三条线索尚未收敛，是下一轮追问的主战场。",
    "meta": "2 项 · 未锁"
  },
  {
    "id": "b3",
    "tone": "pink",
    "title": "待办与责任人",
    "text": "两项待办均有明确责任人与时间点，明早 10:00 前收口。",
    "meta": "2 项在途"
  }
];

export const MAP_LEAVES: MapLeaf[] = [
  {
    "id": "l1",
    "title": "9 月底核心报表上线",
    "text": "双方确认的时间硬约束：首期只上核心报表，可作为范围切割的支点。出处：14:04 张明远。",
    "time": "14:04",
    "parent": "b1",
    "lockable": true,
    "locked": true
  },
  {
    "id": "l2",
    "title": "首期分阶段灰度切换",
    "text": "架构师李敏提出的稳健路径：核心报表先灰度，其余模块二期切换。出处：14:08 李敏。",
    "time": "14:08",
    "parent": "b1",
    "lockable": true,
    "locked": false
  },
  {
    "id": "l3",
    "title": "价格：180 万 vs 140 万",
    "text": "我方首年底线 180 万；对方引用竞品 140 万全包报价施压，但未给明细与 SLA。出处：14:10 张明远。",
    "time": "14:10",
    "parent": "b2",
    "lockable": true,
    "locked": false
  },
  {
    "id": "l4",
    "title": "工期：9 月 30 日硬约束",
    "text": "张明远反复强调 9 月 30 日上线不动，与三期迁移范围扩张形成直接冲突。出处：14:22 张明远。",
    "time": "14:22",
    "parent": "b2",
    "lockable": true,
    "locked": false
  },
  {
    "id": "l5",
    "title": "功能矩阵对标表",
    "text": "我方（林知远）今晚 22:00 前输出：首期功能 vs 竞品逐项对标。",
    "time": "今晚",
    "parent": "b3",
    "lockable": false,
    "locked": false
  },
  {
    "id": "l6",
    "title": "ERP 脏数据量级评估",
    "text": "李敏明早 10:00 前提供：老 ERP 脏数据量级与迁移风险等级。",
    "time": "明早",
    "parent": "b3",
    "lockable": false,
    "locked": false
  }
];
