import { useEffect, useMemo, useRef, useState } from "react";
import "./App.css";
import { TRANSLATIONS } from "./i18n";
import ProjectsView from "./ProjectsView";
import { getDescendantIds } from "./projectUtils";
import { getProjectOptions, parseDateFromText, parseTaskWithAI } from "./taskParser";

const STORAGE_KEY = "planease_tasks";
const NOTIFIED_KEY = "planease_notified_tasks";
const FEEDBACK_KEY = "planease_feedback";
const FOCUS_SESSION_KEY = "planease_focus_session";
const LANG_KEY = "planease_lang";
const OWNER_EMAIL = "quynhchipt.ftu@gmail.com";

const TASK_TYPE_KEYS = [
  "deadline",
  "study",
  "appointment",
  "household",
  "personal",
  "work",
  "health",
  "finance",
  "social",
  "project",
  "custom",
];

const TYPE_COLORS = {
  deadline: "#d93025",
  study: "#3f51b5",
  appointment: "#7c3aed",
  household: "#e67c22",
  personal: "#039be5",
  work: "#0f766e",
  health: "#0b8043",
  finance: "#ca8a04",
  social: "#d81b60",
  project: "#4f46e5",
  custom: "#334155",
};

const REMIND_VALUES = [0, 5, 10, 15, 30, 60, 1440];
const HOUR_ROW_HEIGHT = 52;
const HOURS_24 = Array.from({ length: 24 }, (_, idx) => idx);

function stripVietnamese(text = "") {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function pad2(number) {
  return String(number).padStart(2, "0");
}

function formatDateLocal(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function parseDateLocal(value) {
  const [year, month, day] = String(value || formatDateLocal(new Date()))
    .split("-")
    .map(Number);
  return new Date(year, month - 1, day);
}

function addDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function addMonths(date, months) {
  const result = new Date(date);
  result.setMonth(result.getMonth() + months);
  return result;
}

function startOfWeek(date) {
  const result = new Date(date);
  const day = result.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  result.setDate(result.getDate() + diff);
  result.setHours(0, 0, 0, 0);
  return result;
}

function endOfWeek(date) {
  const result = startOfWeek(date);
  result.setDate(result.getDate() + 6);
  result.setHours(23, 59, 59, 999);
  return result;
}

function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function endOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);
}

function getISOWeekNumber(date) {
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  return Math.ceil((((target - yearStart) / 86400000) + 1) / 7);
}

function getCalendarMonthMatrix(year, monthIndex) {
  const firstDay = new Date(year, monthIndex, 1);
  const gridStart = startOfWeek(firstDay);
  return Array.from({ length: 42 }, (_, idx) => {
    const cellDate = addDays(gridStart, idx);
    return {
      dateStr: formatDateLocal(cellDate),
      dayNum: cellDate.getDate(),
      inMonth: cellDate.getMonth() === monthIndex,
    };
  });
}

function getLocalGmtLabel() {
  const offsetMin = -new Date().getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const hours = Math.floor(Math.abs(offsetMin) / 60);
  return `GMT${sign}${hours}`;
}

function formatHourLabel(hour, lang) {
  if (hour === 0) return "";
  if (lang === "en") {
    if (hour < 12) return `${hour} AM`;
    if (hour === 12) return "12 PM";
    return `${hour - 12} PM`;
  }
  return `${pad2(hour)}:00`;
}

function timeToMinutes(timeString = "08:00") {
  const [h, m] = String(timeString).split(":").map(Number);
  return (Number.isFinite(h) ? h : 8) * 60 + (Number.isFinite(m) ? m : 0);
}

function formatEventTimeRange(startTime, durationMinutes, lang) {
  const startMin = timeToMinutes(startTime);
  const endMin = Math.min(startMin + Math.max(durationMinutes, 15), 24 * 60);
  const fmt = (total) => {
    const h = Math.floor(total / 60) % 24;
    const m = total % 60;
    if (lang === "en") {
      const period = h >= 12 ? "pm" : "am";
      const h12 = h % 12 || 12;
      return m === 0 ? `${h12}${period}` : `${h12}:${pad2(m)}${period}`;
    }
    return `${pad2(h)}:${pad2(m)}`;
  };
  return `${fmt(startMin)} – ${fmt(endMin)}`;
}

function isDateBetween(dateString, startString, endString) {
  const value = parseDateLocal(dateString).getTime();
  const start = parseDateLocal(startString).getTime();
  const end = parseDateLocal(endString).getTime();
  return value >= start && value <= end;
}

function formatDisplayDate(dateString, locale = "vi-VN") {
  const date = parseDateLocal(dateString);
  return date.toLocaleDateString(locale, {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function formatShortDate(dateString, locale = "vi-VN") {
  const date = parseDateLocal(dateString);
  return date.toLocaleDateString(locale, {
    day: "2-digit",
    month: "2-digit",
  });
}

function getTaskTypeLabel(task, t) {
  if (task.type === "custom" && task.customType) return task.customType;
  return t.taskTypes[task.type] || t.taskTypes.custom;
}

function getDurationLabel(task, t) {
  return `${task.durationValue || 1} ${t.units[task.durationUnit] || t.units.hour}`;
}

function getDurationInMinutes(task) {
  const value = Number(task.durationValue || 1);

  if (task.durationUnit === "minute") return value;
  if (task.durationUnit === "day") return value * 24 * 60;

  return value * 60;
}

function formatClockFromDate(value) {
  const date = new Date(value);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function getRepeatLabel(task, t) {
  if (!task.repeatEnabled) return "";
  return `${t.taskCard.repeatPrefix} ${task.repeatEvery || 1} ${t.units[task.repeatUnit] || t.units.day}`;
}

function getTaskDateTimeValue(task) {
  const date = task.date || "9999-12-31";
  const time = task.startTime || "23:59";
  return new Date(`${date}T${time}`).getTime();
}

function sortTaskItemsByTime(items) {
  return [...items].sort((a, b) => {
    const doneDiff = Number(a.task.done) - Number(b.task.done);
    if (doneDiff !== 0) return doneDiff;

    const aValue = new Date(`${a.date || a.task.date}T${a.time || a.task.startTime || "23:59"}`).getTime();
    const bValue = new Date(`${b.date || b.task.date}T${b.time || b.task.startTime || "23:59"}`).getTime();

    return aValue - bValue;
  });
}

function normalizeStoredTask(task) {
  return {
    id: task.id || crypto.randomUUID(),
    parentId: task.parentId || null,
    isProject: Boolean(task.isProject),
    title: task.title || "Công việc chưa đặt tên",
    notes: task.notes || "",
    date: task.date || formatDateLocal(new Date()),
    endDate: task.endDate || "",
    startTime: task.startTime || "08:00",
    durationValue: Number(task.durationValue || 1),
    durationUnit: task.durationUnit || "hour",
    scheduleReminderEnabled: task.scheduleReminderEnabled !== false,
    remindBefore: Number(task.remindBefore ?? 10),
    focusReminderEnabled: task.focusReminderEnabled !== false,
    focusInterval: Number(task.focusInterval || 10),
    focusSessionMinutes: Number(task.focusSessionMinutes || 0),
    repeatEnabled: Boolean(task.repeatEnabled),
    repeatEvery: Number(task.repeatEvery || 1),
    repeatUnit: task.repeatUnit || "day",
    type: task.type || "personal",
    customType: task.customType || "",
    location: task.location || "",
    done: Boolean(task.done),
    isUrgent: Boolean(task.isUrgent),
    isImportant: Boolean(task.isImportant),
    attachments: Array.isArray(task.attachments) ? task.attachments : [],
    createdAt: task.createdAt || new Date().toISOString(),
  };
}

function getTaskRange(rangeMode, customStart, customEnd) {
  const today = new Date();

  if (rangeMode === "today") {
    const value = formatDateLocal(today);
    return { start: value, end: value };
  }

  if (rangeMode === "week") {
    return {
      start: formatDateLocal(startOfWeek(today)),
      end: formatDateLocal(endOfWeek(today)),
    };
  }

  if (rangeMode === "month") {
    return {
      start: formatDateLocal(startOfMonth(today)),
      end: formatDateLocal(endOfMonth(today)),
    };
  }

  if (rangeMode === "custom") {
    return { start: customStart, end: customEnd };
  }

  return { start: "1900-01-01", end: "9999-12-31" };
}

function getNextRepeatDate(date, task) {
  const result = new Date(date);

  if (task.repeatUnit === "minute") {
    result.setMinutes(result.getMinutes() + Number(task.repeatEvery || 1));
  } else if (task.repeatUnit === "hour") {
    result.setHours(result.getHours() + Number(task.repeatEvery || 1));
  } else if (task.repeatUnit === "day") {
    result.setDate(result.getDate() + Number(task.repeatEvery || 1));
  } else if (task.repeatUnit === "week") {
    result.setDate(result.getDate() + Number(task.repeatEvery || 1) * 7);
  } else if (task.repeatUnit === "month") {
    result.setMonth(result.getMonth() + Number(task.repeatEvery || 1));
  } else if (task.repeatUnit === "year") {
    result.setFullYear(result.getFullYear() + Number(task.repeatEvery || 1));
  }

  return result;
}

function getTaskDateSpan(task) {
  const start = parseDateLocal(task.date);
  if (task.endDate) {
    const explicitEnd = parseDateLocal(task.endDate);
    if (explicitEnd >= start) return { start, end: explicitEnd };
  }
  const days =
    task.durationUnit === "day" && Number(task.durationValue) > 1
      ? Number(task.durationValue)
      : 1;
  const end = days > 1 ? addDays(start, days - 1) : start;
  return { start, end };
}

function getListItemsForRange(tasks, rangeMode, customStart, customEnd) {
  const { start, end } = getTaskRange(rangeMode, customStart, customEnd);
  const rangeStart = parseDateLocal(start);
  const rangeEnd = parseDateLocal(end);
  const items = [];

  tasks.forEach((task) => {
    if (!task.repeatEnabled) {
      const { start: taskStart, end: taskEnd } = getTaskDateSpan(task);
      if (taskStart <= rangeEnd && taskEnd >= rangeStart) {
        items.push({
          id: task.id,
          task,
          date: task.date,
          time: task.startTime,
          isRepresentative: false,
        });
      }
      return;
    }

    const taskDate = parseDateLocal(task.date);
    let cursor = new Date(taskDate);
    let safety = 0;

    while (cursor < rangeStart && safety < 500) {
      cursor = getNextRepeatDate(cursor, task);
      safety += 1;
    }

    if (cursor <= rangeEnd) {
      items.push({
        id: `${task.id}-${formatDateLocal(cursor)}`,
        task,
        date: formatDateLocal(cursor),
        time: task.startTime,
        isRepresentative: true,
      });
    }
  });

  return sortTaskItemsByTime(items);
}

function getCalendarOccurrences(tasks, startString, endString) {
  const startDate = parseDateLocal(startString);
  const endDate = parseDateLocal(endString);
  const occurrences = [];

  tasks.forEach((task) => {
    if (!task.repeatEnabled) {
      const { start: taskStart, end: taskEnd } = getTaskDateSpan(task);
      if (taskStart <= endDate && taskEnd >= startDate) {
        let cursor = new Date(Math.max(taskStart.getTime(), startDate.getTime()));
        const limitEnd = new Date(Math.min(taskEnd.getTime(), endDate.getTime()));
        let guard = 0;
        while (cursor <= limitEnd && guard < 90) {
          const dayStr = formatDateLocal(cursor);
          occurrences.push({
            id: guard === 0 && dayStr === task.date ? task.id : `${task.id}-${dayStr}`,
            task,
            date: dayStr,
            time: task.startTime,
            isOccurrence: dayStr !== task.date,
          });
          cursor = addDays(cursor, 1);
          guard += 1;
        }
      }
      return;
    }

    let cursor = parseDateLocal(task.date);
    let count = 0;

    while (cursor < startDate && count < 500) {
      cursor = getNextRepeatDate(cursor, task);
      count += 1;
    }

    while (cursor <= endDate && count < 800) {
      occurrences.push({
        id: `${task.id}-${cursor.toISOString()}`,
        task,
        date: formatDateLocal(cursor),
        time: `${pad2(cursor.getHours() || Number(task.startTime.split(":")[0] || 8))}:${pad2(cursor.getMinutes() || Number(task.startTime.split(":")[1] || 0))}`,
        isOccurrence: true,
      });
      cursor = getNextRepeatDate(cursor, task);
      count += 1;
    }
  });

  return sortTaskItemsByTime(occurrences);
}

function buildPriorityGroups(items, t) {
  return [
    {
      key: "urgent-important",
      title: t.board.priorityGroups["urgent-important"][0],
      description: t.board.priorityGroups["urgent-important"][1],
      items: items.filter((item) => item.task.isUrgent && item.task.isImportant),
    },
    {
      key: "important-not-urgent",
      title: t.board.priorityGroups["important-not-urgent"][0],
      description: t.board.priorityGroups["important-not-urgent"][1],
      items: items.filter((item) => !item.task.isUrgent && item.task.isImportant),
    },
    {
      key: "urgent-not-important",
      title: t.board.priorityGroups["urgent-not-important"][0],
      description: t.board.priorityGroups["urgent-not-important"][1],
      items: items.filter((item) => item.task.isUrgent && !item.task.isImportant),
    },
    {
      key: "not-urgent-not-important",
      title: t.board.priorityGroups["not-urgent-not-important"][0],
      description: t.board.priorityGroups["not-urgent-not-important"][1],
      items: items.filter((item) => !item.task.isUrgent && !item.task.isImportant),
    },
  ];
}

function buildCategoryGroups(items, t) {
  return TASK_TYPE_KEYS.map((value) => ({
    value,
    label: t.taskTypes[value],
    items: items.filter((item) => item.task.type === value),
  })).filter((group) => group.items.length > 0);
}

function EmptyState({ title, description }) {
  return (
    <div className="empty-state">
      <h4>{title}</h4>
      <p>{description}</p>
    </div>
  );
}

function TaskCard({ item, t, onToggleDone, onStartFocus, onEditTask, onDeleteTask, activeFocusTaskId, projectTitleMap, onOpenProject }) {
  const { task, date, time, isRepresentative } = item;
  const isFocusActive = activeFocusTaskId === task.id;
  const parentTitle = task.parentId && projectTitleMap ? projectTitleMap.get(task.parentId) : null;

  return (
    <article className={`task-card type-${task.type} ${task.done ? "done" : ""} ${isFocusActive ? "focus-active" : ""}`}>
      <div className="task-left">
        <label className="task-check" aria-label={task.done ? t.taskCard.unmarkDoneAria : t.taskCard.markDoneAria}>
          <input
            type="checkbox"
            checked={Boolean(task.done)}
            onChange={() => onToggleDone(task.id)}
          />
        </label>

        <div className="task-time-box">
          <strong>{time || task.startTime}</strong>
          <span>{getDurationLabel(task, t)}</span>
        </div>
      </div>

      <div className="task-content">
        <div className="task-title-row">
          <h4 className="task-title">{task.title}</h4>
          {isFocusActive && <span className="focus-badge">{t.taskCard.focusing}</span>}
          {task.done && <span className="done-badge">{t.taskCard.done}</span>}
        </div>

        <div className="task-meta">
          <span>{formatDisplayDate(date || task.date, t.locale)}</span>
          <span>• {getTaskTypeLabel(task, t)}</span>
          {task.location && <span>• {task.location}</span>}
        </div>

        <div className="task-badges">
          {parentTitle && (
            <button
              type="button"
              className="project-link-badge"
              onClick={() => onOpenProject && onOpenProject(task.parentId)}
            >
              📁 {parentTitle}
            </button>
          )}
          {task.isUrgent && <span className="urgent-badge">{t.taskCard.urgent}</span>}
          {task.isImportant && <span className="important-badge">{t.taskCard.important}</span>}
          {isRepresentative && task.repeatEnabled && (
            <span className="repeat-badge">{getRepeatLabel(task, t)}</span>
          )}
          <span className="soft-badge">{t.taskCard.nudgeBadge(task.focusInterval || 10)}</span>
        </div>
      </div>

      <div className="task-actions">
        {!task.done && (
          <button
            className={isFocusActive ? "focus-button active" : "focus-button"}
            type="button"
            onClick={() => onStartFocus(task.id)}
          >
            {isFocusActive ? t.taskCard.focusing : t.taskCard.startFocus}
          </button>
        )}

        <button
          className="edit-task-button"
          type="button"
          onClick={() => onEditTask(task.id)}
        >
          {t.taskCard.edit}
        </button>

        <button
          className="delete-task-button"
          type="button"
          aria-label={task.title}
          onClick={() => onDeleteTask(task.id)}
        >
          ×
        </button>
      </div>
    </article>
  );
}

function TaskView({ title, emptyTitle, emptyDescription, items, mode, t, onToggleDone, onStartFocus, onEditTask, onDeleteTask, activeFocusTaskId, projectTitleMap, onOpenProject }) {
  const heading = (
    <div className="section-heading compact">
      <h3>
        {title}
        <span className="section-count">{items.length}</span>
      </h3>
    </div>
  );

  if (!items.length) {
    return (
      <section className="task-section">
        {heading}
        <EmptyState
          title={emptyTitle}
          description={emptyDescription}
        />
      </section>
    );
  }

  if (mode === "priority") {
    const groups = buildPriorityGroups(items, t);

    return (
      <section className="task-section">
        {heading}
        <div className="priority-matrix">
          {groups.map((group) => (
            <div className={`priority-quadrant ${group.key}`} key={group.key}>
              <div className="priority-head">
                <h4>{group.title}</h4>
                <span>{group.items.length}</span>
              </div>
              <p>{group.description}</p>
              <div className="mini-task-list">
                {group.items.length ? (
                  group.items.map((item) => (
                    <TaskCard
                      key={item.id}
                      item={item}
                      t={t}
                      onToggleDone={onToggleDone}
                      onStartFocus={onStartFocus}
                      onEditTask={onEditTask}
                      onDeleteTask={onDeleteTask}
                      activeFocusTaskId={activeFocusTaskId}
                      projectTitleMap={projectTitleMap}
                      onOpenProject={onOpenProject}
                    />
                  ))
                ) : (
                  <p className="small-muted">{t.board.emptySlot}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (mode === "category") {
    const groups = buildCategoryGroups(items, t);

    return (
      <section className="task-section">
        {heading}
        <div className="category-groups">
          {groups.map((group) => (
            <div className="category-group-card" key={group.value}>
              <div className="category-head">
                <h4>{group.label}</h4>
                <span>{group.items.length}</span>
              </div>
              <div className="task-list">
                {group.items.map((item) => (
                  <TaskCard
                    key={item.id}
                    item={item}
                    t={t}
                    onToggleDone={onToggleDone}
                    onStartFocus={onStartFocus}
                    onEditTask={onEditTask}
                    onDeleteTask={onDeleteTask}
                    activeFocusTaskId={activeFocusTaskId}
                    projectTitleMap={projectTitleMap}
                    onOpenProject={onOpenProject}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="task-section">
      {heading}
      <div className="task-list">
        {items.map((item) => (
          <TaskCard
            key={item.id}
            item={item}
            t={t}
            onToggleDone={onToggleDone}
            onStartFocus={onStartFocus}
            onEditTask={onEditTask}
            onDeleteTask={onDeleteTask}
            activeFocusTaskId={activeFocusTaskId}
            projectTitleMap={projectTitleMap}
            onOpenProject={onOpenProject}
          />
        ))}
      </div>
    </section>
  );
}

function App() {
  const [lang, setLang] = useState(() => {
    try {
      return localStorage.getItem(LANG_KEY) === "en" ? "en" : "vi";
    } catch {
      return "vi";
    }
  });
  const t = TRANSLATIONS[lang];

  const [activePage, setActivePage] = useState("home");
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [inputText, setInputText] = useState("");
  const [inputCreateMode, setInputCreateMode] = useState("task");
  const [selectedInputParentId, setSelectedInputParentId] = useState("");
  const [startFocusOnSave, setStartFocusOnSave] = useState(false);
  const [isParsingTask, setIsParsingTask] = useState(false);
  const [aiParseProvider, setAiParseProvider] = useState(null);
  const [draftTask, setDraftTask] = useState(null);
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [feedbacks, setFeedbacks] = useState([]);
  const [feedbackForm, setFeedbackForm] = useState({ name: "", email: "", message: "" });
  const [notificationState, setNotificationState] = useState("off");
  const [activeReminders, setActiveReminders] = useState([]);
  const [activeFocusSession, setActiveFocusSession] = useState(null);
  const [taskRangeMode, setTaskRangeMode] = useState("today");
  const [taskViewMode, setTaskViewMode] = useState("time");
  const [customRangeStart, setCustomRangeStart] = useState(formatDateLocal(new Date()));
  const [customRangeEnd, setCustomRangeEnd] = useState(formatDateLocal(new Date()));
  const [calendarView, setCalendarView] = useState("week");
  const [calendarDate, setCalendarDate] = useState(formatDateLocal(new Date()));
  const [miniCalDate, setMiniCalDate] = useState(() => startOfMonth(new Date()));
  const [visibleCalendarTypes, setVisibleCalendarTypes] = useState(() =>
    Object.fromEntries(TASK_TYPE_KEYS.map((key) => [key, true]))
  );
  const timeGridScrollRef = useRef(null);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t.docTitle;
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }, [lang, t.docTitle]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [activePage]);

  useEffect(() => {
    if (activePage === "calendar" && calendarView !== "month" && timeGridScrollRef.current) {
      timeGridScrollRef.current.scrollTop = Math.round(5.65 * HOUR_ROW_HEIGHT);
    }
  }, [activePage, calendarView]);

  useEffect(() => {
    try {
      const storedTasks = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      setTasks(storedTasks.map(normalizeStoredTask));

      const storedFeedbacks = JSON.parse(localStorage.getItem(FEEDBACK_KEY) || "[]");
      setFeedbacks(storedFeedbacks);

      const storedFocusSession = JSON.parse(localStorage.getItem(FOCUS_SESSION_KEY) || "null");
      if (storedFocusSession?.taskId) setActiveFocusSession(storedFocusSession);
    } catch (error) {
      console.error("Không đọc được dữ liệu localStorage:", error);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  }, [tasks]);

  useEffect(() => {
    localStorage.setItem(FEEDBACK_KEY, JSON.stringify(feedbacks));
  }, [feedbacks]);

  useEffect(() => {
    if (activeFocusSession) {
      localStorage.setItem(FOCUS_SESSION_KEY, JSON.stringify(activeFocusSession));
    } else {
      localStorage.removeItem(FOCUS_SESSION_KEY);
    }
  }, [activeFocusSession]);


  useEffect(() => {
    if (!activeFocusSession) return undefined;

    const interval = setInterval(() => {
      const focusTask = tasks.find((task) => task.id === activeFocusSession.taskId);

      if (!focusTask || focusTask.done) {
        setActiveFocusSession(null);
        return;
      }

      const now = new Date();
      const endAt = new Date(activeFocusSession.endAt);
      const lastNudgeAt = new Date(activeFocusSession.lastNudgeAt || activeFocusSession.startedAt);
      const intervalMs = Number(activeFocusSession.intervalMinutes || focusTask.focusInterval || 10) * 60000;

      if (now >= endAt) {
        const reminder = {
          id: `focus-end-${focusTask.id}-${now.getTime()}`,
          task: focusTask,
          label: "Phiên tập trung đã hết giờ",
          message: "Bạn có thể tick Đã xong nếu việc này đã hoàn thành, hoặc bắt đầu lại phiên mới nếu cần làm tiếp.",
        };

        setActiveReminders((prev) => [reminder, ...prev].slice(0, 6));

        if ("Notification" in window && Notification.permission === "granted") {
          new Notification(`PlanEase: hết giờ cho ${focusTask.title}`, {
            body: "Đánh dấu xong hoặc bắt đầu lại nếu bạn cần làm tiếp.",
          });
        }

        setActiveFocusSession(null);
        return;
      }

      if (now.getTime() - lastNudgeAt.getTime() >= intervalMs) {
        const reminder = {
          id: `focus-nudge-${focusTask.id}-${now.getTime()}`,
          task: focusTask,
          label: "Quay lại việc chính",
          message: `Bạn đang trong phiên tập trung. Việc chính lúc này là: ${focusTask.title}.`,
        };

        setActiveReminders((prev) => [reminder, ...prev].slice(0, 6));

        if ("Notification" in window && Notification.permission === "granted") {
          new Notification(`Quay lại việc chính: ${focusTask.title}`, {
            body: `PlanEase sẽ nhắc lại sau ${activeFocusSession.intervalMinutes || focusTask.focusInterval || 10} phút nếu phiên vẫn chạy.`,
          });
        }

        setActiveFocusSession((prev) =>
          prev ? { ...prev, lastNudgeAt: now.toISOString() } : prev
        );
      }
    }, 15000);

    return () => clearInterval(interval);
  }, [activeFocusSession, tasks]);

  useEffect(() => {
    const interval = setInterval(() => {
      const notified = JSON.parse(localStorage.getItem(NOTIFIED_KEY) || "[]");
      const now = new Date();
      const upcoming = [];

      tasks.forEach((task) => {
        if (task.done || task.scheduleReminderEnabled === false) return;

        const taskDateTime = new Date(`${task.date}T${task.startTime || "08:00"}`);
        const remindTime = new Date(taskDateTime.getTime() - Number(task.remindBefore || 0) * 60000);
        const reminderKey = `${task.id}-${task.date}-${task.startTime}`;

        if (now >= remindTime && now <= new Date(taskDateTime.getTime() + 5 * 60000) && !notified.includes(reminderKey)) {
          upcoming.push({ id: reminderKey, task });
          notified.push(reminderKey);

          if ("Notification" in window && Notification.permission === "granted") {
            new Notification(`PlanEase nhắc bạn: ${task.title}`, {
              body: `${task.startTime} • ${formatDisplayDate(task.date)}`,
            });
          }
        }
      });

      if (upcoming.length) {
        setActiveReminders((prev) => [...upcoming, ...prev].slice(0, 6));
        localStorage.setItem(NOTIFIED_KEY, JSON.stringify(notified));
      }
    }, 30000);

    return () => clearInterval(interval);
  }, [tasks]);

  const filteredListItems = useMemo(
    () => getListItemsForRange(tasks, taskRangeMode, customRangeStart, customRangeEnd),
    [tasks, taskRangeMode, customRangeStart, customRangeEnd]
  );

  const activeListItems = filteredListItems.filter((item) => !item.task.done);
  const doneListItems = filteredListItems.filter((item) => item.task.done);
  const activeFocusTask = tasks.find((task) => task.id === activeFocusSession?.taskId) || null;

  const todayActiveCount = useMemo(() => {
    const today = formatDateLocal(new Date());
    return getListItemsForRange(tasks, "today", today, today).filter((item) => !item.task.done).length;
  }, [tasks]);

  const importantActiveCount = tasks.filter((task) => !task.done && task.isImportant).length;

  const projectOptions = useMemo(() => getProjectOptions(tasks), [tasks]);
  const projectTitleMap = useMemo(
    () => new Map(tasks.map((item) => [item.id, item.title])),
    [tasks]
  );

  async function handleCreateDraft() {
    if (!inputText.trim()) {
      alert(t.creator.alertEmpty);
      return;
    }

    setIsParsingTask(true);
    setEditingTaskId(null);
    setAiParseProvider(null);
    setStartFocusOnSave(false);
    try {
      const { task, provider } = await parseTaskWithAI({
        text: inputText,
        lang,
        projects: projectOptions,
        defaultParentId: inputCreateMode === "project" ? null : selectedInputParentId || null,
        defaultIsProject: inputCreateMode === "project" ? true : undefined,
      });
      setDraftTask(task);
      setAiParseProvider(provider);
    } finally {
      setIsParsingTask(false);
    }
  }

  function updateDraft(field, value) {
    setDraftTask((prev) => {
      if (!prev) return prev;
      if (field === "parentId") {
        return { ...prev, parentId: value || null, isProject: Boolean(value || prev.isProject) };
      }
      return { ...prev, [field]: value };
    });
  }

  function saveDraft() {
    if (!draftTask) return;

    const normalizedTask = normalizeStoredTask({
      ...draftTask,
      parentId: draftTask.parentId || null,
      isProject: Boolean(draftTask.isProject || draftTask.parentId),
    });

    if (editingTaskId) {
      setTasks((prev) =>
        prev.map((task) => (task.id === editingTaskId ? { ...normalizedTask, id: editingTaskId } : task))
      );
    } else {
      setTasks((prev) => [normalizedTask, ...prev]);
      const todayStr = formatDateLocal(new Date());
      const { start, end } = getTaskDateSpan(normalizedTask);
      const todayDate = parseDateLocal(todayStr);
      setTaskRangeMode(start <= todayDate && end >= todayDate ? "today" : "all");
    }

    if (startFocusOnSave && !normalizedTask.done) {
      const targetId = editingTaskId || normalizedTask.id;
      const now = new Date();
      const mins =
        Number(normalizedTask.focusSessionMinutes) > 0
          ? Number(normalizedTask.focusSessionMinutes)
          : getDurationInMinutes(normalizedTask);
      const endAt = new Date(now.getTime() + mins * 60000);
      setActiveFocusSession({
        taskId: targetId,
        startedAt: now.toISOString(),
        endAt: endAt.toISOString(),
        lastNudgeAt: now.toISOString(),
        intervalMinutes: Number(normalizedTask.focusInterval || 10),
      });
      setActiveReminders((prev) => [
        {
          id: `focus-start-${targetId}-${now.getTime()}`,
          task: { ...normalizedTask, id: targetId },
          label: t.reminders.focusStarted,
          message: t.reminders.focusStartedMsg(normalizedTask.focusInterval || 10),
        },
        ...prev,
      ].slice(0, 6));
    }

    setInputText("");
    setSelectedInputParentId("");
    setStartFocusOnSave(false);
    setAiParseProvider(null);
    setDraftTask(null);
    setEditingTaskId(null);
  }

  function cancelDraft() {
    setDraftTask(null);
    setEditingTaskId(null);
    setStartFocusOnSave(false);
    setAiParseProvider(null);
  }

  function openProjectDetail(projectId) {
    setSelectedProjectId(projectId);
    setActivePage("projects");
  }

  function startEditTask(taskId) {
    const taskToEdit = tasks.find((task) => task.id === taskId);
    if (!taskToEdit) return;

    setDraftTask({ ...taskToEdit });
    setEditingTaskId(taskId);
    setStartFocusOnSave(false);
    setActivePage("home");

    window.requestAnimationFrame(() => {
      document.getElementById("draft-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function deleteTask(taskId) {
    const taskToDelete = tasks.find((task) => task.id === taskId);
    if (!taskToDelete) return;

    const confirmed = window.confirm(t.taskCard.confirmDelete(taskToDelete.title));
    if (!confirmed) return;

    setTasks((prev) => prev.filter((task) => task.id !== taskId));

    if (editingTaskId === taskId) {
      setDraftTask(null);
      setEditingTaskId(null);
    }

    if (activeFocusSession?.taskId === taskId) {
      setActiveFocusSession(null);
    }

    setActiveReminders((prev) => prev.filter((reminder) => reminder.task?.id !== taskId));
  }

  function toggleTaskDone(taskId) {
    setTasks((prev) =>
      prev.map((task) => (task.id === taskId ? { ...task, done: !task.done } : task))
    );

    if (activeFocusSession?.taskId === taskId) {
      setActiveFocusSession(null);
    }
  }

  function startFocusSession(taskId) {
    const task = tasks.find((item) => item.id === taskId);
    if (!task || task.done) return;

    const now = new Date();
    const mins =
      Number(task.focusSessionMinutes) > 0
        ? Number(task.focusSessionMinutes)
        : getDurationInMinutes(task);
    const endAt = new Date(now.getTime() + mins * 60000);

    setActiveFocusSession({
      taskId,
      startedAt: now.toISOString(),
      endAt: endAt.toISOString(),
      lastNudgeAt: now.toISOString(),
      intervalMinutes: Number(task.focusInterval || 10),
    });

    setActiveReminders((prev) => [
      {
        id: `focus-start-${task.id}-${now.getTime()}`,
        task,
        label: t.reminders.focusStarted,
        message: t.reminders.focusStartedMsg(task.focusInterval || 10),
      },
      ...prev,
    ].slice(0, 6));
  }

  function stopFocusSession() {
    setActiveFocusSession(null);
  }

  async function requestNotificationPermission() {
    if (!("Notification" in window)) {
      setNotificationState("unsupported");
      return;
    }

    const permission = await Notification.requestPermission();

    if (permission === "granted") {
      setNotificationState("on");
      new Notification("PlanEase", {
        body: t.creator.notifyOn,
      });
    } else {
      setNotificationState("denied");
    }
  }

  function testNotification() {
    if (!("Notification" in window)) {
      alert(t.creator.notifyUnsupported);
      return;
    }

    if (Notification.permission !== "granted") {
      alert(lang === "en" ? "Please click 'Enable alerts' and allow permission first." : "Bạn cần bấm 'Bật thông báo' và chọn Cho phép trước.");
      return;
    }

    new Notification("PlanEase", {
      body: lang === "en" ? "Notifications are working!" : "Thông báo nhắc việc đang hoạt động!",
    });
  }

  function dismissReminder(reminderId) {
    setActiveReminders((prev) => prev.filter((reminder) => reminder.id !== reminderId));
  }

  function handleFeedbackSubmit(event) {
    event.preventDefault();

    const newFeedback = {
      id: crypto.randomUUID(),
      ...feedbackForm,
      createdAt: new Date().toISOString(),
    };

    setFeedbacks((prev) => [newFeedback, ...prev]);
    setFeedbackForm({ name: "", email: "", message: "" });

    const subject = encodeURIComponent(lang === "en" ? "PlanEase User Feedback" : "Góp ý từ người dùng PlanEase");
    const body = encodeURIComponent(
      `${t.contact.nameLabel}: ${feedbackForm.name}\nEmail: ${feedbackForm.email}\n\n${t.contact.messageLabel}:\n${feedbackForm.message}`
    );

    window.location.href = `mailto:${OWNER_EMAIL}?subject=${subject}&body=${body}`;
  }

  function changeCalendar(direction) {
    const date = parseDateLocal(calendarDate);

    if (direction === "today") {
      const now = new Date();
      setCalendarDate(formatDateLocal(now));
      setMiniCalDate(startOfMonth(now));
      return;
    }

    const multiplier = direction === "next" ? 1 : -1;

    if (calendarView === "day") date.setDate(date.getDate() + multiplier);
    if (calendarView === "week") date.setDate(date.getDate() + 7 * multiplier);
    if (calendarView === "month") date.setMonth(date.getMonth() + multiplier);

    setCalendarDate(formatDateLocal(date));
    setMiniCalDate(startOfMonth(date));
  }

  function selectCalendarDate(dateStr) {
    setCalendarDate(dateStr);
    setMiniCalDate(startOfMonth(parseDateLocal(dateStr)));
  }

  function toggleCalendarType(typeKey) {
    setVisibleCalendarTypes((prev) => ({ ...prev, [typeKey]: !prev[typeKey] }));
  }

  function getCalendarRange() {
    const date = parseDateLocal(calendarDate);

    if (calendarView === "day") {
      return { start: formatDateLocal(date), end: formatDateLocal(date) };
    }

    if (calendarView === "week") {
      return { start: formatDateLocal(startOfWeek(date)), end: formatDateLocal(endOfWeek(date)) };
    }

    return { start: formatDateLocal(startOfMonth(date)), end: formatDateLocal(endOfMonth(date)) };
  }

  async function handleUseExample(example) {
    setInputText(example);
    setEditingTaskId(null);
    setIsParsingTask(true);
    setAiParseProvider(null);
    try {
      const { task, provider } = await parseTaskWithAI({
        text: example,
        lang,
        projects: projectOptions,
        defaultParentId: selectedInputParentId || null,
      });
      setDraftTask(task);
      setAiParseProvider(provider);
    } finally {
      setIsParsingTask(false);
    }
  }

  function addProjectItems(newItems) {
    setTasks((prev) => [...newItems.map(normalizeStoredTask), ...prev]);
  }

  function updateTaskById(taskId, patch) {
    setTasks((prev) =>
      prev.map((task) => (task.id === taskId ? { ...task, ...patch } : task))
    );
  }

  function deleteTaskTree(rootId) {
    const descIds = getDescendantIds(rootId, tasks);
    descIds.add(rootId);
    setTasks((prev) => prev.filter((task) => !descIds.has(task.id)));
    if (activeFocusSession?.taskId && descIds.has(activeFocusSession.taskId)) {
      setActiveFocusSession(null);
    }
    setActiveReminders((prev) => prev.filter((r) => !descIds.has(r.task?.id)));
  }

  function renderNav() {
    const pages = [
      { key: "home", label: t.nav.home },
      { key: "projects", label: t.nav.projects },
      { key: "calendar", label: t.nav.calendar },
      { key: "guide", label: t.nav.guide },
      { key: "contact", label: t.nav.contact },
    ];

    return (
      <nav className="top-nav" aria-label={t.nav.ariaLabel}>
        <button className="brand" type="button" onClick={() => setActivePage("home")}>
          <span className="brand-mark">P</span>
          <span>PlanEase</span>
        </button>

        <div className="nav-right">
          <div className="nav-links">
            {pages.map((page) => (
              <button
                key={page.key}
                type="button"
                className={activePage === page.key ? "active" : ""}
                onClick={() => setActivePage(page.key)}
              >
                {page.label}
              </button>
            ))}
          </div>

          <div className="lang-switch" role="group" aria-label="Language">
            <button
              type="button"
              className={lang === "vi" ? "active" : ""}
              onClick={() => setLang("vi")}
            >
              VI
            </button>
            <button
              type="button"
              className={lang === "en" ? "active" : ""}
              onClick={() => setLang("en")}
            >
              EN
            </button>
          </div>
        </div>
      </nav>
    );
  }

  function renderHome() {
    const isNotifyEnabled = notificationState === "on";
    const notifyText =
      notificationState === "on"
        ? t.creator.notifyOn
        : notificationState === "denied"
          ? t.creator.notifyDenied
          : notificationState === "unsupported"
            ? t.creator.notifyUnsupported
            : t.creator.notifyOff;

    return (
      <>
        <section className="hero-stage">
          <div className="hero-bg-layer" aria-hidden="true">
            <div className="hero-orb orb-1"></div>
            <div className="hero-orb orb-2"></div>
          </div>

          <header className="hero-top">
            <div className="hero-copy">
              <h1>{t.hero.title}</h1>
              <p>{t.hero.subtitle}</p>
            </div>

            <div className="hero-stats" aria-label={t.hero.statsAria}>
              <div className="hero-stat-item">
                <strong>{todayActiveCount}</strong>
                <span>{t.hero.statToday}</span>
              </div>
              <div className="hero-stat-item">
                <strong>{tasks.filter((task) => !task.done).length}</strong>
                <span>{t.hero.statPending}</span>
              </div>
              <div className="hero-stat-item">
                <strong>{importantActiveCount}</strong>
                <span>{t.hero.statImportant}</span>
              </div>
            </div>
          </header>

          <div className="creator-grid">
            <div className="card input-card">
              <div className="card-head step1-head">
                <div>
                  <span className="step-label">{t.creator.step1}</span>
                  <h2>{t.creator.inputTitle}</h2>
                  <p>{t.creator.inputDesc}</p>
                </div>
                <div className="segmented-control compact-mode-switch" role="group">
                  <button
                    type="button"
                    className={inputCreateMode === "task" ? "active" : ""}
                    onClick={() => setInputCreateMode("task")}
                  >
                    {t.creator.modeTask}
                  </button>
                  <button
                    type="button"
                    className={inputCreateMode === "project" ? "active" : ""}
                    onClick={() => setInputCreateMode("project")}
                  >
                    {t.creator.modeProject}
                  </button>
                </div>
              </div>

              <textarea
                id="task-input"
                value={inputText}
                onChange={(event) => setInputText(event.target.value)}
                onKeyDown={(event) => {
                  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                    handleCreateDraft();
                  }
                }}
                placeholder={t.creator.placeholder}
                rows={4}
              />

              <div className="sample-strip">
                <span className="sample-label">{t.creator.sampleLabel}</span>
                <div className="example-chips">
                  {t.creator.samples.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => handleUseExample(example)}
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>

              {inputCreateMode === "task" && projectOptions.length > 0 && (
                <div className="input-project-row">
                  <label className="input-project-label">
                    <span>{t.creator.fieldProject}:</span>
                    <select
                      value={selectedInputParentId}
                      onChange={(event) => setSelectedInputParentId(event.target.value)}
                    >
                      <option value="">{t.creator.noProject}</option>
                      {projectOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              <div className="input-footer">
                <div className="button-row">
                  <button
                    className="primary-button"
                    type="button"
                    disabled={isParsingTask}
                    onClick={handleCreateDraft}
                  >
                    {isParsingTask ? t.creator.creatingDraft : t.creator.createDraft}
                  </button>
                  {inputText && (
                    <button
                      className="ghost-button"
                      type="button"
                      onClick={() => setInputText("")}
                    >
                      {t.creator.clearText}
                    </button>
                  )}
                </div>

                <div className="notify-bar">
                  <span className="notify-status">
                    <span className={isNotifyEnabled ? "notify-dot active" : "notify-dot"}></span>
                    {notifyText}
                  </span>
                  <div className="notify-actions">
                    <button
                      className="secondary-button compact-btn"
                      type="button"
                      onClick={requestNotificationPermission}
                    >
                      {t.creator.enableNotify}
                    </button>
                    <button
                      className="ghost-button compact-btn"
                      type="button"
                      onClick={testNotification}
                    >
                      {t.creator.testNotify}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="card draft-card" id="draft-editor">
              <div className="card-head">
                <div>
                  <span className="step-label">{editingTaskId ? t.creator.editBadge : t.creator.step2}</span>
                  <h2>{editingTaskId ? t.creator.editTitle : t.creator.draftTitle}</h2>
                  <p>{editingTaskId ? t.creator.editDesc : t.creator.draftDesc}</p>
                </div>
              </div>

              {aiParseProvider && draftTask && (
                <div className={`ai-banner compact ${aiParseProvider === "gemini" ? "ai-live" : "ai-local"}`}>
                  <span>
                    {aiParseProvider === "gemini"
                      ? t.creator.aiParsedGemini
                      : t.creator.aiParsedLocal}
                  </span>
                  <button type="button" onClick={() => setAiParseProvider(null)}>
                    ×
                  </button>
                </div>
              )}

              {!draftTask ? (
                <div className="draft-empty">
                  <div>
                    <h3>{t.creator.emptyTitle}</h3>
                    <p>{t.creator.emptyDesc}</p>
                  </div>

                  <div className="extract-preview-grid">
                    {t.creator.previewFields.map(([k, v]) => (
                      <div className="extract-pill" key={k}>
                        <span>{k}</span>
                        <strong>{v}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="draft-form">
                  <label>
                    {t.creator.fieldTitle}
                    <input
                      value={draftTask.title}
                      onChange={(event) => updateDraft("title", event.target.value)}
                    />
                  </label>

                  {projectOptions.length > 0 && (
                    <label>
                      {t.creator.fieldProject}
                      <select
                        value={draftTask.parentId || ""}
                        onChange={(event) => updateDraft("parentId", event.target.value)}
                      >
                        <option value="">{t.creator.noProject}</option>
                        {projectOptions
                          .filter((opt) => opt.id !== editingTaskId)
                          .map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}

                  <div className="form-grid three">
                    <label>
                      {t.creator.fieldDate}
                      <input
                        type="date"
                        value={draftTask.date}
                        onChange={(event) => updateDraft("date", event.target.value)}
                      />
                    </label>
                    <label>
                      {t.creator.fieldEndDate}
                      <input
                        type="date"
                        value={draftTask.endDate || ""}
                        min={draftTask.date}
                        onChange={(event) => updateDraft("endDate", event.target.value)}
                      />
                    </label>
                    <label>
                      {t.creator.fieldTime}
                      <input
                        type="time"
                        value={draftTask.startTime}
                        onChange={(event) => updateDraft("startTime", event.target.value)}
                      />
                    </label>
                  </div>

                  <div className="form-grid three">
                    <label>
                      {t.creator.fieldDuration}
                      <input
                        type="number"
                        min="1"
                        value={draftTask.durationValue}
                        onChange={(event) => updateDraft("durationValue", Number(event.target.value))}
                      />
                    </label>
                    <label>
                      {t.creator.fieldUnit}
                      <select
                        value={draftTask.durationUnit}
                        onChange={(event) => updateDraft("durationUnit", event.target.value)}
                      >
                        <option value="minute">{t.unitOptions.minute}</option>
                        <option value="hour">{t.unitOptions.hour}</option>
                        <option value="day">{t.unitOptions.day}</option>
                      </select>
                    </label>
                    <label>
                      {t.creator.fieldRemind}
                      <select
                        value={draftTask.remindBefore}
                        onChange={(event) => updateDraft("remindBefore", Number(event.target.value))}
                      >
                        {REMIND_VALUES.map((val) => (
                          <option key={val} value={val}>
                            {t.remindOptions[val]}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="focus-setup-card">
                    <div className="focus-setup-head">
                      <div>
                        <strong>{t.creator.focusBoxTitle}</strong>
                        <p>{t.creator.focusBoxDesc}</p>
                      </div>
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={draftTask.focusReminderEnabled !== false}
                          onChange={(event) => updateDraft("focusReminderEnabled", event.target.checked)}
                        />
                        <span>{t.creator.focusEnabledLabel}</span>
                      </label>
                    </div>

                    {draftTask.focusReminderEnabled !== false && (
                      <div className="form-grid two focus-setup-fields">
                        <label>
                          {t.creator.focusIntervalLabel}
                          <select
                            aria-label={t.creator.focusIntervalLabel}
                            value={draftTask.focusInterval}
                            onChange={(event) => updateDraft("focusInterval", Number(event.target.value))}
                          >
                            {[3, 5, 10, 15, 20, 30].map((m) => (
                              <option key={m} value={m}>
                                {t.creator.focusEvery(m)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          {t.creator.focusDurationLabel}
                          <select
                            aria-label={t.creator.focusDurationLabel}
                            value={draftTask.focusSessionMinutes || 0}
                            onChange={(event) =>
                              updateDraft("focusSessionMinutes", Number(event.target.value))
                            }
                          >
                            <option value={0}>{t.creator.focusDurationAuto}</option>
                            {[25, 45, 60, 90].map((m) => (
                              <option key={m} value={m}>
                                {t.creator.focusDurationMins(m)}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    )}

                    {!draftTask.done && (
                      <label className="checkbox-row focus-start-toggle">
                        <input
                          type="checkbox"
                          checked={startFocusOnSave}
                          onChange={(event) => setStartFocusOnSave(event.target.checked)}
                        />
                        <span>{t.creator.startFocusOnSave}</span>
                      </label>
                    )}
                  </div>

                  <div className="form-grid two">
                    <label>
                      {t.creator.fieldType}
                      <select
                        value={draftTask.type}
                        onChange={(event) => updateDraft("type", event.target.value)}
                      >
                        {TASK_TYPE_KEYS.map((key) => (
                          <option key={key} value={key}>
                            {t.taskTypes[key]}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label>
                      {t.creator.fieldLocation}
                      <input
                        value={draftTask.location}
                        onChange={(event) => updateDraft("location", event.target.value)}
                        placeholder={t.creator.locationPlaceholder}
                      />
                    </label>
                  </div>

                  {draftTask.type === "custom" && (
                    <label>
                      {t.creator.fieldCustomType}
                      <input
                        value={draftTask.customType}
                        onChange={(event) => updateDraft("customType", event.target.value)}
                        placeholder={t.creator.customTypePlaceholder}
                      />
                    </label>
                  )}

                  <div className="draft-toggles-row">
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={draftTask.isUrgent}
                        onChange={(event) => updateDraft("isUrgent", event.target.checked)}
                      />
                      <span>{t.creator.urgent}</span>
                    </label>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={draftTask.isImportant}
                        onChange={(event) => updateDraft("isImportant", event.target.checked)}
                      />
                      <span>{t.creator.important}</span>
                    </label>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={draftTask.repeatEnabled}
                        onChange={(event) => updateDraft("repeatEnabled", event.target.checked)}
                      />
                      <span>{t.creator.repeat}</span>
                    </label>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={Boolean(draftTask.isProject)}
                        onChange={(event) => updateDraft("isProject", event.target.checked)}
                      />
                      <span>{t.creator.isProjectToggle}</span>
                    </label>
                  </div>

                  {draftTask.repeatEnabled && (
                    <div className="repeat-inline-grid form-grid two">
                      <label>
                        {t.creator.repeatEvery}
                        <input
                          type="number"
                          min="1"
                          value={draftTask.repeatEvery}
                          onChange={(event) => updateDraft("repeatEvery", Number(event.target.value))}
                        />
                      </label>
                      <label>
                        {t.creator.repeatUnit}
                        <select
                          value={draftTask.repeatUnit}
                          onChange={(event) => updateDraft("repeatUnit", event.target.value)}
                        >
                          <option value="minute">{t.unitOptions.minute}</option>
                          <option value="hour">{t.unitOptions.hour}</option>
                          <option value="day">{t.unitOptions.day}</option>
                          <option value="week">{t.unitOptions.week}</option>
                          <option value="month">{t.unitOptions.month}</option>
                          <option value="year">{t.unitOptions.year}</option>
                        </select>
                      </label>
                    </div>
                  )}

                  <div className="button-row">
                    <button className="primary-button" type="button" onClick={saveDraft}>
                      {editingTaskId
                        ? t.creator.saveEdit
                        : draftTask.isProject && !draftTask.parentId
                          ? t.creator.saveProjectNew
                          : t.creator.saveNew}
                    </button>
                    <button className="ghost-button" type="button" onClick={cancelDraft}>
                      {t.creator.cancel}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="card task-board">
          <div className="section-heading">
            <div>
              <h2>{t.board.title}</h2>
              <p>{t.board.subtitle}</p>
            </div>
          </div>

          <div className="task-toolbar">
            <div>
              <span className="toolbar-label">{t.board.rangeLabel}</span>
              <div className="segmented-control">
                {t.board.ranges.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={taskRangeMode === value ? "active" : ""}
                    onClick={() => setTaskRangeMode(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="toolbar-label">{t.board.viewLabel}</span>
              <div className="segmented-control">
                {t.board.views.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={taskViewMode === value ? "active" : ""}
                    onClick={() => setTaskViewMode(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {taskRangeMode === "custom" && (
            <div className="custom-range-row">
              <label>
                {t.board.fromDate}
                <input
                  type="date"
                  value={customRangeStart}
                  onChange={(event) => setCustomRangeStart(event.target.value)}
                />
              </label>
              <label>
                {t.board.toDate}
                <input
                  type="date"
                  value={customRangeEnd}
                  onChange={(event) => setCustomRangeEnd(event.target.value)}
                />
              </label>
            </div>
          )}

          <TaskView
            title={t.board.todoTitle}
            emptyTitle={t.board.todoEmptyTitle}
            emptyDescription={t.board.todoEmptyDesc}
            items={activeListItems}
            mode={taskViewMode}
            t={t}
            onToggleDone={toggleTaskDone}
            onStartFocus={startFocusSession}
            onEditTask={startEditTask}
            onDeleteTask={deleteTask}
            activeFocusTaskId={activeFocusSession?.taskId}
            projectTitleMap={projectTitleMap}
            onOpenProject={openProjectDetail}
          />

          <TaskView
            title={t.board.doneTitle}
            emptyTitle={t.board.doneEmptyTitle}
            emptyDescription={t.board.doneEmptyDesc}
            items={doneListItems}
            mode={taskViewMode}
            t={t}
            onToggleDone={toggleTaskDone}
            onStartFocus={startFocusSession}
            onEditTask={startEditTask}
            onDeleteTask={deleteTask}
            activeFocusTaskId={activeFocusSession?.taskId}
            projectTitleMap={projectTitleMap}
            onOpenProject={openProjectDetail}
          />
        </section>
      </>
    );
  }

  function renderGuide() {
    return (
      <section className="guide-page">
        <div className="guide-hero card">
          <div>
            <span className="step-label">{t.guide.kicker}</span>
            <h1>{t.guide.title}</h1>
            <p>{t.guide.subtitle}</p>
          </div>
          <button
            className="primary-button"
            type="button"
            onClick={() => setActivePage("home")}
          >
            {t.guide.cta}
          </button>
        </div>

        <div className="flow-grid">
          {t.guide.steps.map(([num, heading, desc]) => (
            <article className="flow-step" key={num}>
              <span className="flow-num">{num}</span>
              <h3>{heading}</h3>
              <p>{desc}</p>
            </article>
          ))}
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h2>{t.guide.tryTitle}</h2>
              <p>{t.guide.tryDesc}</p>
            </div>
          </div>
          <div className="guide-example-grid">
            {t.guide.examples.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => {
                  handleUseExample(example);
                  setActivePage("home");
                }}
              >
                {example}
              </button>
            ))}
          </div>
        </div>

        <div className="guide-tips-grid">
          {t.guide.tips.map(([heading, body]) => (
            <article className="tip-card" key={heading}>
              <h3>{heading}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>

        <div className="important-note-card">
          <div className="note-icon">!</div>
          <div>
            <h2>{t.guide.noteTitle}</h2>
            <p>{t.guide.noteBody}</p>
          </div>
        </div>
      </section>
    );
  }

  function renderCalendar() {
    const date = parseDateLocal(calendarDate);
    const todayString = formatDateLocal(new Date());
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const gmtLabel = getLocalGmtLabel();
    const weekNumber = getISOWeekNumber(date);

    const monthMatrix = getCalendarMonthMatrix(date.getFullYear(), date.getMonth());
    const miniMatrix = getCalendarMonthMatrix(miniCalDate.getFullYear(), miniCalDate.getMonth());

    const range =
      calendarView === "month"
        ? { start: monthMatrix[0].dateStr, end: monthMatrix[monthMatrix.length - 1].dateStr }
        : getCalendarRange();

    const visibleTasks = tasks.filter((task) => visibleCalendarTypes[task.type] !== false);
    const occurrences = getCalendarOccurrences(visibleTasks, range.start, range.end);

    const periodTitle = t.calendar.monthFormat(date.getMonth() + 1, date.getFullYear());
    const miniTitle = t.calendar.monthFormat(miniCalDate.getMonth() + 1, miniCalDate.getFullYear());

    const timeGridDays =
      calendarView === "day"
        ? [formatDateLocal(date)]
        : Array.from({ length: 7 }, (_, idx) => formatDateLocal(addDays(startOfWeek(date), idx)));

    const sidebarCategories = [
      "study",
      "deadline",
      "appointment",
      "work",
      "health",
      "project",
      "social",
      "personal",
    ];

    return (
      <section className="gcal-shell">
        <div className="gcal-topbar">
          <div className="gcal-topbar-left">
            <button
              className="gcal-create-btn"
              type="button"
              onClick={() => {
                setActivePage("home");
                window.requestAnimationFrame(() => {
                  document.getElementById("task-input")?.focus();
                });
              }}
            >
              <span className="gcal-create-plus">+</span>
              <span>{t.calendar.create}</span>
            </button>

            <button
              className="gcal-today-btn"
              type="button"
              onClick={() => changeCalendar("today")}
            >
              {t.calendar.today}
            </button>

            <div className="gcal-arrows">
              <button
                className="gcal-icon-btn"
                type="button"
                aria-label="Previous"
                onClick={() => changeCalendar("prev")}
              >
                ‹
              </button>
              <button
                className="gcal-icon-btn"
                type="button"
                aria-label="Next"
                onClick={() => changeCalendar("next")}
              >
                ›
              </button>
            </div>

            <div className="gcal-title-group">
              <h1>{periodTitle}</h1>
              {calendarView !== "month" && (
                <span className="gcal-week-badge">
                  {t.calendar.weekPrefix} {weekNumber}
                </span>
              )}
            </div>
          </div>

          <div className="segmented-control">
            {t.calendar.views.map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={calendarView === value ? "active" : ""}
                onClick={() => setCalendarView(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="gcal-body">
          <aside className="gcal-sidebar">
            <div className="mini-cal">
              <div className="mini-cal-head">
                <strong>{miniTitle}</strong>
                <div className="gcal-arrows">
                  <button
                    className="gcal-icon-btn"
                    type="button"
                    aria-label="Previous month"
                    onClick={() => setMiniCalDate((prev) => addMonths(prev, -1))}
                  >
                    ‹
                  </button>
                  <button
                    className="gcal-icon-btn"
                    type="button"
                    aria-label="Next month"
                    onClick={() => setMiniCalDate((prev) => addMonths(prev, 1))}
                  >
                    ›
                  </button>
                </div>
              </div>

              <div className="mini-cal-weekdays">
                {t.weekdaysMini.map((label, idx) => (
                  <span key={`${label}-${idx}`}>{label}</span>
                ))}
              </div>

              <div className="mini-cal-grid">
                {miniMatrix.map((cell) => {
                  const isToday = cell.dateStr === todayString;
                  const isSelected = cell.dateStr === calendarDate;
                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      className={`mini-cal-day ${!cell.inMonth ? "outside" : ""} ${isSelected && !isToday ? "selected" : ""} ${isToday ? "today" : ""}`}
                      onClick={() => selectCalendarDate(cell.dateStr)}
                    >
                      {cell.dayNum}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="gcal-calendars">
              <div className="gcal-calendars-head">
                <h3>{t.calendar.myCalendars}</h3>
              </div>
              <div className="gcal-cal-list">
                {sidebarCategories.map((typeKey) => (
                  <label className="gcal-cal-item" key={typeKey}>
                    <input
                      type="checkbox"
                      checked={visibleCalendarTypes[typeKey] !== false}
                      style={{ accentColor: TYPE_COLORS[typeKey] }}
                      onChange={() => toggleCalendarType(typeKey)}
                    />
                    <span>{t.taskTypes[typeKey]}</span>
                  </label>
                ))}
              </div>
            </div>
          </aside>

          <div className="gcal-main">
            {calendarView === "month" ? (
              <div className="gcal-month">
                <div className="gcal-month-weekdays">
                  {t.weekdaysShort.map((wd) => (
                    <span key={wd}>{wd}</span>
                  ))}
                </div>

                <div className="gcal-month-grid">
                  {monthMatrix.map((cell) => {
                    const dayItems = occurrences.filter((item) => item.date === cell.dateStr);
                    const isToday = cell.dateStr === todayString;

                    return (
                      <div
                        className={`gcal-month-cell ${!cell.inMonth ? "outside" : ""} ${isToday ? "is-today" : ""}`}
                        key={cell.dateStr}
                      >
                        <div className="gcal-month-num">{cell.dayNum}</div>
                        <div className="gcal-month-events">
                          {dayItems.slice(0, 3).map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              className="gcal-month-pill"
                              style={{ background: TYPE_COLORS[item.task.type] || "#3f51b5" }}
                              title={t.calendar.clickToEdit}
                              onClick={() => startEditTask(item.task.id)}
                            >
                              <span>{item.time || item.task.startTime}</span>
                              <strong>{item.task.title}</strong>
                            </button>
                          ))}
                          {dayItems.length > 3 && (
                            <span className="gcal-month-more">
                              {t.calendar.moreCount(dayItems.length - 3)}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="gcal-time-scroll" ref={timeGridScrollRef}>
                <div className={`gcal-grid-header ${calendarView}`}>
                  <div className="gcal-gmt">{gmtLabel}</div>
                  {timeGridDays.map((dayStr) => {
                    const d = parseDateLocal(dayStr);
                    const wdIdx = (d.getDay() + 6) % 7;
                    const isToday = dayStr === todayString;

                    return (
                      <div
                        className={`gcal-day-col-head ${isToday ? "is-today" : ""}`}
                        key={dayStr}
                      >
                        <span>{t.weekdaysShort[wdIdx]}</span>
                        <div className="gcal-day-num">{d.getDate()}</div>
                      </div>
                    );
                  })}
                </div>

                <div
                  className={`gcal-time-grid ${calendarView}`}
                  style={{ height: `${24 * HOUR_ROW_HEIGHT}px` }}
                >
                  <div className="gcal-time-gutter">
                    {HOURS_24.map((hour) => (
                      <span
                        key={hour}
                        className="gcal-hour-label"
                        style={{ top: `${hour * HOUR_ROW_HEIGHT}px` }}
                      >
                        {formatHourLabel(hour, lang)}
                      </span>
                    ))}
                  </div>

                  {timeGridDays.map((dayStr) => {
                    const dayItems = occurrences.filter((item) => item.date === dayStr);
                    const isToday = dayStr === todayString;

                    return (
                      <div className="gcal-day-column" key={dayStr}>
                        {HOURS_24.map((hour) => (
                          <div className="gcal-hour-slot" key={hour} />
                        ))}

                        {isToday && (
                          <div
                            className="gcal-now-line"
                            style={{ top: `${(nowMinutes / 60) * HOUR_ROW_HEIGHT}px` }}
                          />
                        )}

                        {dayItems.map((item) => {
                          const startMin = timeToMinutes(item.time || item.task.startTime);
                          const durMin = Math.min(getDurationInMinutes(item.task), 24 * 60 - startMin);
                          const topPx = (startMin / 60) * HOUR_ROW_HEIGHT;
                          const heightPx = Math.max((durMin / 60) * HOUR_ROW_HEIGHT - 3, 28);
                          const bgColor = TYPE_COLORS[item.task.type] || "#3f51b5";
                          const timeRangeText = formatEventTimeRange(
                            item.time || item.task.startTime,
                            durMin,
                            lang
                          );

                          return (
                            <button
                              key={item.id}
                              type="button"
                              className="gcal-event"
                              style={{
                                top: `${topPx}px`,
                                height: `${heightPx}px`,
                                background: bgColor,
                              }}
                              title={t.calendar.clickToEdit}
                              onClick={() => startEditTask(item.task.id)}
                            >
                              <strong>{item.task.title}</strong>
                              {heightPx >= 40 && heightPx < 60 && (
                                <span>
                                  {timeRangeText}
                                  {item.task.location ? ` • ${item.task.location}` : ""}
                                </span>
                              )}
                              {heightPx >= 60 && (
                                <>
                                  <span>{timeRangeText}</span>
                                  {item.task.location && <span>{item.task.location}</span>}
                                </>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  function renderContact() {
    return (
      <section className="contact-page">
        <div className="contact-layout">
          <div className="card contact-intro">
            <span className="step-label">{t.contact.kicker}</span>
            <h1>{t.contact.title}</h1>
            <p>{t.contact.subtitle}</p>
            <a className="email-pill" href={`mailto:${OWNER_EMAIL}`}>
              {OWNER_EMAIL}
            </a>
          </div>

          <form className="card contact-form" onSubmit={handleFeedbackSubmit}>
            <div className="form-grid two">
              <label>
                {t.contact.nameLabel}
                <input
                  required
                  value={feedbackForm.name}
                  onChange={(event) => setFeedbackForm((prev) => ({ ...prev, name: event.target.value }))}
                  placeholder={t.contact.namePlaceholder}
                />
              </label>

              <label>
                {t.contact.emailLabel}
                <input
                  type="email"
                  required
                  value={feedbackForm.email}
                  onChange={(event) => setFeedbackForm((prev) => ({ ...prev, email: event.target.value }))}
                  placeholder={t.contact.emailPlaceholder}
                />
              </label>
            </div>

            <label>
              {t.contact.messageLabel}
              <textarea
                required
                rows={5}
                value={feedbackForm.message}
                onChange={(event) => setFeedbackForm((prev) => ({ ...prev, message: event.target.value }))}
                placeholder={t.contact.messagePlaceholder}
              />
            </label>

            <div className="button-row">
              <button className="primary-button" type="submit">
                {t.contact.submit}
              </button>
            </div>
          </form>
        </div>

        <div className="card feedback-history">
          <div className="section-heading compact">
            <h3>
              {t.contact.historyTitle}
              <span className="section-count">{feedbacks.length}</span>
            </h3>
          </div>

          {feedbacks.length ? (
            <div className="feedback-list">
              {feedbacks.map((feedback) => (
                <article key={feedback.id} className="feedback-item">
                  <div className="feedback-item-head">
                    <strong>{feedback.name}</strong>
                    <span>{feedback.email}</span>
                  </div>
                  <p>{feedback.message}</p>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              title={t.contact.emptyTitle}
              description={t.contact.emptyDesc}
            />
          )}
        </div>
      </section>
    );
  }

  const hasFocusDock = Boolean(activeFocusTask && activeFocusSession);

  return (
    <div className="app-shell">
      {renderNav()}

      <main>
        {activePage === "home" && renderHome()}
        {activePage === "projects" && (
          <ProjectsView
            tasks={tasks}
            t={t}
            lang={lang}
            taskTypeKeys={TASK_TYPE_KEYS}
            typeColors={TYPE_COLORS}
            remindValues={REMIND_VALUES}
            selectedProjectId={selectedProjectId}
            onSelectProject={setSelectedProjectId}
            onAddItems={addProjectItems}
            onUpdateTask={updateTaskById}
            onToggleDone={toggleTaskDone}
            onDeleteTree={deleteTaskTree}
            onStartFocus={startFocusSession}
            activeFocusTaskId={activeFocusSession?.taskId}
            parseDateFromText={parseDateFromText}
          />
        )}
        {activePage === "guide" && renderGuide()}
        {activePage === "calendar" && renderCalendar()}
        {activePage === "contact" && renderContact()}
      </main>

      {hasFocusDock && (
        <div className="focus-dock">
          <div>
            <span className="focus-dock-label">{t.focusDock.label}</span>
            <h3>{activeFocusTask.title}</h3>
            <p>
              {t.focusDock.until(
                formatClockFromDate(activeFocusSession.endAt),
                activeFocusSession.intervalMinutes
              )}
            </p>
          </div>
          <div className="focus-dock-actions">
            <button className="secondary-button" type="button" onClick={stopFocusSession}>
              {t.focusDock.pause}
            </button>
            <button className="primary-button" type="button" onClick={() => toggleTaskDone(activeFocusTask.id)}>
              {t.focusDock.complete}
            </button>
          </div>
        </div>
      )}

      {activeReminders.length > 0 && (
        <div className={`reminder-stack ${hasFocusDock ? "with-dock" : ""}`}>
          {activeReminders.map((reminder) => (
            <div className="reminder-card" key={reminder.id}>
              <button
                className="reminder-close"
                type="button"
                onClick={() => dismissReminder(reminder.id)}
                aria-label={t.reminders.closeAria}
              >
                ×
              </button>
              <strong>{reminder.label || t.reminders.defaultLabel}</strong>
              <h4>{reminder.task.title}</h4>
              <p>
                {reminder.message ||
                  `${reminder.task.startTime} • ${formatDisplayDate(reminder.task.date, t.locale)}`}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default App;
