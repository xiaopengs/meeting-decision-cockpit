import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  XFILE_RELATIONS,
  XFILE_TONES,
  normalizeXFileInput,
  validateXFileInput,
  xfileAvatarChar,
  xfileVoiceLabel,
  type XFileFieldErrors,
  type XFileInput,
  type XFileProfile,
} from '../core/xfileProfiles';
import { Icon } from './icons';

export interface BindTarget {
  id: string;
  name: string;
}

interface XFileDrawerProps {
  profiles: XFileProfile[];
  /** 绑定模式：为某个「未知发言人」选择 / 新建档案并录入本场声纹 */
  bindTarget?: BindTarget | null;
  /** 打开时默认选中的档案 id，或 'new' */
  initialSelect?: string | 'new' | null;
  onClose: () => void;
  /** 保存（新建或更新）；id 为 null 表示新建；bindCluster 非空表示新建并绑定未知发言人。返回保存后的档案 */
  onSave: (input: XFileInput, id: string | null, bindCluster: string | null) => XFileProfile | null;
  onDelete: (id: string) => void;
  /** 为已有档案录入 / 重新采样声纹（父组件 2.4s 后落库） */
  onEnroll: (id: string) => void;
  /** 把某个未知发言人的声纹绑定到已有档案 */
  onBind: (profileId: string, clusterId: string) => void;
}

interface Draft {
  name: string;
  relation: string;
  role: string;
  org: string;
  background: string;
  personality: string;
  viewpoints: string;
}

const emptyDraft = (): Draft => ({
  name: '',
  relation: '客户方',
  role: '',
  org: '',
  background: '',
  personality: '',
  viewpoints: '',
});

const draftFrom = (p: XFileProfile | null | undefined): Draft => {
  if (!p) return emptyDraft();
  return {
    name: p.name,
    relation: p.relation,
    role: p.role,
    org: p.org,
    background: p.background,
    personality: p.personality.join('、'),
    viewpoints: p.viewpoints.join('\n'),
  };
};

const ENROLL_MS = 2400;

/**
 * 人物 X 档案抽屉：左侧档案列表，右侧档案编辑（身份背景 / 性格 / 观点主张 / 声纹）。
 * 绑定模式（从「未知发言人」进入）下，选择已有档案绑定或新建档案并绑定，绑定即录入本场声纹。
 */
export const XFileDrawer: React.FC<XFileDrawerProps> = ({
  profiles,
  bindTarget,
  initialSelect,
  onClose,
  onSave,
  onDelete,
  onEnroll,
  onBind,
}) => {
  const [sel, setSel] = useState<string | 'new'>(() => {
    if (initialSelect) return initialSelect;
    if (profiles.length === 0) return 'new';
    return profiles[0].id;
  });
  const [draft, setDraft] = useState<Draft>(() => {
    const p = profiles.find((x) => x.id === (initialSelect || profiles[0]?.id));
    return draftFrom(p);
  });
  const [errors, setErrors] = useState<XFileFieldErrors>({});
  const [sampling, setSampling] = useState(false);
  const [dirty, setDirty] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);
  const closeRef = useRef<HTMLButtonElement>(null);
  const aliveRef = useRef(true);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const current = useMemo(() => (sel === 'new' ? null : profiles.find((p) => p.id === sel) || null), [profiles, sel]);

  /* 关闭时清理计时器；Esc 关闭 */
  useEffect(() => {
    aliveRef.current = true;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      aliveRef.current = false;
      window.clearTimeout(timerRef.current);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  /* 档案被删除后，选中项回退到第一份或新建 */
  useEffect(() => {
    if (sel !== 'new' && !profiles.some((p) => p.id === sel)) {
      const next = profiles[0];
      setSel(next ? next.id : 'new');
      setDraft(draftFrom(next));
      setErrors({});
      setDirty(false);
    }
  }, [profiles, sel]);

  const pick = (id: string | 'new') => {
    setSel(id);
    setDraft(draftFrom(id === 'new' ? null : profiles.find((p) => p.id === id)));
    setErrors({});
    setDirty(false);
    setSampling(false);
    window.clearTimeout(timerRef.current);
  };

  const setField = (key: keyof Draft, value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setDirty(true);
    if (errors[key as keyof XFileFieldErrors]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const save = () => {
    const errs = validateXFileInput(draft);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const bindCluster = bindTarget && sel === 'new' ? bindTarget.id : null;
    const saved = onSave(normalizeXFileInput(draft), sel === 'new' ? null : sel, bindCluster);
    if (saved) {
      setSel(saved.id);
      setDraft(draftFrom(saved));
      setDirty(false);
    }
  };

  const enroll = () => {
    if (sel === 'new' || sampling) return;
    setSampling(true);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      if (!aliveRef.current) return;
      onEnroll(sel);
      setSampling(false);
    }, ENROLL_MS);
  };

  const bindExisting = (id: string) => {
    if (!bindTarget) return;
    onBind(id, bindTarget.id);
  };

  const isNew = sel === 'new';
  const voiceState = sampling ? 'is-sampling' : current && current.voice && current.voice.enrolled ? 'is-bound' : '';
  const saveLabel = bindTarget && isNew ? '保存并绑定' : '保存档案';

  return (
    <div className="settings xfOverlay" id="xfileDrawer" role="presentation">
      <div className="settingsScrim" onClick={onClose}></div>
      <aside className="settingsPanel xfPanel" id="xfilePanel" role="dialog" aria-modal="true" aria-labelledby="xfTitle">
        <header className="settingsHead">
          <div className="settingsHeadMain">
            <span className="settingsIco">
              <Icon name="users" />
            </span>
            <div>
              <small>人物 X 档案 · X-FILE</small>
              <h2 id="xfTitle">人物档案与声纹库</h2>
            </div>
          </div>
          <button className="icon-btn" id="closeXfiles" ref={closeRef} type="button" aria-label="关闭 X 档案" onClick={onClose}>
            <Icon name="x" />
          </button>
        </header>

        <div className="xfBody">
          <aside className="xfSide" aria-label="档案列表">
            <div className="xfSideHead">
              <span id="xfCount">{profiles.length} 份档案</span>
              <button className="btn-ghost xfNewBtn" id="xfNewBtn" type="button" onClick={() => pick('new')}>
                <Icon name="plus" />
                <span>新建档案</span>
              </button>
            </div>
            <div className="xfList" id="xfList" role="list">
              {profiles.length === 0 && (
                <div className="xfEmpty" id="xfEmpty">
                  <b>还没有人物档案</b>
                  <small>会议不会预设发言人：系统按这里的声纹自动识别说话人；未匹配的声音显示为「未知发言人」，可在实时字幕里点击建档。</small>
                </div>
              )}
              {profiles.map((p) => {
                const tone = XFILE_TONES[(Number(p.tone) || 0) % 6];
                const enrolled = !!(p.voice && p.voice.enrolled);
                return (
                  <div key={p.id} className={`xfRow${sel === p.id ? ' is-sel' : ''}`} data-xf-id={p.id} role="listitem">
                    <button
                      type="button"
                      className="xfRowMain"
                      data-pick={p.id}
                      aria-pressed={sel === p.id}
                      onClick={() => pick(p.id)}
                    >
                      <span className={`av ${tone.avCls}`}>{xfileAvatarChar(p.name)}</span>
                      <span className="xfRowTx">
                        <b>{p.name}</b>
                        <small>{p.role || p.relation}</small>
                        <em className={enrolled ? 'is-on' : ''}>
                          {enrolled ? `声纹 ${p.voice!.conf} · ${p.voice!.samples} 段` : '未录入声纹'}
                        </em>
                      </span>
                    </button>
                    {bindTarget && (
                      <button
                        type="button"
                        className="xfBindBtn"
                        data-bind-profile={p.id}
                        title={`把「${bindTarget.name}」的声纹绑定到 ${p.name}`}
                        onClick={() => bindExisting(p.id)}
                      >
                        绑定
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>

          <div className="xfMain" id="xfEditor">
            {bindTarget && (
              <div className="xfBindBanner" id="xfBindBanner" role="status">
                <Icon name="mic" />
                <div>
                  <b>
                    正在为「{bindTarget.name}」绑定 X 档案
                  </b>
                  <small>
                    选择左侧已有档案点「绑定」，或新建档案后点「保存并绑定」：绑定会为档案录入本场声纹，并立即在所有面板显示实名。
                  </small>
                </div>
              </div>
            )}

            <div className="xfForm" id="xfForm">
              <div className="setTitle">
                <h3 id="xfFormTitle">{isNew ? '新建人物档案' : `编辑档案 · ${current ? current.name : ''}`}</h3>
                <span id="xfFormSub">{isNew ? 'NEW PROFILE' : '可编辑身份背景 / 性格 / 观点主张'}</span>
              </div>

              <div className="fieldGrid">
                <div className={`field${errors.name ? ' has-err' : ''}`} data-field="name">
                  <span>
                    姓名 <em>必填 · 2–20 字</em>
                  </span>
                  <input
                    id="xfName"
                    type="text"
                    maxLength={20}
                    placeholder="如：王蕾"
                    autoComplete="off"
                    value={draft.name}
                    onChange={(e) => setField('name', e.target.value)}
                  />
                  {errors.name && <small className="err">{errors.name}</small>}
                </div>
                <div className={`field${errors.relation ? ' has-err' : ''}`} data-field="relation">
                  <span>
                    人物关系 <em>决定头像配色与阵营</em>
                  </span>
                  <div className="xfRel" id="xfRelation" role="radiogroup" aria-label="人物关系">
                    {XFILE_RELATIONS.map((rel) => (
                      <button
                        key={rel}
                        type="button"
                        role="radio"
                        aria-checked={draft.relation === rel}
                        data-relation={rel}
                        className={draft.relation === rel ? 'is-on' : ''}
                        onClick={() => setField('relation', rel)}
                      >
                        {rel}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field" data-field="role">
                  <span>
                    职务 / 角色 <em>选填</em>
                  </span>
                  <input
                    id="xfRole"
                    type="text"
                    maxLength={30}
                    placeholder="如：客户方 · 决策人"
                    autoComplete="off"
                    value={draft.role}
                    onChange={(e) => setField('role', e.target.value)}
                  />
                </div>
                <div className="field" data-field="org">
                  <span>
                    单位 / 部门 <em>选填</em>
                  </span>
                  <input
                    id="xfOrg"
                    type="text"
                    maxLength={30}
                    placeholder="如：华辰制造"
                    autoComplete="off"
                    value={draft.org}
                    onChange={(e) => setField('org', e.target.value)}
                  />
                </div>
                <div className="field wide" data-field="background">
                  <span>
                    身份背景 <em>TA 是谁、负责什么、最在意什么</em>
                  </span>
                  <textarea
                    id="xfBackground"
                    rows={3}
                    maxLength={300}
                    placeholder="如：华辰制造信息化分管副总，本轮采购的最终决策人，对上线时间极其敏感。"
                    value={draft.background}
                    onChange={(e) => setField('background', e.target.value)}
                  />
                </div>
                <div className="field wide" data-field="personality">
                  <span>
                    性格 <em>用顿号或逗号分隔标签</em>
                  </span>
                  <input
                    id="xfPersonality"
                    type="text"
                    placeholder="如：结果导向、时间敏感、强势压价"
                    autoComplete="off"
                    value={draft.personality}
                    onChange={(e) => setField('personality', e.target.value)}
                  />
                </div>
                <div className="field wide" data-field="viewpoints">
                  <span>
                    观点主张 <em>每行一条</em>
                  </span>
                  <textarea
                    id="xfViewpoints"
                    rows={3}
                    placeholder={'如：\n9 月底核心报表必须上线\n按总价比价，竞品 140 万全包'}
                    value={draft.viewpoints}
                    onChange={(e) => setField('viewpoints', e.target.value)}
                  />
                </div>
              </div>

              <div className={`voiceBox xfVoice ${voiceState}`} id="voiceBox">
                <div className="voiceIdle">
                  <div className="voiceMeta">
                    <b id="xfVoiceStatus">{isNew ? '未录入声纹' : xfileVoiceLabel(current)}</b>
                    <small id="xfVoiceMeta">
                      声纹用于会议中自动识别该人物；未匹配的声音会显示为「未知发言人」，在字幕里点击建档即可绑定。
                    </small>
                  </div>
                  <button
                    className="btn-ghost"
                    id="xfEnroll"
                    type="button"
                    disabled={isNew || sampling}
                    onClick={enroll}
                  >
                    <Icon name="mic" />
                    <span>
                      {sampling
                        ? '声纹采样中…'
                        : current && current.voice && current.voice.enrolled
                          ? '重新采样'
                          : '录入声纹'}
                    </span>
                  </button>
                </div>
                <div className="voiceSampling" aria-hidden="true">
                  <div className="bars">
                    <i></i>
                    <i></i>
                    <i></i>
                    <i></i>
                    <i></i>
                    <i></i>
                    <i></i>
                  </div>
                  <div className="voiceMeta">
                    <b>声纹采样中…</b>
                    <small>请让 TA 持续说话 3 秒</small>
                  </div>
                </div>
              </div>
            </div>

            <footer className="xfFoot">
              {isNew ? (
                <span className="xfFootHint">{dirty ? '未保存' : '填写后保存档案'}</span>
              ) : (
                <button className="btn-text xfDel" id="xfDelete" type="button" onClick={() => onDelete(sel)}>
                  删除档案
                </button>
              )}
              <button className="btn-primary" id="xfSave" type="button" onClick={save}>
                {saveLabel}
                <Icon name="check" />
              </button>
            </footer>
          </div>
        </div>
      </aside>
    </div>
  );
};
