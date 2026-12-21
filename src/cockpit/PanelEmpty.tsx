import React from 'react';
import { Icon } from './icons';

interface PanelEmptyProps {
  icon: string;
  title?: string;
  sub?: string;
}

/**
 * 演示数据未加载时，静态演示面板（立论策略 / 关键洞察 / 共识脑图 / 观点立场）的占位态。
 * 示例数据统一收进顶栏「演示」按钮，点击后才渲染。
 */
export const PanelEmpty: React.FC<PanelEmptyProps> = ({
  icon,
  title = '暂无本场数据',
  sub = '点击顶部「演示」加载示例数据；新建会议后，本面板会随本场发言实时更新',
}) => (
  <div className="panelEmpty" role="status">
    <span className="panelEmptyIco">
      <Icon name={icon} />
    </span>
    <b>{title}</b>
    <small>{sub}</small>
  </div>
);
