import React, { useState } from 'react';
import { speakerById, type Speaker } from '../core/speakerRegistry';
import type { TodoItem } from './data';
import { Icon } from './icons';

interface TodoPanelProps {
  todos: TodoItem[];
  registry: Record<string, Speaker>;
  order: string[];
  onToggle: (id: string) => void;
  onAdd: (text: string) => void;
}

export const TodoPanel: React.FC<TodoPanelProps> = ({ todos, registry, order, onToggle, onAdd }) => {
  const [draft, setDraft] = useState('');
  const done = todos.filter((t) => t.done).length;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = draft.trim();
    if (!v) return;
    onAdd(v);
    setDraft('');
  };

  return (
    <article className="side-card todoCard" aria-labelledby="todoTitle">
      <div className="cardHead">
        <h3 id="todoTitle">待办事项</h3>
        <span className="chip chip-mint" id="todoCount">
          {done}/{todos.length} 已完成
        </span>
      </div>
      <ul className="todoList" id="todoList">
        {todos.length === 0 && (
          <li className="todoEmpty" id="todoEmpty">
            暂无待办 · 会议开始后自动提取
          </li>
        )}
        {todos.map((t) => {
          const sp = speakerById(registry, order, t.who);
          return (
            <li
              key={t.id}
              className={`todo${t.done ? ' is-done' : ''}`}
              data-todo-id={t.id}
            >
              <label>
                <input
                  type="checkbox"
                  className="todo-cb"
                  checked={t.done}
                  onChange={() => onToggle(t.id)}
                />
                <span className="box" aria-hidden="true">
                  <Icon name="check" />
                </span>
                <span className="todo-tx">
                  <b>{t.text}</b>
                  <small>{t.owner}</small>
                </span>
                <span className={`av ${sp.avCls}`}>{sp.av}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <form className="todoForm" id="todoForm" onSubmit={submit}>
        <input
          id="todoInput"
          type="text"
          placeholder="添加待办，回车保存…"
          maxLength={60}
          autoComplete="off"
          aria-label="新增待办"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" aria-label="添加待办">
          <Icon name="send" />
        </button>
      </form>
    </article>
  );
};
