import React from 'react';

const SYMBOLS: Record<string, React.ReactNode> = {
  search: (<><circle cx="11" cy="11" r="7" /><path d="M20.2 20.2l-3.6-3.6" /></>),
  bell: (<><path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7.5-2.5 7.5h17S18 15 18 9z" /><path d="M10 20a2.2 2.2 0 0 0 4 0" /></>),
  mic: (<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" /><path d="M12 18v3" /></>),
  'mic-off': (<><path d="M9 9v2a3 3 0 0 0 5.2 2M15 11V6a3 3 0 0 0-5.5-1.7" /><path d="M5.5 11.5a6.5 6.5 0 0 0 10.4 5.2M18.5 11.5c0 1-.2 2-.6 2.8" /><path d="M12 18v3M4 4l16 16" /></>),
  play: (<path d="M8 5.4v13.2L19 12 8 5.4z" />),
  pause: (<><rect x="7" y="5" width="3.6" height="14" rx="1.3" /><rect x="13.4" y="5" width="3.6" height="14" rx="1.3" /></>),
  clock: (<><circle cx="12" cy="12" r="8.2" /><path d="M12 7.5V12l3 2" /></>),
  wave: (<path d="M4 10.5v3M8 7.5v9M12 4.5v15M16 8v8M20 10.5v3" />),
  shield: (<><path d="M12 3l7 2.8v5.7c0 4.4-2.8 7.4-7 9.1-4.2-1.7-7-4.7-7-9.1V5.8L12 3z" /><path d="M9 11.8l2.1 2.1 3.9-4" /></>),
  lock: (<><rect x="5.5" y="10.8" width="13" height="9" rx="2.6" /><path d="M8.5 10.8V8a3.5 3.5 0 0 1 7 0v2.8" /></>),
  copy: (<><rect x="9" y="9" width="11" height="11" rx="2.6" /><path d="M5 15V7.4A2.4 2.4 0 0 1 7.4 5H15" /></>),
  check: (<path d="M5 12.6l4.4 4.4L19 7.4" />),
  plus: (<path d="M12 5v14M5 12h14" />),
  'chev-r': (<path d="M9.5 6l6 6-6 6" />),
  'arrow-ur': (<path d="M7 17L17 7M9.5 7H17v7.5" />),
  x: (<path d="M6 6l12 12M18 6L6 18" />),
  camera: (<><path d="M4 8.5h3.2L8.6 6.5h6.8l1.4 2H20V19H4z" /><circle cx="12" cy="13.5" r="3" /></>),
  send: (<path d="M3.5 11.2L20 4.5l-5.4 15-3.4-6-7.7-2.3z" />),
  refresh: (<><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" /><path d="M19.5 4.5V8H16" /></>),
  home: (<><path d="M4 11.2L12 4.5l8 6.7" /><path d="M6 9.8V19.5h12V9.8" /></>),
  activity: (<path d="M3 12h3.5l2.5-7 4 14 2.5-7H21" />),
  nodes: (<><circle cx="6" cy="7" r="2.4" /><circle cx="18" cy="6" r="2.4" /><circle cx="9" cy="18" r="2.4" /><path d="M8.1 8.3l7.8-1.6M7.6 9.2l1.2 6.5M16.7 7.9l-5.9 8.1" /></>),
  table: (<><rect x="3.5" y="5" width="17" height="14" rx="2.6" /><path d="M3.5 10h17M9.5 10v9" /></>),
  users: (<><circle cx="9" cy="8.2" r="3" /><path d="M3.2 19.5c.4-3 2.8-5 5.8-5s5.4 2 5.8 5" /><path d="M15.6 5.6a3 3 0 0 1 0 5.4M17.2 14.8c1.9.6 3.2 2.4 3.5 4.7" /></>),
  sliders: (<><path d="M4 7.5h9M17 7.5h3M4 16.5h3M11 16.5h9" /><circle cx="15" cy="7.5" r="2" /><circle cx="9" cy="16.5" r="2" /></>),
  cloud: (<path d="M7.2 18.5h9.6a4 4 0 0 0 .7-7.94A5.6 5.6 0 0 0 6.6 9.7 4.45 4.45 0 0 0 7.2 18.5z" />),
  target: (<><circle cx="12" cy="12" r="8.2" /><circle cx="12" cy="12" r="3.4" /><path d="M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3" /></>),
  bulb: (<><path d="M12 3.2a5.8 5.8 0 0 0-3.4 10.5c.6.45.9 1.1.9 1.8v.3h5v-.3c0-.7.3-1.35.9-1.8A5.8 5.8 0 0 0 12 3.2z" /><path d="M9.8 18.6h4.4M10.6 21h2.8" /></>),
  cube: (<><path d="M12 3.2l8 4.4v8.8l-8 4.4-8-4.4V7.6l8-4.4z" /><path d="M12 12l8-4.4M12 12v8.8M12 12L4 7.6" /></>),
  history: (<><path d="M4 12a8 8 0 1 0 2.3-5.6L4 8.7" /><path d="M4 4.6v4.2h4.2" /><path d="M12 7.8V12l2.9 1.8" /></>),
  snow: (<><path d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2L3.8 16.8" /><path d="M12 5.6L9.8 3.4M12 5.6l2.2-2.2M12 18.4l-2.2 2.2M12 18.4l2.2 2.2M5.9 9.3l-2.9.4M5.9 9.3l-.5-2.9M18.1 14.7l2.9-.4M18.1 14.7l.5 2.9M18.1 9.3l2.9.4M18.1 9.3l.5-2.9M5.9 14.7l-2.9-.4M5.9 14.7l-.5 2.9" /></>),
  sun: (<><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6" /></>),
};

const FILL_ICONS = new Set(['play', 'pause', 'send']);

export function IconSprite() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" style={{ display: 'none' }} aria-hidden="true">
      {Object.keys(SYMBOLS).map((key) => (
        <symbol key={key} id={`i-${key}`} viewBox="0 0 24 24">
          {SYMBOLS[key]}
        </symbol>
      ))}
    </svg>
  );
}

export function Icon({ name, fill }: { name: string; fill?: boolean }) {
  const filled = fill ?? FILL_ICONS.has(name);
  return (
    <svg className={filled ? 'ic ic--fill' : 'ic'}>
      <use href={`#i-${name}`} />
    </svg>
  );
}
