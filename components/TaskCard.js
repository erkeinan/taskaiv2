'use client';

import { textDir } from '@/lib/i18n';
import { tagColor } from '@/lib/tags';
import Icon from './Icon';

// The fuller task card used in Inbox and Follow: tag, title, description, date, progress.
export default function TaskCard({ t, task, dateLabel, dateTone, index = 0, shared, selected, onOpen, onDone, onDate, onRemind }) {
  const color = tagColor(task.category || task.title);
  const description = task.preview && task.preview !== task.title ? task.preview : '';
  const progress = task.steps_total ? Math.round((task.steps_done / task.steps_total) * 100) : 0;
  return (
    <li className={`tcard${selected ? ' selected' : ''}`} style={{ '--tag': color, animationDelay: `${Math.min(index, 8) * 45}ms` }}>
      <button type="button" className="tcard-main" onClick={onOpen}>
        <span className="tcard-top">
          <span className="tcard-tag" dir={textDir(task.category || t.noTag)}>
            {task.category || t.noTag}
          </span>
          {task.priority > 0 && <span className={`prio-dot p${task.priority}`} />}
          {task.recurrence && <Icon name="repeat" size={15} />}
          {shared && <Icon name="users" size={15} />}
          {task.needs_answer && <span className="dot-badge">?</span>}
        </span>
        <strong className="tcard-title" dir={textDir(task.title)}>
          {task.title}
        </strong>
        {description && (
          <span className="tcard-desc" dir={textDir(description)}>
            {description}
          </span>
        )}
        {task.steps_total > 0 && (
          <span className="tcard-steps">
            <span className="tcard-bar">
              <span style={{ width: `${progress}%` }} />
            </span>
            {task.steps_done}/{task.steps_total}
          </span>
        )}
        {task.assignee_name && (
          <span className="tcard-person">
            <Icon name="user" size={15} /> <span dir={textDir(task.assignee_name)}>{task.assignee_name}</span>
          </span>
        )}
      </button>
      <div className="tcard-foot">
        <button type="button" className={`tcard-date ${dateTone || ''}`} onClick={onDate}>
          <Icon name="calendar" size={16} /> {dateLabel || t.dates}
        </button>
        <button type="button" className="tcard-ico" aria-label={t.remind} title={t.remind} onClick={onRemind}>
          <Icon name="bell" size={19} />
        </button>
        <button type="button" className="tcard-done" aria-label={`${t.done}: ${task.title}`} onClick={onDone}>
          <Icon name="check" size={17} strokeWidth={2.6} /> {t.done}
        </button>
      </div>
    </li>
  );
}
