import React, { useState } from 'react';
import { ShieldCheck, Radio, Sparkles, Fingerprint, AlertTriangle } from 'lucide-react';
import { useMeetingStream } from '../hooks/useMeetingStream';
import { detectLoopholeHeuristic, mergeMindmapBranches } from '../core/decisionEngine';
import type { MindmapBranch } from '../types/meeting';

const INITIAL_BRANCHES: MindmapBranch[] = [
  {
    id: 'topic',
    title: '讨论主题与共识',
    nodes: [{ id: 'n1', text: '9 月底核心报表上线节点达成一致', locked: false }],
  },
  {
    id: 'gist',
    title: '主要大意与分歧',
    nodes: [{ id: 'n2', text: '我方坚守 180 万首期底线', locked: true }],
  },
  {
    id: 'todo',
    title: '待办与责任人',
    nodes: [{ id: 'n3', text: '【我方】输出首期与竞品范围对标表', locked: false }],
  },
];

export const MeetingCockpit: React.FC = () => {
  const { isRecording, privacyMode, transcripts, interim, startCapture, stopCapture, togglePrivacy } =
    useMeetingStream();
  const [freqSec, setFreqSec] = useState(180);
  const [branches, setBranches] = useState<MindmapBranch[]>(INITIAL_BRANCHES);
  const [xfileOpen, setXfileOpen] = useState(false);

  const detectedFlaws = transcripts
    .map((t) => ({ utterance: t, flaw: detectLoopholeHeuristic(t) }))
    .filter((item): item is { utterance: typeof item.utterance; flaw: NonNullable<typeof item.flaw> } =>
      Boolean(item.flaw)
    );

  const handleManualSummary = () => {
    setBranches((prev) =>
      mergeMindmapBranches(prev, [
        {
          id: 'topic',
          title: '讨论主题与共识',
          nodes: [
            { id: 'n1', text: '9 月底核心报表上线节点达成一致（已复核）', locked: false },
          ],
        },
        {
          id: 'gist',
          title: '主要大意与分歧',
          nodes: [
            { id: 'n2', text: 'AI 尝试改写此行但会被人工锁拦截', locked: false },
            { id: 'n4', text: '对方试图压价 20% 并附带历史数据迁移', locked: false },
          ],
        },
      ])
    );
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="h-12 border-b border-slate-800 px-4 flex items-center justify-between bg-slate-900">
        <div className="flex items-center gap-3">
          <span className="font-semibold text-sm">会议决策驾驶舱</span>
          <button
            onClick={() => (isRecording ? stopCapture() : startCapture())}
            className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs bg-rose-500/20 text-rose-200 border border-rose-500/40"
          >
            <Radio className="w-3.5 h-3.5" />
            <span>{isRecording ? '停止双轨内录' : '开始双轨内录'}</span>
          </button>
          <button
            onClick={() => togglePrivacy(privacyMode === 'disabled')}
            className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{privacyMode === 'disabled' ? '防录屏已关闭' : '防录屏保护已开启'}</span>
          </button>
        </div>

        <button
          onClick={() => setXfileOpen((v) => !v)}
          className="flex items-center gap-1.5 px-3 py-1 rounded-md text-xs bg-indigo-500/20 text-indigo-200 border border-indigo-400/40"
        >
          <Fingerprint className="w-3.5 h-3.5" />
          <span>人物 X 档案</span>
        </button>
      </header>

      <main className="flex-1 flex flex-col lg:flex-row min-h-0">
        <aside className="w-full lg:w-80 border-r border-slate-800 p-3 flex flex-col gap-2 bg-slate-900/50">
          <h2 className="text-xs font-semibold text-slate-300">实时字幕与声纹识别</h2>
          <div className="flex-1 overflow-y-auto space-y-2">
            {transcripts.length === 0 && (
              <p className="text-xs text-slate-500">点击上方「开始双轨内录」接收 WASAPI 实时字幕流...</p>
            )}
            {transcripts.map((t) => (
              <div key={t.utteranceId} className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs">
                <div className="font-semibold text-blue-300 mb-1">
                  {t.speakerName} ({t.confidence}%)
                </div>
                <p className="text-slate-300">{t.text}</p>
              </div>
            ))}
          </div>
          {interim && (
            <div className="p-2 rounded-lg border border-dashed border-slate-700 text-xs text-slate-400 italic">
              {interim.speakerName}: {interim.text}
            </div>
          )}
        </aside>

        <section className="flex-1 p-4 flex flex-col gap-4">
          <div className="flex items-center justify-between bg-slate-900/70 p-2.5 rounded-xl border border-slate-800">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-400">总结频率：</span>
              {[60, 180, 300, 0].map((s) => (
                <button
                  key={s}
                  onClick={() => setFreqSec(s)}
                  className={`px-2.5 py-1 rounded ${freqSec === s ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400'}`}
                >
                  {s === 0 ? '仅手动' : `${s / 60}分钟`}
                </button>
              ))}
            </div>
            <button
              onClick={handleManualSummary}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>立即触发总结</span>
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-blue-950/30 border border-blue-500/30">
              <h3 className="text-xs font-semibold text-blue-200 mb-2">我方观点与讲解策略</h3>
              <p className="text-xs text-slate-300">坚守首期 180 万底线与 90 天交付边界，借力架构师观点拆解范围蔓延。</p>
            </div>
            <div className="p-3.5 rounded-xl bg-rose-950/30 border border-rose-500/30">
              <h3 className="text-xs font-semibold text-rose-200 mb-2 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>对方漏洞预警 ({detectedFlaws.length})</span>
              </h3>
              {detectedFlaws.length === 0 ? (
                <p className="text-xs text-slate-400">实时监听中，暂未检测到明显逻辑漏洞。</p>
              ) : (
                detectedFlaws.map((d) => (
                  <div key={d.utterance.utteranceId} className="text-xs text-rose-200 mb-1">
                    [{d.flaw.severity}] {d.flaw.summary}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="flex-1 p-4 rounded-xl bg-slate-900/60 border border-slate-800">
            <h3 className="text-xs font-semibold text-slate-200 mb-3">白板思维导图（已锁定节点防 AI 覆盖）</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {branches.map((br) => (
                <div key={br.id} className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 space-y-2">
                  <div className="text-xs font-semibold text-blue-300">{br.title}</div>
                  {br.nodes.map((n) => (
                    <div key={n.id} className="text-xs text-slate-300 bg-slate-900 px-2.5 py-1.5 rounded border border-slate-800">
                      {n.locked ? '🔒 ' : ''}
                      {n.text}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {xfileOpen && (
        <div className="fixed top-12 right-0 bottom-0 w-96 bg-slate-900 border-l border-slate-700 p-4 shadow-2xl">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold">人物 X 档案库</h3>
            <button onClick={() => setXfileOpen(false)} className="text-xs text-slate-400 hover:text-white">关闭</button>
          </div>
          <p className="text-xs text-slate-400">支持查看声纹质心、历史性格偏好、项目履历与人工补充备注。</p>
        </div>
      )}
    </div>
  );
};
