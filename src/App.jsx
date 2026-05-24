import { useEffect, useMemo, useState } from "react";
import "./App.css";

const STORAGE_KEY = "planease_tasks";
const NOTIFIED_KEY = "planease_notified_tasks";
const FEEDBACK_KEY = "planease_feedback";
const FOCUS_SESSION_KEY = "planease_focus_session";
const OWNER_EMAIL = "quynhchipt.ftu@gmail.com";

const TASK_TYPES = [
  { value: "deadline", label: "Deadline" },
  { value: "study", label: "Học tập" },
  { value: "appointment", label: "Lịch hẹn" },
  { value: "household", label: "Việc nhà" },
  { value: "personal", label: "Cá nhân" },
  { value: "work", label: "Công việc" },
  { value: "health", label: "Sức khỏe" },
  { value: "finance", label: "Tài chính" },
  { value: "social", label: "Bạn bè / xã hội" },
  { value: "project", label: "Dự án" },
  { value: "custom", label: "Tự nhập loại khác" },
];

const REMIND_OPTIONS = [
  { value: 0, label: "Đúng giờ" },
  { value: 5, label: "Trước 5 phút" },
  { value: 10, label: "Trước 10 phút" },
  { value: 15, label: "Trước 15 phút" },
  { value: 30, label: "Trước 30 phút" },
  { value: 60, label: "Trước 1 giờ" },
  { value: 1440, label: "Trước 1 ngày" },
];

const WEEKDAY_LABELS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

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

function isDateBetween(dateString, startString, endString) {
  const value = parseDateLocal(dateString).getTime();
  const start = parseDateLocal(startString).getTime();
  const end = parseDateLocal(endString).getTime();
  return value >= start && value <= end;
}

function formatDisplayDate(dateString) {
  const date = parseDateLocal(dateString);
  return date.toLocaleDateString("vi-VN", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function formatShortDate(dateString) {
  const date = parseDateLocal(dateString);
  return date.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
  });
}

function getTaskTypeLabel(task) {
  if (task.type === "custom" && task.customType) return task.customType;
  return TASK_TYPES.find((type) => type.value === task.type)?.label || "Khác";
}

function getDurationLabel(task) {
  const unitMap = {
    minute: "phút",
    hour: "giờ",
    day: "ngày",
  };

  return `${task.durationValue || 1} ${unitMap[task.durationUnit] || "giờ"}`;
}


function getDurationInMinutes(task) {
  const value = Number(task.durationValue || 1);

  if (task.durationUnit === "minute") return value;
  if (task.durationUnit === "day") return value * 24 * 60;

  return value * 60;
}

function getTaskStartDateTime(task) {
  return new Date(`${task.date || formatDateLocal(new Date())}T${task.startTime || "08:00"}`);
}

function getTaskEndDateTime(task) {
  return new Date(getTaskStartDateTime(task).getTime() + getDurationInMinutes(task) * 60000);
}

function formatClockFromDate(value) {
  const date = new Date(value);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function getRepeatLabel(task) {
  if (!task.repeatEnabled) return "";
  const unitMap = {
    minute: "phút",
    hour: "giờ",
    day: "ngày",
    week: "tuần",
    month: "tháng",
    year: "năm",
  };

  return `Lặp lại mỗi ${task.repeatEvery || 1} ${unitMap[task.repeatUnit] || "ngày"}`;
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
    title: task.title || "Công việc chưa đặt tên",
    date: task.date || formatDateLocal(new Date()),
    startTime: task.startTime || "08:00",
    durationValue: Number(task.durationValue || 1),
    durationUnit: task.durationUnit || "hour",
    remindBefore: Number(task.remindBefore || 10),
    repeatEnabled: Boolean(task.repeatEnabled),
    repeatEvery: Number(task.repeatEvery || 1),
    repeatUnit: task.repeatUnit || "day",
    type: task.type || "personal",
    customType: task.customType || "",
    location: task.location || "",
    done: Boolean(task.done),
    isUrgent: Boolean(task.isUrgent),
    isImportant: Boolean(task.isImportant),
    focusInterval: Number(task.focusInterval || 10),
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

  if (text.includes("mai") || text.includes("ngay mai")) {
    return formatDateLocal(addDays(today, 1));
  }

  if (text.includes("hom nay") || text.includes("toi nay") || text.includes("sang nay") || text.includes("chieu nay")) {
    return formatDateLocal(today);
  }

  if (text.includes("dau tuan sau")) return formatDateLocal(startOfWeek(addDays(today, 7)));
  if (text.includes("giua tuan sau")) return formatDateLocal(addDays(startOfWeek(addDays(today, 7)), 2));
  if (text.includes("cuoi tuan sau")) return formatDateLocal(addDays(startOfWeek(addDays(today, 7)), 5));
  if (text.includes("cuoi tuan")) return formatDateLocal(addDays(startOfWeek(today), 5));
  if (text.includes("tuan sau") || text.includes("tuan toi")) return formatDateLocal(addDays(today, 7));

  if (text.includes("dau thang sau")) return formatDateLocal(new Date(today.getFullYear(), today.getMonth() + 1, 1));
  if (text.includes("cuoi thang sau")) return formatDateLocal(new Date(today.getFullYear(), today.getMonth() + 2, 0));
  if (text.includes("cuoi thang")) return formatDateLocal(new Date(today.getFullYear(), today.getMonth() + 1, 0));

  const weekdays = [
    { keys: ["thu hai", "t2"], value: 1 },
    { keys: ["thu ba", "t3"], value: 2 },
    { keys: ["thu tu", "t4"], value: 3 },
    { keys: ["thu nam", "t5"], value: 4 },
    { keys: ["thu sau", "t6"], value: 5 },
    { keys: ["thu bay", "t7"], value: 6 },
    { keys: ["chu nhat", "cn"], value: 7 },
  ];

  const matchedWeekday = weekdays.find((day) => day.keys.some((key) => text.includes(key)));
  if (matchedWeekday) {
    return formatDateLocal(getNextWeekdayDate(today, matchedWeekday.value, text.includes("tuan sau")));
  }

  return formatDateLocal(date);
}

function parseTimeFromText(originalText) {
  const text = stripVietnamese(originalText);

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
  if (text.includes("nua dem")) return "00:00";
  if (text.includes("sang")) return "08:00";
  if (text.includes("trua")) return "12:00";
  if (text.includes("chieu")) return "15:00";
  if (text.includes("toi")) return "20:00";
  if (text.includes("khuya")) return "22:00";

  return "08:00";
}

function parseDurationFromText(originalText) {
  const text = stripVietnamese(originalText);

  if (text.includes("mot tieng ruoi") || text.includes("mot gio ruoi") || text.includes("1 tieng ruoi") || text.includes("1 gio ruoi")) {
    return { durationValue: 90, durationUnit: "minute" };
  }

  if (text.includes("nua tieng") || text.includes("nua gio")) {
    return { durationValue: 30, durationUnit: "minute" };
  }

  const minuteMatch = text.match(/(?:trong|khoang)?\s*(\d+)\s*(?:phut|p)\b/);
  if (minuteMatch) return { durationValue: Number(minuteMatch[1]), durationUnit: "minute" };

  const hourMatch = text.match(/(?:trong|khoang)?\s*(\d+)\s*(?:gio|tieng)\b/);
  if (hourMatch) return { durationValue: Number(hourMatch[1]), durationUnit: "hour" };

  const dayMatch = text.match(/(?:trong|khoang)?\s*(\d+)\s*ngay\b/);
  if (dayMatch) return { durationValue: Number(dayMatch[1]), durationUnit: "day" };

  return { durationValue: 1, durationUnit: "hour" };
}

function parseRepeatFromText(originalText) {
  const text = stripVietnamese(originalText);

  const customRepeat = text.match(/(?:moi|cach moi)\s+(\d+)\s*(phut|gio|tieng|ngay|tuan|thang|nam)/);
  if (customRepeat) {
    const unitRaw = customRepeat[2];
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

  if (["moi ngay", "hang ngay", "hang ngay", "ngay nao cung", "moi sang", "moi chieu", "moi toi"].some((key) => text.includes(key))) {
    return { repeatEnabled: true, repeatEvery: 1, repeatUnit: "day" };
  }

  if (["moi tuan", "hang tuan", "hang tuan"].some((key) => text.includes(key))) {
    return { repeatEnabled: true, repeatEvery: 1, repeatUnit: "week" };
  }

  if (["moi thang", "hang thang", "hang thang"].some((key) => text.includes(key))) {
    return { repeatEnabled: true, repeatEvery: 1, repeatUnit: "month" };
  }

  if (["moi nam", "hang nam", "hang nam"].some((key) => text.includes(key))) {
    return { repeatEnabled: true, repeatEvery: 1, repeatUnit: "year" };
  }

  return { repeatEnabled: false, repeatEvery: 1, repeatUnit: "day" };
}

function includesAny(text, keywords) {
  return keywords.some((keyword) => text.includes(keyword));
}

function parseTypeFromText(originalText) {
  const text = stripVietnamese(originalText);

  if (includesAny(text, ["deadline", "han nop", "han chot", "han cuoi", "nop bai", "nop kltn", "due date"])) return "deadline";
  if (includesAny(text, ["hoc", "on", "on thi", "lam bai tap", "viet bao cao", "viet khoa luan", "ielts"])) return "study";
  if (includesAny(text, ["hop", "hen", "gap", "meeting", "phong van", "thuyet trinh", "bao ve", "call", "zoom"])) return "appointment";
  if (includesAny(text, ["don", "giat", "nau", "rua bat", "di cho", "do rac"])) return "household";
  if (includesAny(text, ["di lam", "ca lam", "task cong ty", "bao cao cong viec", "hop cong ty"])) return "work";
  if (includesAny(text, ["uong nuoc", "uong thuoc", "tap gym", "tap the duc", "chay bo", "yoga", "di kham"])) return "health";
  if (includesAny(text, ["thanh toan", "dong tien", "chuyen khoan", "tra tien", "dong hoc phi", "tra no"])) return "finance";
  if (includesAny(text, ["di choi", "di an", "di cafe", "sinh nhat", "gap ban"])) return "social";
  if (includesAny(text, ["du an", "prototype", "design", "test user", "khao sat", "bao cao du an"])) return "project";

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

function buildPriorityGroups(items) {
  return [
    {
      key: "urgent-important",
      title: "Gấp & quan trọng",
      description: "Nên làm trước",
      items: items.filter((item) => item.task.isUrgent && item.task.isImportant),
    },
    {
      key: "important-not-urgent",
      title: "Quan trọng, chưa gấp",
      description: "Lên kế hoạch sớm",
      items: items.filter((item) => !item.task.isUrgent && item.task.isImportant),
    },
    {
      key: "urgent-not-important",
      title: "Gấp, ít quan trọng",
      description: "Xử lý nhanh nếu còn thời gian",
      items: items.filter((item) => item.task.isUrgent && !item.task.isImportant),
    },
    {
      key: "not-urgent-not-important",
      title: "Không gấp, không quá quan trọng",
      description: "Làm sau hoặc cân nhắc bỏ bớt",
      items: items.filter((item) => !item.task.isUrgent && !item.task.isImportant),
    },
  ];
}

function buildCategoryGroups(items) {
  return TASK_TYPES.map((type) => ({
    ...type,
    items: items.filter((item) => item.task.type === type.value),
  })).filter((group) => group.items.length > 0);
}

function EmptyState({ title, description }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">✦</div>
      <h4>{title}</h4>
      <p>{description}</p>
    </div>
  );
}

function TaskCard({ item, onToggleDone, onStartFocus, onEditTask, onDeleteTask, activeFocusTaskId }) {
  const { task, date, time, isRepresentative } = item;
  const isFocusActive = activeFocusTaskId === task.id;

  return (
    <article className={`task-card type-${task.type} ${task.done ? "done" : ""} ${isFocusActive ? "focus-active" : ""}`}>
      <div className="task-card-main">
        <label className="done-toggle">
          <input
            type="checkbox"
            checked={Boolean(task.done)}
            onChange={() => onToggleDone(task.id)}
          />
          <span>{task.done ? "Đã xong" : "Đánh dấu xong"}</span>
        </label>

        <div className="task-content">
          <div className="task-title-row">
            <h4 className="task-title">{task.title}</h4>
            {task.done && <span className="done-badge">Đã xong</span>}
            {isFocusActive && <span className="focus-badge">Đang tập trung</span>}
          </div>

          <div className="task-meta">
            <span>{time || task.startTime}</span>
            <span>{formatDisplayDate(date || task.date)}</span>
            <span>{getDurationLabel(task)}</span>
            <span>{getTaskTypeLabel(task)}</span>
            {task.location && <span>{task.location}</span>}
          </div>

          <div className="task-badges">
            {isRepresentative && task.repeatEnabled && (
              <span className="repeat-badge">{getRepeatLabel(task)}</span>
            )}
            {task.isUrgent && <span className="urgent-badge">Gấp</span>}
            {task.isImportant && <span className="important-badge">Quan trọng</span>}
            <span className="soft-badge">Nhắc tập trung mỗi {task.focusInterval || 10} phút</span>
          </div>

          <div className="task-actions">
            {!task.done && (
              <button
                className={isFocusActive ? "focus-button active" : "focus-button"}
                type="button"
                onClick={() => onStartFocus(task.id)}
              >
                {isFocusActive ? "Đang chạy phiên tập trung" : "Bắt đầu tập trung"}
              </button>
            )}

            <button
              className="edit-task-button"
              type="button"
              onClick={() => onEditTask(task.id)}
            >
              Sửa lịch
            </button>

            <button
              className="delete-task-button"
              type="button"
              aria-label={`Xóa lịch ${task.title}`}
              onClick={() => onDeleteTask(task.id)}
            >
              ×
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

function TaskView({ title, subtitle, items, mode, onToggleDone, onStartFocus, onEditTask, onDeleteTask, activeFocusTaskId }) {
  if (!items.length) {
    return (
      <section className="task-section">
        <div className="section-heading compact">
          <div>
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
        </div>
        <EmptyState
          title="Chưa có công việc trong phần này"
          description="Bạn có thể đổi bộ lọc thời gian hoặc tạo thêm công việc mới."
        />
      </section>
    );
  }

  if (mode === "priority") {
    const groups = buildPriorityGroups(items);

    return (
      <section className="task-section">
        <div className="section-heading compact">
          <div>
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
        </div>

        <div className="priority-matrix">
          {groups.map((group) => (
            <div className={`priority-quadrant ${group.key}`} key={group.key}>
              <div className="priority-head">
                <h4>{group.title}</h4>
                <span>{group.items.length} việc</span>
              </div>
              <p>{group.description}</p>
              <div className="mini-task-list">
                {group.items.length ? (
                  group.items.map((item) => (
                    <TaskCard
                      key={item.id}
                      item={item}
                      onToggleDone={onToggleDone}
                      onStartFocus={onStartFocus}
                      onEditTask={onEditTask}
                      onDeleteTask={onDeleteTask}
                      activeFocusTaskId={activeFocusTaskId}
                    />
                  ))
                ) : (
                  <p className="small-muted">Chưa có việc ở nhóm này.</p>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (mode === "category") {
    const groups = buildCategoryGroups(items);

    return (
      <section className="task-section">
        <div className="section-heading compact">
          <div>
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
        </div>

        <div className="category-groups">
          {groups.map((group) => (
            <div className="category-group-card" key={group.value}>
              <div className="category-head">
                <h4>{group.label}</h4>
                <span>{group.items.length} việc</span>
              </div>
              <div className="task-list">
                {group.items.map((item) => (
                  <TaskCard
                    key={item.id}
                    item={item}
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
      <div className="section-heading compact">
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>

      <div className="task-list">
        {items.map((item) => (
          <TaskCard
            key={item.id}
            item={item}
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
  const [activePage, setActivePage] = useState("home");
  const [inputText, setInputText] = useState("");
  const [draftTask, setDraftTask] = useState(null);
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [feedbacks, setFeedbacks] = useState([]);
  const [feedbackForm, setFeedbackForm] = useState({ name: "", email: "", message: "" });
  const [notificationStatus, setNotificationStatus] = useState("Chưa bật thông báo");
  const [activeReminders, setActiveReminders] = useState([]);
  const [activeFocusSession, setActiveFocusSession] = useState(null);
  const [taskRangeMode, setTaskRangeMode] = useState("today");
  const [taskViewMode, setTaskViewMode] = useState("time");
  const [customRangeStart, setCustomRangeStart] = useState(formatDateLocal(new Date()));
  const [customRangeEnd, setCustomRangeEnd] = useState(formatDateLocal(new Date()));
  const [calendarView, setCalendarView] = useState("week");
  const [calendarDate, setCalendarDate] = useState(formatDateLocal(new Date()));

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
        if (task.done) return;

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
      alert("Bạn nhập một câu nhắc việc trước nhé.");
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

    const confirmed = window.confirm(`Bạn có chắc muốn xóa lịch "${taskToDelete.title}" không?`);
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
        label: "Đã bắt đầu phiên tập trung",
        message: `Trong phiên này, PlanEase sẽ kéo bạn về lại việc chính mỗi ${task.focusInterval || 10} phút.`,
      },
      ...prev,
    ].slice(0, 6));
  }

  function stopFocusSession() {
    setActiveFocusSession(null);
  }


  async function requestNotificationPermission() {
    if (!("Notification" in window)) {
      setNotificationStatus("Trình duyệt này chưa hỗ trợ thông báo.");
      return;
    }

    const permission = await Notification.requestPermission();

    if (permission === "granted") {
      setNotificationStatus("Đã bật thông báo");
      new Notification("PlanEase đã sẵn sàng nhắc việc", {
        body: "Bạn có thể bấm Test thông báo để kiểm tra thêm.",
      });
    } else {
      setNotificationStatus("Thông báo chưa được cho phép");
    }
  }

  function testNotification() {
    if (!("Notification" in window)) {
      alert("Trình duyệt này chưa hỗ trợ thông báo.");
      return;
    }

    if (Notification.permission !== "granted") {
      alert("Bạn cần bấm 'Bật thông báo' và chọn Cho phép trước.");
      return;
    }

    new Notification("Test thông báo PlanEase", {
      body: "Nếu bạn thấy thông báo này là phần nhắc việc đang hoạt động.",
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

    const subject = encodeURIComponent("Góp ý từ người dùng PlanEase");
    const body = encodeURIComponent(
      `Tên: ${feedbackForm.name}\nEmail: ${feedbackForm.email}\n\nNội dung góp ý:\n${feedbackForm.message}`
    );

    window.location.href = `mailto:${OWNER_EMAIL}?subject=${subject}&body=${body}`;
  }

  function changeCalendar(direction) {
    const date = parseDateLocal(calendarDate);

    if (direction === "today") {
      setCalendarDate(formatDateLocal(new Date()));
      return;
    }

    const multiplier = direction === "next" ? 1 : -1;

    if (calendarView === "day") date.setDate(date.getDate() + multiplier);
    if (calendarView === "week") date.setDate(date.getDate() + 7 * multiplier);
    if (calendarView === "month") date.setMonth(date.getMonth() + multiplier);

    setCalendarDate(formatDateLocal(date));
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

  function renderNav() {
    const pages = [
      { key: "home", label: "Trang chính" },
      { key: "guide", label: "Hướng dẫn" },
      { key: "calendar", label: "Calendar" },
      { key: "contact", label: "Liên hệ" },
    ];

    return (
      <nav className="top-nav">
        <button className="brand" onClick={() => setActivePage("home")}>
          <span className="brand-mark">P</span>
          <span>PlanEase</span>
        </button>

        <div className="nav-links">
          {pages.map((page) => (
            <button
              key={page.key}
              className={activePage === page.key ? "active" : ""}
              onClick={() => setActivePage(page.key)}
            >
              {page.label}
            </button>
          ))}
        </div>
      </nav>
    );
  }

  function renderHome() {
    return (
      <>
        <section className="hero-banner">
          <div className="hero-bg-layer" aria-hidden="true">
            <div className="hero-orb orb-1"></div>
            <div className="hero-orb orb-2"></div>
            <div className="hero-orb orb-3"></div>

            <div className="hero-floating-card floating-top">
              <strong>3h chiều</strong>
              <span>Họp nhóm ở thư viện</span>
            </div>

            <div className="hero-floating-card floating-middle">
              <span className="mini-chip">Lịch nháp</span>
              <h3>Ngày kia nộp KLTN</h3>
              <p>08:00 • Deadline • Quan trọng</p>
            </div>

            <div className="hero-floating-card floating-bottom-left">
              <strong>9h tối</strong>
              <span>Học IELTS</span>
            </div>

            <div className="hero-floating-card floating-bottom-right">
              <strong>Mỗi 30 phút</strong>
              <span>Uống nước</span>
            </div>

            <div className="happy-mark mark-1">✦</div>
            <div className="happy-mark mark-2">✿</div>
            <div className="happy-mark mark-3">☻</div>
          </div>

          <div className="hero-content-card">
            <span className="eyebrow">Tạo lịch nhanh • giữ mạch tập trung</span>

            <h1>
              Gõ một câu,
              <br />
              bắt đầu một việc,
              <br />
              rồi để PlanEase kéo bạn về đúng hướng.
            </h1>

            <p>
              Dành cho những lúc bạn đang làm việc nhưng rất dễ bị cuốn sang tin nhắn, research hoặc tab khác.
              PlanEase giúp tạo lịch nhanh, rồi nhắc lại trong phiên làm việc để bạn không quên mình đang làm gì.
            </p>

            <div className="hero-actions">
              <button
                className="primary-button"
                onClick={() => document.getElementById("task-input")?.focus()}
              >
                Tạo lịch ngay
              </button>

              <button
                className="secondary-button"
                onClick={() => setActivePage("guide")}
              >
                Xem cách dùng
              </button>
            </div>

            <div className="hero-stats">
              <div>
                <strong>{todayActiveCount}</strong>
                <span>việc hôm nay</span>
              </div>
              <div>
                <strong>{tasks.filter((task) => !task.done).length}</strong>
                <span>việc chưa xong</span>
              </div>
              <div>
                <strong>{importantActiveCount}</strong>
                <span>việc cần giữ mạch</span>
              </div>
            </div>
          </div>
        </section>

        <section className="focus-purpose-card">
          <div>
            <span className="section-kicker">Điểm khác biệt</span>
            <h2>PlanEase không chỉ để “ghi lịch”, mà để giữ bạn ở đúng việc đang làm.</h2>
            <p>
              Khi bắt đầu một task, bạn có thể bật phiên tập trung. Trong thời lượng đã đặt, web sẽ nhắc lại theo chu kỳ
              để kéo bạn về việc chính nếu bạn bị cuốn sang nhắn tin, research, đọc thêm hoặc mở tab khác.
            </p>
          </div>
          <div className="focus-purpose-steps">
            <span>1. Gõ nhanh việc cần làm</span>
            <span>2. Xác nhận lịch nháp</span>
            <span>3. Bấm “Bắt đầu tập trung”</span>
            <span>4. Nhận nhắc lại trong phiên làm việc</span>
          </div>
        </section>

        <section className="creator-grid">
          <div className="card input-card">
            <div className="section-heading">
              <div>
                <span className="section-kicker">Bước 1</span>
                <h2>Nhập câu nhắc việc</h2>
                <p>Viết tự nhiên như bạn đang nhắn tin cho chính mình.</p>
              </div>
            </div>

            <textarea
              id="task-input"
              value={inputText}
              onChange={(event) => setInputText(event.target.value)}
              placeholder="Ví dụ: Sáng mai ôn thi trong 2 tiếng ở thư viện"
              rows={5}
            />

            <div className="example-chips">
              {[
                "9h tối mỗi ngày học tiếng Anh",
                "Ngày kia nộp KLTN",
                "Mỗi 30 phút uống nước",
                "3h chiều họp nhóm ở thư viện",
              ].map((example) => (
                <button key={example} onClick={() => setInputText(example)}>
                  {example}
                </button>
              ))}
            </div>

            <div className="button-row">
              <button className="primary-button" onClick={handleCreateDraft}>
                Tạo lịch nháp
              </button>
              <button className="secondary-button" onClick={requestNotificationPermission}>
                Bật thông báo
              </button>
              <button className="ghost-button" onClick={testNotification}>
                Test thông báo
              </button>
            </div>

            <p className="status-text">{notificationStatus}</p>
          </div>

          <div className="card draft-card" id="draft-editor">
            <div className="section-heading">
              <div>
                <span className="section-kicker">Bước 2</span>
                <h2>{editingTaskId ? "Sửa lịch đã lưu" : "Kiểm tra trước khi lưu"}</h2>
                <p>
                  {editingTaskId
                    ? "Bạn đang chỉnh sửa một lịch đã lưu. Bấm Lưu thay đổi để cập nhật lại lịch."
                    : "PlanEase không tự lưu ngay. Bạn có thể sửa lại nếu app hiểu chưa đúng."}
                </p>
              </div>
            </div>

            {!draftTask ? (
              <EmptyState
                title="Chưa có lịch nháp"
                description="Nhập một câu nhắc việc rồi bấm Tạo lịch nháp để xem bản phân tích."
              />
            ) : (
              <div className="draft-form">
                <label>
                  Tên công việc
                  <input
                    value={draftTask.title}
                    onChange={(event) => updateDraft("title", event.target.value)}
                  />
                </label>

                <div className="form-grid two">
                  <label>
                    Ngày
                    <input
                      type="date"
                      value={draftTask.date}
                      onChange={(event) => updateDraft("date", event.target.value)}
                    />
                  </label>
                  <label>
                    Giờ bắt đầu
                    <input
                      type="time"
                      value={draftTask.startTime}
                      onChange={(event) => updateDraft("startTime", event.target.value)}
                    />
                  </label>
                </div>

                <div className="form-grid three">
                  <label>
                    Thời lượng
                    <input
                      type="number"
                      min="1"
                      value={draftTask.durationValue}
                      onChange={(event) => updateDraft("durationValue", Number(event.target.value))}
                    />
                  </label>
                  <label>
                    Đơn vị
                    <select
                      value={draftTask.durationUnit}
                      onChange={(event) => updateDraft("durationUnit", event.target.value)}
                    >
                      <option value="minute">Phút</option>
                      <option value="hour">Giờ</option>
                      <option value="day">Ngày</option>
                    </select>
                  </label>
                  <label>
                    Nhắc trước
                    <select
                      value={draftTask.remindBefore}
                      onChange={(event) => updateDraft("remindBefore", Number(event.target.value))}
                    >
                      {REMIND_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="focus-setting-box">
                  <div>
                    <strong>Chống lạc việc khi đang làm</strong>
                    <p>Trong phiên tập trung, PlanEase sẽ nhắc lại theo chu kỳ để kéo bạn về đúng việc chính.</p>
                  </div>
                  <label>
                    Nhắc tập trung mỗi
                    <select
                      value={draftTask.focusInterval}
                      onChange={(event) => updateDraft("focusInterval", Number(event.target.value))}
                    >
                      <option value={3}>3 phút</option>
                      <option value={5}>5 phút</option>
                      <option value={10}>10 phút</option>
                      <option value={15}>15 phút</option>
                      <option value={20}>20 phút</option>
                      <option value={30}>30 phút</option>
                    </select>
                  </label>
                </div>

                <div className="form-grid two">
                  <label>
                    Loại công việc
                    <select
                      value={draftTask.type}
                      onChange={(event) => updateDraft("type", event.target.value)}
                    >
                      {TASK_TYPES.map((type) => (
                        <option key={type.value} value={type.value}>
                          {type.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Địa điểm
                    <input
                      value={draftTask.location}
                      onChange={(event) => updateDraft("location", event.target.value)}
                      placeholder="Ví dụ: thư viện, FTU, Zoom"
                    />
                  </label>
                </div>

                {draftTask.type === "custom" && (
                  <label>
                    Tên loại tự nhập
                    <input
                      value={draftTask.customType}
                      onChange={(event) => updateDraft("customType", event.target.value)}
                      placeholder="Ví dụ: CLB, thực tập, khóa luận"
                    />
                  </label>
                )}

                <div className="repeat-box">
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={draftTask.repeatEnabled}
                      onChange={(event) => updateDraft("repeatEnabled", event.target.checked)}
                    />
                    <span>Lặp lại theo chu kỳ</span>
                  </label>

                  {draftTask.repeatEnabled && (
                    <div className="form-grid two">
                      <label>
                        Mỗi
                        <input
                          type="number"
                          min="1"
                          value={draftTask.repeatEvery}
                          onChange={(event) => updateDraft("repeatEvery", Number(event.target.value))}
                        />
                      </label>
                      <label>
                        Đơn vị lặp
                        <select
                          value={draftTask.repeatUnit}
                          onChange={(event) => updateDraft("repeatUnit", event.target.value)}
                        >
                          <option value="minute">Phút</option>
                          <option value="hour">Giờ</option>
                          <option value="day">Ngày</option>
                          <option value="week">Tuần</option>
                          <option value="month">Tháng</option>
                          <option value="year">Năm</option>
                        </select>
                      </label>
                    </div>
                  )}
                </div>

                <div className="priority-edit-row">
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={draftTask.isUrgent}
                      onChange={(event) => updateDraft("isUrgent", event.target.checked)}
                    />
                    <span>Công việc gấp</span>
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={draftTask.isImportant}
                      onChange={(event) => updateDraft("isImportant", event.target.checked)}
                    />
                    <span>Công việc quan trọng</span>
                  </label>
                </div>

                <div className="button-row">
                  <button className="primary-button" onClick={saveDraft}>
                    {editingTaskId ? "Lưu thay đổi" : "Xác nhận và lưu"}
                  </button>
                  <button className="secondary-button" onClick={cancelDraft}>
                    {editingTaskId ? "Hủy chỉnh sửa" : "Hủy lịch nháp"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="card task-board">
          <div className="section-heading">
            <div>
              <span className="section-kicker">Theo dõi</span>
              <h2>Lịch & công việc của bạn</h2>
              <p>Lọc theo thời gian, rồi chọn cách xem phù hợp với việc bạn đang cần xử lý.</p>
            </div>
          </div>

          <div className="task-toolbar">
            <div>
              <span className="toolbar-label">Khoảng thời gian</span>
              <div className="segmented-control">
                {[
                  ["today", "Hôm nay"],
                  ["week", "Tuần này"],
                  ["month", "Tháng này"],
                  ["all", "Tất cả"],
                  ["custom", "Tùy chọn"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    className={taskRangeMode === value ? "active" : ""}
                    onClick={() => setTaskRangeMode(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="toolbar-label">Kiểu xem</span>
              <div className="segmented-control">
                {[
                  ["time", "Theo thời gian"],
                  ["priority", "Theo ưu tiên"],
                  ["category", "Nhóm hoạt động"],
                ].map(([value, label]) => (
                  <button
                    key={value}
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
                Từ ngày
                <input
                  type="date"
                  value={customRangeStart}
                  onChange={(event) => setCustomRangeStart(event.target.value)}
                />
              </label>
              <label>
                Đến ngày
                <input
                  type="date"
                  value={customRangeEnd}
                  onChange={(event) => setCustomRangeEnd(event.target.value)}
                />
              </label>
            </div>
          )}

          <TaskView
            title="Công việc đang làm"
            subtitle={`${activeListItems.length} việc cần xử lý trong bộ lọc hiện tại.`}
            items={activeListItems}
            mode={taskViewMode}
            onToggleDone={toggleTaskDone}
            onStartFocus={startFocusSession}
            onEditTask={startEditTask}
            onDeleteTask={deleteTask}
            activeFocusTaskId={activeFocusSession?.taskId}
          />

          <TaskView
            title="Công việc đã xong"
            subtitle={`${doneListItems.length} việc đã hoàn thành trong bộ lọc hiện tại.`}
            items={doneListItems}
            mode={taskViewMode}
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
    const examples = [
      "Sáng mai ôn thi trong 2 tiếng",
      "9h tối mỗi ngày học tiếng Anh",
      "Ngày kia nộp KLTN",
      "Mỗi 30 phút uống nước",
      "3h chiều họp nhóm ở thư viện",
      "Tuần sau làm prototype dự án",
    ];

    return (
      <section className="guide-page">
        <div className="guide-hero card">
          <div>
            <span className="section-kicker">Hướng dẫn</span>
            <h1>Dùng PlanEase thế nào để đỡ lạc việc khi đang làm?</h1>
            <p>
              PlanEase phù hợp với người dễ quên mình đang làm gì khi bị tin nhắn, research hoặc tab khác kéo đi.
              Bạn chỉ cần gõ việc, kiểm tra lịch nháp, lưu lại và bật phiên tập trung khi bắt đầu làm.
            </p>
          </div>
        </div>

        <div className="important-note-card">
          <div className="note-icon">!</div>
          <div>
            <h2>Lưu ý quan trọng trước khi dùng</h2>
            <p>
              PlanEase bản MVP lưu dữ liệu ngay trên trình duyệt của bạn. Tải lại trang hoặc
              tắt máy rồi mở lại vẫn còn dữ liệu nếu bạn dùng cùng trình duyệt và cùng địa chỉ web.
            </p>

            <div className="note-grid">
              <div>
                <strong>Nên làm</strong>
                <p>Dùng cố định một trình duyệt, không xóa dữ liệu website khi vẫn cần giữ lịch.</p>
              </div>
              <div>
                <strong>Cần tránh</strong>
                <p>Đổi máy, đổi trình duyệt hoặc xóa cache/site data vì lịch có thể không còn.</p>
              </div>
              <div>
                <strong>Cần nhớ</strong>
                <p>Đây là bản demo chưa có đăng nhập, nên dữ liệu chưa tự đồng bộ giữa nhiều thiết bị.</p>
              </div>
            </div>
          </div>
        </div>

        <div className="guide-grid">
          <article className="simple-guide-card">
            <span className="guide-number">01</span>
            <h3>PlanEase dùng để làm gì?</h3>
            <p>
              PlanEase giúp bạn tạo lịch nhanh bằng cách gõ một câu nhắc việc bình thường.
              Web sẽ tự tách câu thành ngày, giờ, loại việc, thời lượng và nhắc trước để bạn kiểm tra lại.
            </p>
          </article>

          <article className="simple-guide-card highlight-guide-card">
            <span className="guide-number">02</span>
            <h3>Cách dùng phiên tập trung</h3>
            <ol className="guide-step-list">
              <li>Tạo hoặc chọn một việc cần làm.</li>
              <li>Bấm “Bắt đầu tập trung” trên thẻ công việc.</li>
              <li>PlanEase sẽ nhắc lại mỗi 3, 5, 10, 15, 20 hoặc 30 phút tùy bạn chọn.</li>
              <li>Khi bị cuốn sang việc khác, hãy nhìn thông báo và quay lại việc chính.</li>
            </ol>
          </article>

          <article className="simple-guide-card">
            <span className="guide-number">03</span>
            <h3>Cách tạo công việc mới</h3>
            <ol className="guide-step-list">
              <li>Vào Trang chính.</li>
              <li>Nhập câu nhắc việc vào ô lớn.</li>
              <li>Bấm “Tạo lịch nháp”.</li>
              <li>Kiểm tra lại ngày, giờ, loại việc và nhắc trước.</li>
              <li>Sửa nếu có chỗ chưa đúng.</li>
              <li>Bấm “Xác nhận và lưu”.</li>
            </ol>
          </article>

          <article className="simple-guide-card">
            <span className="guide-number">04</span>
            <h3>Ví dụ câu có thể nhập</h3>
            <div className="guide-example-grid">
              {examples.map((example) => (
                <button key={example} onClick={() => {
                  setActivePage("home");
                  setInputText(example);
                }}>
                  {example}
                </button>
              ))}
            </div>
          </article>

          <article className="simple-guide-card">
            <span className="guide-number">05</span>
            <h3>Cách dùng lịch</h3>
            <p>
              Tab Calendar cho bạn xem công việc theo ngày, tuần hoặc tháng. Dùng nút Trước,
              Hôm nay và Sau để chuyển khoảng thời gian. Công việc lặp lại sẽ hiện trong lịch,
              còn ở danh sách chính chỉ hiện một thẻ đại diện để không bị rối.
            </p>
          </article>

          <article className="simple-guide-card">
            <span className="guide-number">06</span>
            <h3>Cách lọc và sắp xếp</h3>
            <p>
              Bạn có thể xem việc hôm nay, tuần này, tháng này, tất cả hoặc khoảng ngày tự chọn.
              Sau đó chọn xem theo thời gian, theo ưu tiên hoặc theo nhóm hoạt động.
            </p>
          </article>

          <article className="simple-guide-card">
            <span className="guide-number">07</span>
            <h3>Cách đánh dấu đã xong</h3>
            <p>
              Mỗi thẻ có ô “Đánh dấu xong”. Khi tick, việc sẽ chuyển xuống phần Công việc đã xong.
              Nếu tick nhầm, bạn chỉ cần bỏ tick để chuyển lại.
            </p>
          </article>

          <article className="simple-guide-card">
            <span className="guide-number">08</span>
            <h3>Cách bật thông báo</h3>
            <p>
              Bấm “Bật thông báo”, chọn “Cho phép” khi trình duyệt hỏi quyền, rồi bấm
              “Test thông báo”. Nên giữ tab PlanEase đang mở để nhắc việc hoạt động ổn định.
            </p>
          </article>

          <article className="simple-guide-card">
            <span className="guide-number">09</span>
            <h3>Cách đóng thông báo đã xem</h3>
            <p>
              Khi khung nhắc việc hiện trong web, bấm dấu × ở góc phải để đóng.
              Việc đóng thông báo chỉ ẩn khung nhắc, không xóa công việc khỏi lịch.
            </p>
          </article>
        </div>
      </section>
    );
  }

  function renderCalendar() {
    const { start, end } = getCalendarRange();
    const occurrences = getCalendarOccurrences(tasks, start, end);
    const date = parseDateLocal(calendarDate);

    const days =
      calendarView === "day"
        ? [formatDateLocal(date)]
        : calendarView === "week"
          ? Array.from({ length: 7 }, (_, index) => formatDateLocal(addDays(startOfWeek(date), index)))
          : Array.from({ length: endOfMonth(date).getDate() }, (_, index) =>
              formatDateLocal(new Date(date.getFullYear(), date.getMonth(), index + 1))
            );

    return (
      <section className="calendar-page card">
        <div className="section-heading">
          <div>
            <span className="section-kicker">Calendar</span>
            <h2>Xem lịch theo ngày, tuần hoặc tháng</h2>
            <p>Các công việc lặp lại được hiển thị trong khoảng thời gian bạn đang xem.</p>
          </div>
        </div>

        <div className="calendar-controls">
          <div className="segmented-control">
            {[
              ["day", "Theo ngày"],
              ["week", "Theo tuần"],
              ["month", "Theo tháng"],
            ].map(([value, label]) => (
              <button
                key={value}
                className={calendarView === value ? "active" : ""}
                onClick={() => setCalendarView(value)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="calendar-nav">
            <button className="secondary-button" onClick={() => changeCalendar("prev")}>
              Trước
            </button>
            <button className="primary-button" onClick={() => changeCalendar("today")}>
              Hôm nay
            </button>
            <button className="secondary-button" onClick={() => changeCalendar("next")}>
              Sau
            </button>
          </div>
        </div>

        <div className={`calendar-grid ${calendarView}`}>
          {days.map((day, index) => {
            const dayItems = occurrences.filter((item) => item.date === day);
            return (
              <div className="calendar-day-card" key={day}>
                <div className="calendar-day-head">
                  <strong>{calendarView === "week" ? WEEKDAY_LABELS[index] : formatShortDate(day)}</strong>
                  <span>{formatShortDate(day)}</span>
                </div>

                <div className="calendar-items">
                  {dayItems.length ? (
                    dayItems.slice(0, 6).map((item) => (
                      <div className={`calendar-item type-${item.task.type}`} key={item.id}>
                        <span>{item.time || item.task.startTime}</span>
                        <strong>{item.task.title}</strong>
                      </div>
                    ))
                  ) : (
                    <p className="small-muted">Trống</p>
                  )}
                  {dayItems.length > 6 && (
                    <p className="small-muted">+{dayItems.length - 6} việc khác</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  function renderContact() {
    return (
      <section className="contact-page">
        <div className="contact-layout">
          <div className="card contact-intro">
            <span className="section-kicker">Liên hệ</span>
            <h1>Góp ý để PlanEase dễ dùng hơn</h1>
            <p>
              Phản hồi của bạn sẽ được lưu trong trình duyệt để phục vụ demo, đồng thời mở email
              đã điền sẵn để gửi tới quản trị viên.
            </p>
            <div className="email-pill">{OWNER_EMAIL}</div>
          </div>

          <form className="card contact-form" onSubmit={handleFeedbackSubmit}>
            <label>
              Tên của bạn
              <input
                required
                value={feedbackForm.name}
                onChange={(event) => setFeedbackForm((prev) => ({ ...prev, name: event.target.value }))}
                placeholder="Nhập tên"
              />
            </label>

            <label>
              Email
              <input
                type="email"
                required
                value={feedbackForm.email}
                onChange={(event) => setFeedbackForm((prev) => ({ ...prev, email: event.target.value }))}
                placeholder="email@example.com"
              />
            </label>

            <label>
              Nội dung góp ý
              <textarea
                required
                rows={7}
                value={feedbackForm.message}
                onChange={(event) => setFeedbackForm((prev) => ({ ...prev, message: event.target.value }))}
                placeholder="Bạn thấy PlanEase cần sửa gì?"
              />
            </label>

            <button className="primary-button" type="submit">
              Gửi góp ý qua email
            </button>
          </form>
        </div>

        <div className="card feedback-history">
          <div className="section-heading compact">
            <div>
              <h2>Feedback đã gửi trong bản demo</h2>
              <p>Dữ liệu này được lưu cục bộ trên trình duyệt.</p>
            </div>
          </div>

          {feedbacks.length ? (
            <div className="feedback-list">
              {feedbacks.map((feedback) => (
                <article key={feedback.id} className="feedback-item">
                  <strong>{feedback.name}</strong>
                  <span>{feedback.email}</span>
                  <p>{feedback.message}</p>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              title="Chưa có feedback"
              description="Khi người dùng gửi góp ý, nội dung sẽ hiện ở đây để tiện demo."
            />
          )}
        </div>
      </section>
    );
  }

  return (
    <div className="app-shell">
      {renderNav()}

      <main>
        {activePage === "home" && renderHome()}
        {activePage === "guide" && renderGuide()}
        {activePage === "calendar" && renderCalendar()}
        {activePage === "contact" && renderContact()}
      </main>

      {activeFocusTask && activeFocusSession && (
        <div className="focus-dock">
          <div>
            <span className="focus-dock-label">Đang tập trung</span>
            <h3>{activeFocusTask.title}</h3>
            <p>
              Kết thúc lúc {formatClockFromDate(activeFocusSession.endAt)} • nhắc lại mỗi {activeFocusSession.intervalMinutes} phút
            </p>
          </div>
          <div className="focus-dock-actions">
            <button className="secondary-button" type="button" onClick={stopFocusSession}>
              Tạm dừng
            </button>
            <button className="primary-button" type="button" onClick={() => toggleTaskDone(activeFocusTask.id)}>
              Đã xong
            </button>
          </div>
        </div>
      )}

      {activeReminders.length > 0 && (
        <div className="reminder-stack">
          {activeReminders.map((reminder) => (
            <div className="reminder-card" key={reminder.id}>
              <button
                className="reminder-close"
                onClick={() => dismissReminder(reminder.id)}
                aria-label="Đóng thông báo"
              >
                ×
              </button>
              <strong>{reminder.label || "Nhắc việc"}</strong>
              <h4>{reminder.task.title}</h4>
              <p>
                {reminder.message || `${reminder.task.startTime} • ${formatDisplayDate(reminder.task.date)}`}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default App;
