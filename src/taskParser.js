export function stripVietnamese(text = "") {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export function pad2(number) {
  return String(number).padStart(2, "0");
}

export function formatDateLocal(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function addDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

export function addMonths(date, months) {
  const result = new Date(date);
  result.setMonth(result.getMonth() + months);
  return result;
}

export function startOfWeek(date) {
  const result = new Date(date);
  const day = result.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  result.setDate(result.getDate() + diff);
  result.setHours(0, 0, 0, 0);
  return result;
}

function getNextWeekdayDate(baseDate, targetDay, forceNextWeek = false) {
  const current = baseDate.getDay() === 0 ? 7 : baseDate.getDay();
  let diff = targetDay - current;
  if (diff < 0 || diff === 0 || forceNextWeek) diff += 7;
  return addDays(baseDate, diff);
}

export function parseDateFromText(originalText) {
  const today = new Date();
  const text = stripVietnamese(originalText);
  const date = new Date(today);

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

  const afterDays = text.match(/(?:sau\s+|in\s+)(\d+)\s+(?:ngay|days?)|(\d+)\s+(?:ngay|days?)\s+(?:nua|sau)/);
  if (afterDays) return formatDateLocal(addDays(today, Number(afterDays[1] || afterDays[2])));

  const afterWeeks = text.match(/(?:sau\s+|in\s+)(\d+)\s+(?:tuan|weeks?)|(\d+)\s+(?:tuan|weeks?)\s+(?:nua|sau)/);
  if (afterWeeks) return formatDateLocal(addDays(today, Number(afterWeeks[1] || afterWeeks[2]) * 7));

  const afterMonths = text.match(/(?:sau\s+|in\s+)(\d+)\s+(?:thang|months?)|(\d+)\s+(?:thang|months?)\s+(?:nua|sau)/);
  if (afterMonths) return formatDateLocal(addMonths(today, Number(afterMonths[1] || afterMonths[2])));

  if (text.includes("ngay kia") || text.includes("ngay mot")) {
    return formatDateLocal(addDays(today, 2));
  }

  if (text.includes("mai") || text.includes("ngay mai") || text.includes("tomorrow")) {
    return formatDateLocal(addDays(today, 1));
  }

  if (
    text.includes("hom nay") ||
    text.includes("toi nay") ||
    text.includes("sang nay") ||
    text.includes("chieu nay") ||
    text.includes("today") ||
    text.includes("tonight")
  ) {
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
    if (period === "sang" && hour === 12) hour = 0;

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
  if (/\bsang\b/.test(text) || text.includes("morning")) return "08:00";
  if (/\btrua\b/.test(text) || text.includes("noon")) return "12:00";
  if (/\bchieu\b/.test(text) || text.includes("afternoon")) return "15:00";
  if (/\btối\b/i.test(originalText) || /\bbuoi toi\b/.test(text) || /\btoi nay\b/.test(text) || /\btoi mai\b/.test(text) || text.includes("evening")) return "20:00";
  if (/\bkhuya\b/.test(text) || text.includes("night")) return "22:00";

  return "08:00";
}

function parseDurationFromText(originalText) {
  const text = stripVietnamese(originalText);

  if (
    text.includes("mot tieng ruoi") ||
    text.includes("mot gio ruoi") ||
    text.includes("1 tieng ruoi") ||
    text.includes("1 gio ruoi")
  ) {
    return { durationValue: 90, durationUnit: "minute" };
  }

  if (text.includes("nua tieng") || text.includes("nua gio") || text.includes("half an hour")) {
    return { durationValue: 30, durationUnit: "minute" };
  }

  const nextSpanDays = text.match(/(?:trong\s+)?(\d+)\s+(?:ngay|days?)\s+toi\b/);
  if (nextSpanDays) return { durationValue: Number(nextSpanDays[1]), durationUnit: "day" };

  const nextSpanWeeks = text.match(/(?:trong\s+)?(\d+)\s+(?:tuan|weeks?)\s+toi\b/);
  if (nextSpanWeeks) return { durationValue: Number(nextSpanWeeks[1]) * 7, durationUnit: "day" };

  const minuteMatch = text.match(/(?:trong|khoang|for)?\s*(\d+)\s*(?:phut|p|minutes?|mins?)\b(?!\s*(?:nua|toi|sau)\b)/);
  if (minuteMatch) return { durationValue: Number(minuteMatch[1]), durationUnit: "minute" };

  const hourMatch = text.match(/(?:trong|khoang|for)?\s*(\d+)\s*(?:gio|tieng|hours?|hrs?)\b(?!\s*(?:nua|toi|sau)\b)/);
  if (hourMatch) return { durationValue: Number(hourMatch[1]), durationUnit: "hour" };

  const dayMatch = text.match(/(?:trong|khoang|for)?\s*(\d+)\s*(?:ngay|days?)\b(?!\s*(?:nua|toi|sau)\b)/);
  if (dayMatch) return { durationValue: Number(dayMatch[1]), durationUnit: "day" };

  return { durationValue: 1, durationUnit: "hour" };
}

function parseRepeatFromText(originalText) {
  const text = stripVietnamese(originalText);

  const customRepeat = text.match(
    /(?:moi|cach moi|every)\s+(\d+)\s*(phut|gio|tieng|ngay|tuan|thang|nam|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?)/
  );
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
  if (includesAny(text, ["hoc", "on", "on thi", "lam bai tap", "viet bao cao", "viet khoa luan", "ielts", "study", "exam", "english", "tutorial", "course", "khoa hoc", "bai giang", "worldquant", "brain", "research"])) return "study";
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
    "phai hoan thanh",
    "phai xong",
    "bat buoc",
    "must",
    "have to",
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
    /\b(sau\s+\d+\s+(ngày|tuần|tháng)|\d+\s+(ngày|tuần|tháng)\s+(nữa|tới|sau)|in\s+\d+\s+(days?|weeks?|months?))\b/gi,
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

  title = title
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:tôi|mình|em|anh|chị|bạn|i)\s+(?:cần\s+phải|phải|sẽ|muốn|cần|have\s+to|need\s+to|must)\s+/i, "")
    .replace(/^(?:phải|cần\s+phải)\s+/i, "")
    .trim();

  if (!title) return "Công việc mới";
  return title.charAt(0).toUpperCase() + title.slice(1);
}

export function parseNaturalTask(text, defaults = {}) {
  const duration = parseDurationFromText(text);
  const repeat = parseRepeatFromText(text);
  const priority = parsePriorityFromText(text);
  const startDateStr =
    defaults.date && !hasDateHint(text) ? defaults.date : parseDateFromText(text);

  let endDateStr = "";
  if (duration.durationUnit === "day" && duration.durationValue > 1) {
    const [y, m, d] = startDateStr.split("-").map(Number);
    endDateStr = formatDateLocal(addDays(new Date(y, m - 1, d), duration.durationValue));
  }

  const detectedType =
    defaults.type && parseTypeFromText(text) === "personal"
      ? defaults.type
      : parseTypeFromText(text);

  const isProject =
    typeof defaults.isProject === "boolean"
      ? defaults.isProject
      : Boolean(defaults.parentId) || detectedType === "project";

  return {
    id: crypto.randomUUID(),
    parentId: defaults.parentId || null,
    isProject,
    title: cleanTitle(text),
    notes: "",
    date: startDateStr,
    endDate: endDateStr,
    startTime: parseTimeFromText(text),
    ...duration,
    scheduleReminderEnabled: true,
    remindBefore: 10,
    focusReminderEnabled: true,
    focusInterval: 10,
    focusSessionMinutes: 0,
    ...repeat,
    type: detectedType,
    customType: "",
    location: parseLocationFromText(text),
    done: false,
    ...priority,
    attachments: [],
    createdAt: new Date().toISOString(),
  };
}

function hasDateHint(originalText) {
  const text = stripVietnamese(originalText);
  return (
    /\b\d{1,2}[\/\-]\d{1,2}/.test(text) ||
    /ngay\s+\d{1,2}\s+thang\s+\d{1,2}/.test(text) ||
    /\d+\s+(ngay|tuan|thang)/.test(text) ||
    [
      "hom nay",
      "toi nay",
      "sang nay",
      "chieu nay",
      "mai",
      "ngay kia",
      "ngay mot",
      "tuan sau",
      "tuan toi",
      "cuoi tuan",
      "thang sau",
      "cuoi thang",
      "thu hai",
      "thu ba",
      "thu tu",
      "thu nam",
      "thu sau",
      "thu bay",
      "chu nhat",
      "today",
      "tomorrow",
      "tonight",
      "next week",
      "weekend",
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
      "sunday",
    ].some((k) => text.includes(k))
  );
}

const VALID_DURATION_UNITS = new Set(["minute", "hour", "day"]);
const VALID_REPEAT_UNITS = new Set(["minute", "hour", "day", "week", "month", "year"]);
const VALID_REMIND_VALUES = new Set([0, 5, 10, 15, 30, 60, 1440]);
const VALID_FOCUS_INTERVALS = new Set([3, 5, 10, 15, 20, 30]);
const VALID_TYPES = new Set([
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
]);

function matchProjectLocally(text, projects = []) {
  if (!projects.length) return null;
  const normalizedInput = stripVietnamese(text);
  const sorted = [...projects].sort((a, b) => b.title.length - a.title.length);
  for (const proj of sorted) {
    const normTitle = stripVietnamese(proj.title);
    if (normTitle.length >= 3 && normalizedInput.includes(normTitle)) {
      return proj.id;
    }
  }
  return null;
}

export function getProjectOptions(tasks = []) {
  const projectNodes = tasks.filter(
    (item) => item.isProject || tasks.some((child) => child.parentId === item.id)
  );
  const byParent = new Map();
  projectNodes.forEach((item) => {
    const key = item.parentId || "__root__";
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key).push(item);
  });

  const options = [];
  const walk = (parentKey, depth = 0) => {
    const list = byParent.get(parentKey) || [];
    list.forEach((item) => {
      options.push({
        id: item.id,
        title: item.title,
        label: depth > 0 ? `${"— ".repeat(depth)}${item.title}` : item.title,
        depth,
      });
      if (depth < 4) walk(item.id, depth + 1);
    });
  };
  walk("__root__", 0);
  return options;
}

export async function parseTaskWithAI({
  text,
  lang = "vi",
  projects = [],
  defaultParentId = null,
  defaultType = null,
  defaultDate = null,
  defaultIsProject = undefined,
}) {
  const localTask = parseNaturalTask(text, {
    parentId: defaultParentId,
    type: defaultType,
    date: defaultDate,
    isProject: defaultIsProject,
  });

  if (!defaultParentId && projects.length) {
    const matchedId = matchProjectLocally(text, projects);
    if (matchedId) {
      localTask.parentId = matchedId;
      localTask.isProject = true;
    }
  }

  const today = formatDateLocal(new Date());
  const projectIds = new Set(projects.map((p) => p.id));

  try {
    const savedKey = typeof window !== "undefined" ? localStorage.getItem("planease_gemini_key") || "" : "";
    const headers = { "Content-Type": "application/json" };
    if (savedKey) headers["x-gemini-key"] = savedKey;

    const res = await fetch("/api/parse-task", {
      method: "POST",
      headers,
      body: JSON.stringify({
        text,
        today,
        lang,
        projects: projects.map((p) => ({ id: p.id, title: p.title })),
      }),
    });

    if (res.ok) {
      const payload = await res.json();
      if (!payload.fallback && payload.task) {
        const ai = payload.task;
        const resolvedParentId =
          defaultParentId ||
          (ai.parentId && projectIds.has(ai.parentId) ? ai.parentId : localTask.parentId);

        const aiDate = /^\d{4}-\d{2}-\d{2}$/.test(String(ai.date || ""))
          ? ai.date
          : localTask.date;
        const aiEndDate = /^\d{4}-\d{2}-\d{2}$/.test(String(ai.endDate || ""))
          ? ai.endDate
          : localTask.endDate;
        const aiTime = /^\d{2}:\d{2}$/.test(String(ai.startTime || ""))
          ? ai.startTime
          : localTask.startTime;

        const aiRemind = Number(ai.remindBefore);
        const aiFocus = Number(ai.focusInterval);
        const resolvedIsProject =
          typeof defaultIsProject === "boolean"
            ? defaultIsProject
            : Boolean(resolvedParentId) ||
              (typeof ai.isProject === "boolean" ? ai.isProject : localTask.isProject);

        return {
          provider: "gemini",
          task: {
            ...localTask,
            parentId: resolvedParentId || null,
            isProject: resolvedIsProject,
            title: String(ai.title || localTask.title).trim(),
            date: aiDate,
            endDate: aiEndDate,
            startTime: aiTime,
            durationValue: Math.max(1, Number(ai.durationValue || localTask.durationValue)),
            durationUnit: VALID_DURATION_UNITS.has(ai.durationUnit)
              ? ai.durationUnit
              : localTask.durationUnit,
            remindBefore: VALID_REMIND_VALUES.has(aiRemind) ? aiRemind : localTask.remindBefore,
            focusInterval: VALID_FOCUS_INTERVALS.has(aiFocus) ? aiFocus : localTask.focusInterval,
            type: VALID_TYPES.has(ai.type) ? ai.type : localTask.type,
            customType: String(ai.customType || localTask.customType || ""),
            location: String(ai.location ?? localTask.location ?? ""),
            isUrgent: typeof ai.isUrgent === "boolean" ? ai.isUrgent : localTask.isUrgent,
            isImportant: typeof ai.isImportant === "boolean" ? ai.isImportant : localTask.isImportant,
            repeatEnabled:
              typeof ai.repeatEnabled === "boolean" ? ai.repeatEnabled : localTask.repeatEnabled,
            repeatEvery: Math.max(1, Number(ai.repeatEvery || localTask.repeatEvery || 1)),
            repeatUnit: VALID_REPEAT_UNITS.has(ai.repeatUnit)
              ? ai.repeatUnit
              : localTask.repeatUnit,
            notes: String(ai.notes || localTask.notes || ""),
          },
        };
      }
    }
  } catch {
    // Graceful fallback to local parser
  }

  return {
    provider: "local",
    task: localTask,
  };
}
