'use client';

import { useRef, useState } from 'react';
import { textDir } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { tagColor, tagLetters } from '@/lib/tags';
import Icon from './Icon';

const OPEN_WIDTH = 168;
const THRESHOLD = 64;

// A WhatsApp-style row: a circle with the tag's first three letters, the title on one line, then one line with the preview and the date at its end.
// Swipe in the reading direction for Done / Remind. Tap the date to change it.
export default function TaskRow({ task, uiDir, done, selected, actions, onOpen, onDate, dateLabel, dateTone, subtitle, badges, note, shared, onTag, tagLabel }) {
  const [drag, setDrag] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const gesture = useRef(null);
  const crossed = useRef(false);
  const sign = uiDir === 'rtl' ? -1 : 1;

  function onPointerDown(e) {
    if (e.target.closest('button')) return;
    gesture.current = { x: e.clientX, y: e.clientY, active: false, moved: false, tag: !!e.target.closest('.row-tag'), base: revealed ? OPEN_WIDTH : 0 };
    crossed.current = revealed;
  }
  function onPointerMove(e) {
    const g = gesture.current;
    if (!g) return;
    const mx = (e.clientX - g.x) * sign;
    const my = e.clientY - g.y;
    if (Math.abs(mx) > 6 || Math.abs(my) > 6) g.moved = true;
    if (!g.active) {
      if (Math.abs(mx) < 10 || Math.abs(mx) < Math.abs(my)) return;
      g.active = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    const next = Math.max(0, Math.min(OPEN_WIDTH + 24, g.base + mx));
    // a light tick when the swipe passes the point where the actions stay open
    const over = next > THRESHOLD;
    if (over !== crossed.current) {
      crossed.current = over;
      if (over) haptic('tick');
    }
    setDrag(next);
  }
  function onPointerUp() {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (!g.active) {
      if (revealed) setRevealed(false);
      else if (!g.moved) (g.tag && onTag ? onTag : onOpen)();
      return;
    }
    setRevealed(drag > THRESHOLD);
    setDrag(0);
  }

  const offset = gesture.current?.active ? drag : revealed ? OPEN_WIDTH : 0;

  return (
    <li className={`wa-row task-row${done ? ' is-done' : ''}${selected ? ' selected' : ''}`}>
      <div className="task-actions">
        {actions.map((a) => (
          <button
            key={a.key}
            type="button"
            className={`action ${a.tone}`}
            onClick={() => {
              setRevealed(false);
              a.onClick();
            }}
          >
            {a.label}
          </button>
        ))}
      </div>
      <div
        className="wa-front"
        style={{ transform: `translateX(${sign * offset}px)`, transition: gesture.current?.active ? 'none' : undefined }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          gesture.current = null;
          setDrag(0);
        }}
      >
        <span
          className="row-tag"
          role={onTag ? 'button' : undefined}
          tabIndex={onTag ? 0 : undefined}
          aria-label={onTag ? tagLabel : undefined}
          onKeyDown={(e) => onTag && e.key === 'Enter' && onTag()}
        >
          <span className={`avatar ${note ? 'note' : 'tag'}`} style={note ? undefined : { '--tag': done || !task.category ? '#6b7780' : tagColor(task.category) }} aria-hidden="true">
            {tagLetters(task.category) || <Icon name={note ? 'note' : done ? 'check' : 'tag'} size={22} />}
          </span>
        </span>
        <div className="wa-main">
          <div className="wa-line">
            {shared && (
              <span className="shared-badge" title="shared">
                <Icon name="users" size={15} />
              </span>
            )}
            <span className="wa-title" dir={textDir(task.title)}>
              {task.title}
            </span>
          </div>
          <div className="wa-line">
            <span className="wa-sub" dir={textDir(subtitle)}>
              {subtitle}
            </span>
            <span className="wa-badges">{badges}</span>
            {onDate ? (
              <button type="button" className={`wa-date ${dateTone || ''}`} onClick={onDate}>
                {dateLabel || <Icon name="calendar" size={17} />}
              </button>
            ) : (
              dateLabel && <span className={`wa-date ${dateTone || ''}`}>{dateLabel}</span>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}
