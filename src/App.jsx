import { useEffect, useMemo, useRef, useState } from "react";
import "./App.css";
import { TRANSLATIONS } from "./i18n";
import ProjectsView from "./ProjectsView";
import { getDescendantIds } from "./projectUtils";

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
    startTime: task.startTime || "08:00",
    durationValue: Number(task.durationValue || 1),
    durationUnit: task.durationUnit || "hour",
    scheduleReminderEnabled: task.scheduleReminderEnabled !== false,
    remindBefore: Number(task.remindBefore ?? 10),
    focusReminderEnabled: task.focusReminderEnabled !== false,
    focusInterval: Number(task.focusInterval || 10),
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

function getNextWeekdayDate(baseDate, targetDay, forceNextWeek = false) {
  const current = baseDate.getDay() === 0 ? 7 : baseDate.getDay();
  let diff = targetDay - current;
  if (diff < 0 || diff === 0 || forceNextWeek) diff += 7;
  return addDays(baseDate, diff);
}

function parseDateFromText(originalText) {
  const today = new Date();
  const text = stripVietnamese(originalText);
  let date = new Date(today);

  const explicitDate = text.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{4}))?\b/);
  if (explicitDate) {
    const day = Number(explicitDate[1]);
    const month = Number(explicitDate[2]);
    const year = explicitDate[3] ? Number(explicitDate[3]) : today.getFullYear();
    return formatDateLocal(new Date(year, month - 1, day));
  }

  const vietnameseDate = text.match(/ngay\s+(\d{1,2})\s+thang\s+(\d{1,2})(?:\s+nam\s+(\d{4}))?/);
  if (vietnameseDate) {
    const day = Number(vietnameseDate[1]);
    const month = Number(vietnameseDate[2]);
    const year = vietnameseDate[3] ? Number(vietnameseDate[3]) : today.getFullYear();
    return formatDateLocal(new Date(year, month - 1, day));
  }

  const afterDays = text.match(/(?:sau\s+)?(\d+)\s+ngay\s+(?:nua)?/);
  if (afterDays) return formatDateLocal(addDays(today, Number(afterDays[1])));

  const afterWeeks = text.match(/(?:sau\s+)?(\d+)\s+tuan\s+(?:nua)?/);
  if (afterWeeks) return formatDateLocal(addDays(today, Number(afterWeeks[1]) * 7));

  const afterMonths = text.match(/(?:sau\s+)?(\d+)\s+thang\s+(?:nua)?/);
  if (afterMonths) return formatDateLocal(addMonths(today, Number(afterMonths[1])));

  if (text.includes("ngay kia") || text.includes("ngay mot")) {
    return formatDateLocal(addDays(today, 2));
  }

  if (text.includes("mai") || text.includes("ngay mai") || text.includes("tomorrow")) {
    return formatDateLocal(addDays(today, 1));
  }

  if (text.includes("hom nay") || text.includes("toi nay") || text.includes("sang nay") || text.includes("chieu nay") || text.includes("today") || text.includes("tonight")) {
    return formatDateLocal(today);
  }

  if (text.includes("dau tuan sau")) return formatDateLocal(startOfWeek(addDays(today, 7)));
  if (text.includes("giua tuan sau")) return formatDateLocal(addDays(startOfWeek(addDays(today, 7)), 2));
  if (text.includes("cuoi tuan sau")) return formatDateLocal(addDays(startOfWeek(addDays(today, 7)), 5));
  if (text.includes("cuoi tuan") || text.includes("weekend")) return formatDateLocal(addDays(startOfWeek(today), 5));
  if (text.includes("tuan sau") || text.includes("tuan toi") || text.includes("next week")) return formatDateLocal(addDays(today, 7));

  if (text.includes("dau thang sau")) return formatDateLocal(new Date(today.getFullYear(), today.getMonth() + 1, 1));
  if (text.includes("cuoi thang sau")) return formatDateLocal(new Date(today.getFullYear(), today.getMonth() + 2, 0));
  if (text.includes("cuoi thang")) return formatDateLocal(new Date(today.getFullYear(), today.getMonth() + 1, 0));

  const weekdays = [
    { keys: ["thu hai", "t2", "monday"], value: 1 },
    { keys: ["thu ba", "t3", "tuesday"], value: 2 },
    { keys: ["thu tu", "t4", "wednesday"], value: 3 },
    { keys: ["thu nam", "t5", "thursday"], value: 4 },
    { keys: ["thu sau", "t6", "friday"], value: 5 },
    { keys: ["thu bay", "t7", "saturday"], value: 6 },
    { keys: ["chu nhat", "cn", "sunday"], value: 7 },
  ];

  const matchedWeekday = weekdays.find((day) => day.keys.some((key) => text.includes(key)));
  if (matchedWeekday) {
    return formatDateLocal(getNextWeekdayDate(today, matchedWeekday.value, text.includes("tuan sau") || text.includes("next week")));
  }

  return formatDateLocal(date);
}

function parseTimeFromText(originalText) {
  const text = stripVietnamese(originalText);

  const enAmPm = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (enAmPm) {
    let hour = Number(enAmPm[1]);
    const minute = enAmPm[2] ? Number(enAmPm[2]) : 0;
    const period = enAmPm[3];
    if (period === "pm" && hour < 12) hour += 12;
    if (period === "am" && hour === 12) hour = 0;
    return `${pad2(Math.min(hour, 23))}:${pad2(Math.min(minute, 59))}`;
  }

  const hourMinute = text.match(/\b(\d{1,2})\s*(?:h|gio|:)\s*(\d{1,2})?\s*(sang|chieu|toi|dem|khuya)?\b/);
  if (hourMinute) {
    let hour = Number(hourMinute[1]);
    const minute = hourMinute[2] ? Number(hourMinute[2]) : 0;
    const period = hourMinute[3] || "";

    if ((period === "chieu" || period === "toi" || period === "dem") && hour < 12) hour += 12;
    if ((period === "sang") && hour === 12) hour = 0;

    return `${pad2(Math.min(hour, 23))}:${pad2(Math.min(minute, 59))}`;
  }

  const lucHour = text.match(/\bluc\s+(\d{1,2})\s*(sang|chieu|toi|dem|khuya)?\b/);
  if (lucHour) {
    let hour = Number(lucHour[1]);
    const period = lucHour[2] || "";
    if ((period === "chieu" || period === "toi" || period === "dem") && hour < 12) hour += 12;
    return `${pad2(Math.min(hour, 23))}:00`;
  }

  if (text.includes("sang som")) return "06:00";
  if (text.includes("dau gio chieu")) return "13:30";
  if (text.includes("cuoi gio chieu")) return "17:00";
  if (text.includes("nua dem") || text.includes("midnight")) return "00:00";
  if (text.includes("sang") || text.includes("morning")) return "08:00";
  if (text.includes("trua") || text.includes("noon")) return "12:00";
  if (text.includes("chieu") || text.includes("afternoon")) return "15:00";
  if (text.includes("toi") || text.includes("evening")) return "20:00";
  if (text.includes("khuya") || text.includes("night")) return "22:00";

  return "08:00";
}

function parseDurationFromText(originalText) {
  const text = stripVietnamese(originalText);

  if (text.includes("mot tieng ruoi") || text.includes("mot gio ruoi") || text.includes("1 tieng ruoi") || text.includes("1 gio ruoi")) {
    return { durationValue: 90, durationUnit: "minute" };
  }

  if (text.includes("nua tieng") || text.includes("nua gio") || text.includes("half an hour")) {
    return { durationValue: 30, durationUnit: "minute" };
  }

  const minuteMatch = text.match(/(?:trong|khoang|for)?\s*(\d+)\s*(?:phut|p|minutes?|mins?)\b/);
  if (minuteMatch) return { durationValue: Number(minuteMatch[1]), durationUnit: "minute" };

  const hourMatch = text.match(/(?:trong|khoang|for)?\s*(\d+)\s*(?:gio|tieng|hours?|hrs?)\b/);
  if (hourMatch) return { durationValue: Number(hourMatch[1]), durationUnit: "hour" };

  const dayMatch = text.match(/(?:trong|khoang|for)?\s*(\d+)\s*(?:ngay|days?)\b/);
  if (dayMatch) return { durationValue: Number(dayMatch[1]), durationUnit: "day" };

  return { durationValue: 1, durationUnit: "hour" };
}

function parseRepeatFromText(originalText) {
  const text = stripVietnamese(originalText);

  const customRepeat = text.match(/(?:moi|cach moi|every)\s+(\d+)\s*(phut|gio|tieng|ngay|tuan|thang|nam|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?)/);
  if (customRepeat) {
    const unitRaw = customRepeat[2].replace(/s$/, "");
    const unitMap = {
      phut: "minute",
      minute: "minute",
      min: "minute",
      gio: "hour",
      tieng: "hour",
      hour: "hour",
      hr: "hour",
      ngay: "day",
      day: "day",
      tuan: "week",
      week: "week",
      thang: "month",
      month: "month",
      nam: "year",
      year: "year",
    };

    return {
      repeatEnabled: true,
      repeatEvery: Number(customRepeat[1]),
      repeatUnit: unitMap[unitRaw] || "day",
    };
  }

  const onceEvery = text.match(/(\d+)\s*(phut|gio|tieng|ngay|tuan|thang|nam)\s+mot\s+lan/);
  if (onceEvery) {
    const unitRaw = onceEvery[2];
    const unitMap = {
      phut: "minute",
      gio: "hour",
      tieng: "hour",
      ngay: "day",
      tuan: "week",
      thang: "month",
      nam: "year",
    };

    return {
      repeatEnabled: true,
      repeatEvery: Number(onceEvery[1]),
      repeatUnit: unitMap[unitRaw] || "day",
    };
  }

  if (["moi ngay", "hang ngay", "ngay nao cung", "moi sang", "moi chieu", "moi toi", "every day", "daily"].some((key) => text.includes(key))) {
    return { repeatEnabled: true, repeatEvery: 1, repeatUnit: "day" };
  }

  if (["moi tuan", "hang tuan", "every week", "weekly"].some((key) => text.includes(key))) {
    return { repeatEnabled: true, repeatEvery: 1, repeatUnit: "week" };
  }

  if (["moi thang", "hang thang", "every month", "monthly"].some((key) => text.includes(key))) {
    return { repeatEnabled: true, repeatEvery: 1, repeatUnit: "month" };
  }

  if (["moi nam", "hang nam", "every year", "yearly"].some((key) => text.includes(key))) {
    return { repeatEnabled: true, repeatEvery: 1, repeatUnit: "year" };
  }

  return { repeatEnabled: false, repeatEvery: 1, repeatUnit: "day" };
}

function includesAny(text, keywords) {
  return keywords.some((keyword) => text.includes(keyword));
}

function parseTypeFromText(originalText) {
  const text = stripVietnamese(originalText);

  if (includesAny(text, ["deadline", "han nop", "han chot", "han cuoi", "nop bai", "nop kltn", "due date", "thesis"])) return "deadline";
  if (includesAny(text, ["hoc", "on", "on thi", "lam bai tap", "viet bao cao", "viet khoa luan", "ielts", "study", "exam", "english"])) return "study";
  if (includesAny(text, ["hop", "hen", "gap", "meeting", "phong van", "thuyet trinh", "bao ve", "call", "zoom"])) return "appointment";
  if (includesAny(text, ["don", "giat", "nau", "rua bat", "di cho", "do rac", "clean", "laundry"])) return "household";
  if (includesAny(text, ["di lam", "ca lam", "task cong ty", "bao cao cong viec", "hop cong ty", "work"])) return "work";
  if (includesAny(text, ["uong nuoc", "uong thuoc", "tap gym", "tap the duc", "chay bo", "yoga", "di kham", "water", "gym", "workout"])) return "health";
  if (includesAny(text, ["thanh toan", "dong tien", "chuyen khoan", "tra tien", "dong hoc phi", "tra no", "pay", "bill"])) return "finance";
  if (includesAny(text, ["di choi", "di an", "di cafe", "sinh nhat", "gap ban", "dinner", "coffee", "birthday"])) return "social";
  if (includesAny(text, ["du an", "prototype", "design", "test user", "khao sat", "bao cao du an", "project"])) return "project";

  return "personal";
}

function parsePriorityFromText(originalText) {
  const text = stripVietnamese(originalText);

  const isUrgent = includesAny(text, [
    "gap",
    "khan cap",
    "ngay",
    "ngay bay gio",
    "hom nay",
    "toi nay",
    "sang nay",
    "chieu nay",
    "mai",
    "deadline",
    "han chot",
    "han cuoi",
    "nop",
    "sap den han",
    "can lam ngay",
    "urgent",
    "asap",
  ]);

  const isImportant = includesAny(text, [
    "quan trong",
    "rat quan trong",
    "kltn",
    "khoa luan",
    "thi",
    "on thi",
    "bai thi",
    "phong van",
    "bao ve",
    "thuyet trinh",
    "deadline",
    "han nop",
    "du an",
    "bao cao",
    "nop bai",
    "hoc phi",
    "dong tien",
    "di kham",
    "uong thuoc",
    "important",
  ]);

  return { isUrgent, isImportant };
}

function parseLocationFromText(originalText) {
  const text = originalText.trim();
  const lower = stripVietnamese(text);

  if (lower.includes("online")) return "Online";
  if (lower.includes("zoom")) return "Zoom";
  if (lower.includes("google meet") || lower.includes("meet")) return "Google Meet";
  if (lower.includes("thu vien")) return "Thư viện";
  if (lower.includes("truong")) return "Trường";
  if (lower.includes("nha")) return "Nhà";
  if (lower.includes("ftu")) return "FTU";

  const locationMatch = text.match(/(?:ở|tại|ở tại)\s+(.+)$/i);
  if (locationMatch) {
    return locationMatch[1].trim();
  }

  return "";
}

function cleanTitle(originalText) {
  let title = originalText.trim();

  const removablePatterns = [
    /ngày\s+\d{1,2}\s+tháng\s+\d{1,2}(\s+năm\s+\d{4})?/gi,
    /\b\d{1,2}[\/\-]\d{1,2}([\/\-]\d{4})?\b/gi,
    /\b\d{1,2}\s*(h|giờ|:)\s*\d{0,2}\s*(sáng|chiều|tối|đêm|khuya)?\b/gi,
    /\blúc\s+\d{1,2}\s*(sáng|chiều|tối|đêm|khuya)?\b/gi,
    /\b(hôm nay|tối nay|sáng nay|chiều nay|ngày mai|sáng mai|chiều mai|tối mai|ngày kia|ngày mốt|tuần sau|tuần tới|đầu tuần sau|giữa tuần sau|cuối tuần sau|cuối tuần|đầu tháng sau|cuối tháng sau|cuối tháng)\b/gi,
    /\b(thứ hai|thứ ba|thứ tư|thứ năm|thứ sáu|thứ bảy|chủ nhật|t2|t3|t4|t5|t6|t7|cn)\b/gi,
    /\b(sau\s+\d+\s+(ngày|tuần|tháng)|\d+\s+(ngày|tuần|tháng)\s+nữa)\b/gi,
    /\b(mỗi|hằng|hàng)\s+\d*\s*(phút|giờ|tiếng|ngày|tuần|tháng|năm)?/gi,
    /\b\d+\s*(phút|giờ|tiếng|ngày|tuần|tháng|năm)\s+một\s+lần\b/gi,
    /\b(trong|khoảng)\s+\d+\s*(phút|giờ|tiếng|ngày)\b/gi,
    /\b(nửa tiếng|nửa giờ|một tiếng rưỡi|một giờ rưỡi)\b/gi,
    /\b(ở|tại|ở tại)\s+.+$/gi,
    /\b(gấp|khẩn cấp|quan trọng|rất quan trọng|urgent|asap|important)\b/gi,
  ];

  removablePatterns.forEach((pattern) => {
    title = title.replace(pattern, " ");
  });

  title = title.replace(/\s+/g, " ").trim();

  if (!title) return "Công việc mới";
  return title.charAt(0).toUpperCase() + title.slice(1);
}

function parseNaturalTask(text) {
  const duration = parseDurationFromText(text);
  const repeat = parseRepeatFromText(text);
  const priority = parsePriorityFromText(text);

  return {
    id: crypto.randomUUID(),
    title: cleanTitle(text),
    date: parseDateFromText(text),
    startTime: parseTimeFromText(text),
    ...duration,
    remindBefore: 10,
    ...repeat,
    type: parseTypeFromText(text),
    customType: "",
    location: parseLocationFromText(text),
    done: false,
    ...priority,
    focusInterval: 10,
    createdAt: new Date().toISOString(),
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

function getListItemsForRange(tasks, rangeMode, customStart, customEnd) {
  const { start, end } = getTaskRange(rangeMode, customStart, customEnd);
  const items = [];

  tasks.forEach((task) => {
    if (!task.repeatEnabled) {
      if (isDateBetween(task.date, start, end)) {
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
    const startDate = parseDateLocal(start);
    const endDate = parseDateLocal(end);
    let cursor = new Date(taskDate);
    let safety = 0;

    while (cursor < startDate && safety < 500) {
      cursor = getNextRepeatDate(cursor, task);
      safety += 1;
    }

    if (cursor <= endDate) {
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
      if (isDateBetween(task.date, startString, endString)) {
        occurrences.push({
          id: task.id,
          task,
          date: task.date,
          time: task.startTime,
          isOccurrence: false,
        });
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

function TaskCard({ item, t, onToggleDone, onStartFocus, onEditTask, onDeleteTask, activeFocusTaskId }) {
  const { task, date, time, isRepresentative } = item;
  const isFocusActive = activeFocusTaskId === task.id;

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

function TaskView({ title, emptyTitle, emptyDescription, items, mode, t, onToggleDone, onStartFocus, onEditTask, onDeleteTask, activeFocusTaskId }) {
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

  function handleCreateDraft() {
    if (!inputText.trim()) {
      alert(t.creator.alertEmpty);
      return;
    }

    setEditingTaskId(null);
    setDraftTask(parseNaturalTask(inputText));
  }

  function updateDraft(field, value) {
    setDraftTask((prev) => (prev ? { ...prev, [field]: value } : prev));
  }

  function saveDraft() {
    if (!draftTask) return;

    const normalizedTask = normalizeStoredTask(draftTask);

    if (editingTaskId) {
      setTasks((prev) =>
        prev.map((task) => (task.id === editingTaskId ? { ...normalizedTask, id: editingTaskId } : task))
      );
    } else {
      setTasks((prev) => [normalizedTask, ...prev]);
      setTaskRangeMode("today");
    }

    setInputText("");
    setDraftTask(null);
    setEditingTaskId(null);
  }

  function cancelDraft() {
    setDraftTask(null);
    setEditingTaskId(null);
  }

  function startEditTask(taskId) {
    const taskToEdit = tasks.find((task) => task.id === taskId);
    if (!taskToEdit) return;

    setDraftTask({ ...taskToEdit });
    setEditingTaskId(taskId);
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
    const endAt = new Date(now.getTime() + getDurationInMinutes(task) * 60000);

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

  function handleUseExample(example) {
    setInputText(example);
    setEditingTaskId(null);
    setDraftTask(parseNaturalTask(example));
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
              <div className="card-head">
                <div>
                  <span className="step-label">{t.creator.step1}</span>
                  <h2>{t.creator.inputTitle}</h2>
                  <p>{t.creator.inputDesc}</p>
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

              <div className="input-footer">
                <div className="button-row">
                  <button className="primary-button" type="button" onClick={handleCreateDraft}>
                    {t.creator.createDraft}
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

                  <div className="form-grid two">
                    <label>
                      {t.creator.fieldDate}
                      <input
                        type="date"
                        value={draftTask.date}
                        onChange={(event) => updateDraft("date", event.target.value)}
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

                  <div className="focus-setting-box">
                    <div>
                      <strong>{t.creator.focusBoxTitle}</strong>
                      <p>{t.creator.focusBoxDesc}</p>
                    </div>
                    <select
                      aria-label={t.creator.focusBoxTitle}
                      value={draftTask.focusInterval}
                      onChange={(event) => updateDraft("focusInterval", Number(event.target.value))}
                    >
                      {[3, 5, 10, 15, 20, 30].map((m) => (
                        <option key={m} value={m}>
                          {t.creator.focusEvery(m)}
                        </option>
                      ))}
                    </select>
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
                      {editingTaskId ? t.creator.saveEdit : t.creator.saveNew}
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
