import React, { useState } from 'react';
import type { TodoItem } from './data';
import { Icon } from './icons';

interface TodoPanelProps {
  active: boolean;
  todos: TodoItem[];
  pulseId: string | null;
  q: string;
  onToggle: (id: string) => void;
  onAdd: (text: string) => void;
}

export const TodoPanel: React.FC<TodoPanelProps> = ({ active, todos, pulseId, q, onToggle, onAdd }) => {
  const [value, setValue] = useState('');
  const done = todos.filter((t) => t.done).length;

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = value.trim();
    if (!v) return;
    onAdd(v);
    setValue('');
  };

  return (
    <div className={`panel${active ? ' is-active' : ''}`} data-panel="todo" role="tabpanel">
      <div className="todoCard">
        <header className="colHead">
          <h2>待办与责任人</h2>
          <span className="chip chip-mint" id="todoCount">
            {done}/{todos.length} 已完成
          </span>
        </header>
        <ul className="todoList" id="todoList">
          {todos.map((item) => {
            const hit = !q || [item.text, item.owner].join(' ').toLowerCase().includes(q);
            return (
              <li
                key={item.id}
                data-todo-id={item.id}
                className={`todo searchable${item.done ? ' is-done' : ''}${hit ? '' : ' is-hidden'}${
                  pulseId === item.id ? ' is-pulse' : ''
                }`}
              >
                <label>
                  <input
                    type="checkbox"
                    className="todo-cb"
                    checked={item.done}
                    onChange={() => onToggle(item.id)}
                  />
                  <span className="box" aria-hidden="true">
                    <Icon name="check" />
                  </span>
                  <span className="todo-tx">
                    <b>{item.text}</b>
                    <small>{item.owner}</small>
                  </span>
                  <span className={`av av-${item.av}`}>{item.avText}</span>
                </label>
              </li>
            );
          })}
        </ul>
        <form className="todoForm" id="todoForm" onSubmit={submit}>
          <input
            id="todoInput"
            type="text"
            placeholder="输入新待办，按 Enter 添加…"
            maxLength={60}
            autoComplete="off"
            aria-label="新增待办"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <button type="submit" aria-label="添加待办">
            <Icon name="send" />
          </button>
        </form>
      </div>
    </div>
  );
};
