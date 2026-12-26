import { useMemo, useState } from "react";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function JobCalendarView({ apps, reminders, onOpenApp }) {
  const today = new Date();
  const [cursor, setCursor] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const [showDeadlines, setShowDeadlines] = useState(true);
  const [showReminders, setShowReminders] = useState(true);

  const monthLabel = new Date(cursor.year, cursor.month, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  const eventsByDay = useMemo(() => {
    const map = {};
    const add = (key, evt) => {
      if (!map[key]) map[key] = [];
      map[key].push(evt);
    };

    if (showDeadlines) {
      for (const app of apps) {
        if (app.deadline && /^\d{4}-\d{2}-\d{2}/.test(app.deadline)) {
          const dayKey = app.deadline.slice(0, 10);
          add(dayKey, {
            id: `dl-${app.id}`,
            type: "deadline",
            label: `Deadline: ${app.company}`,
            title: `${app.company} — ${app.role} (${app.status})`,
            appId: app.id,
            done: ["Selected", "Rejected", "Withdrawn"].includes(app.status),
          });
        }
      }
    }

    if (showReminders) {
      for (const rem of reminders) {
        if (!rem.reminder_at) continue;
        const dt = new Date(rem.reminder_at);
        if (Number.isNaN(dt.getTime())) continue;
        const pad = (n) => String(n).padStart(2, "0");
        const dayKey = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
        add(dayKey, {
          id: `rem-${rem.id}`,
          type: "reminder",
          label: `${rem.title} (${rem.company})`,
          title: `${rem.title} — ${rem.company} (${rem.role})`,
          appId: rem.application_id,
          done: Boolean(rem.is_completed),
        });
      }
    }

    return map;
  }, [apps, reminders, showDeadlines, showReminders]);

  const cells = useMemo(() => {
    const first = new Date(cursor.year, cursor.month, 1);
    const startWeekday = first.getDay();
    const startDate = new Date(cursor.year, cursor.month, 1 - startWeekday);
    const pad = (n) => String(n).padStart(2, "0");
    const todayKey = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

    return Array.from({ length: 42 }, (_, idx) => {
      const dt = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + idx);
      const key = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
      return {
        key,
        day: dt.getDate(),
        inMonth: dt.getMonth() === cursor.month,
        isToday: key === todayKey,
        events: eventsByDay[key] || [],
      };
    });
  }, [cursor, eventsByDay, today]);

  const goPrev = () => {
    setCursor((prev) =>
      prev.month === 0 ? { year: prev.year - 1, month: 11 } : { year: prev.year, month: prev.month - 1 }
    );
  };

  const goNext = () => {
    setCursor((prev) =>
      prev.month === 11 ? { year: prev.year + 1, month: 0 } : { year: prev.year, month: prev.month + 1 }
    );
  };

  const goToday = () => {
    const now = new Date();
    setCursor({ year: now.getFullYear(), month: now.getMonth() });
  };

  return (
    <div>
      <div className="jt-calendar-head">
        <div className="actions-inline">
          <button type="button" className="btn btn-secondary btn-sm" onClick={goPrev}>
            &larr; Prev
          </button>
          <strong style={{ minWidth: "150px", textAlign: "center" }}>{monthLabel}</strong>
          <button type="button" className="btn btn-secondary btn-sm" onClick={goNext}>
            Next &rarr;
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={goToday}>
            Today
          </button>
        </div>

        <div className="actions-inline" style={{ fontSize: "0.84rem" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={showDeadlines}
              onChange={(e) => setShowDeadlines(e.target.checked)}
            />
            Deadlines
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={showReminders}
              onChange={(e) => setShowReminders(e.target.checked)}
            />
            Reminders
          </label>
        </div>
      </div>

      <div className="jt-calendar-grid">
        {WEEKDAYS.map((wd) => (
          <div key={wd} className="jt-cal-weekday">{wd}</div>
        ))}
        {cells.map((cell) => (
          <div
            key={cell.key}
            className={`jt-cal-day${cell.inMonth ? "" : " is-other-month"}${cell.isToday ? " is-today" : ""}`}
          >
            <div className="jt-cal-day-num">{cell.day}</div>
            {cell.events.slice(0, 3).map((evt) => (
              <button
                key={evt.id}
                type="button"
                title={evt.title}
                className={`jt-cal-event ${evt.type}${evt.done ? " done" : ""}`}
                onClick={() => onOpenApp(evt.appId)}
              >
                {evt.label}
              </button>
            ))}
            {cell.events.length > 3 && (
              <span className="hint" style={{ fontSize: "0.7rem" }}>
                +{cell.events.length - 3} more
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
