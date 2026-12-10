'use client';

import { localeOf } from '@/lib/i18n';
import Icon from './Icon';
import TaskCard from './TaskCard';

// Inbox: a greeting, the day at a glance, then what is overdue and what is for today.
export default function Home({ t, lang, name, now, overdue, today, doneToday, cardProps, onAll, onAssistant }) {
  const d = new Date(now);
  const hour = d.getHours();
  const part = hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 19 ? 'afternoon' : 'night';
  const first = (name || '').trim().split(/\s+/)[0];
  const who = first ? first.charAt(0).toUpperCase() + first.slice(1) : '';
  const left = overdue.length + today.length;
  const total = left + doneToday;
  const ratio = total ? doneToday / total : 1;
  const ring = 2 * Math.PI * 25;
  const date = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  return (
    <div className="home">
      <section className={`hero ${part}`}>
        <span className="hero-sky" aria-hidden="true" />
        <div className="hero-text">
          <small>{date.charAt(0).toUpperCase() + date.slice(1)}</small>
          <h1 dir="auto">{who ? `${t[`greet_${part}`]}, ${who}` : t[`greet_${part}`]}</h1>
          <p>{left ? t.homeToday : t.homeClear}</p>
          <div className="hero-stats">
            {overdue.length > 0 && (
              <span className="late">
                {t.fOverdue} <b>{overdue.length}</b>
              </span>
            )}
            <span>
              {t.forToday} <b>{today.length}</b>
            </span>
          </div>
        </div>
        <div className="hero-ring" role="img" aria-label={`${doneToday}/${total} ${t.fDone}`}>
          <svg viewBox="0 0 60 60" aria-hidden="true">
            <circle cx="30" cy="30" r="25" />
            <circle className="val" cx="30" cy="30" r="25" strokeDasharray={`${ring * ratio} ${ring}`} />
          </svg>
          {total ? (
            <span>
              {doneToday}/{total}
            </span>
          ) : (
            <span>
              <Icon name="check" size={24} strokeWidth={2.4} />
            </span>
          )}
        </div>
      </section>

      <button type="button" className="home-ask" onClick={onAssistant}>
        <Icon name="sparkle" size={20} /> <span>{t.assistantSub}</span>
      </button>

      {[
        ['late', t.fOverdue, overdue],
        ['today', t.forToday, today],
      ].map(
        ([key, label, list]) =>
          list.length > 0 && (
            <section key={key}>
              <h2 className={`home-h ${key}`}>
                {label} <span>{list.length}</span>
              </h2>
              <ul className="tcards">
                {list.map((task, i) => (
                  <TaskCard key={task.id} t={t} index={i + (key === 'today' ? overdue.length : 0)} {...cardProps(task)} />
                ))}
              </ul>
            </section>
          ),
      )}
      {left === 0 && (
        <button type="button" className="sheet-btn home-all" onClick={onAll}>
          {t.seeAll}
        </button>
      )}
    </div>
  );
}
