function pad2(n) {
  return String(n).padStart(2, "0");
}

function formatDateLocal(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function parseDateLocal(value) {
  const [year, month, day] = String(value || formatDateLocal(new Date()))
    .split("-")
    .map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

function addDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

export function getChildren(parentId, items) {
  return items.filter((item) => (item.parentId || null) === parentId);
}

export function getAncestors(itemId, items) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const trail = [];
  let cursor = byId.get(itemId);
  let guard = 0;

  while (cursor && guard < 30) {
    trail.unshift(cursor);
    cursor = cursor.parentId ? byId.get(cursor.parentId) : null;
    guard += 1;
  }

  return trail;
}

export function getDescendantIds(rootId, items) {
  const result = new Set();
  const queue = [rootId];

  while (queue.length) {
    const current = queue.shift();
    items.forEach((item) => {
      if (item.parentId === current && !result.has(item.id)) {
        result.add(item.id);
        queue.push(item.id);
      }
    });
  }

  return result;
}

export function getProgressStats(itemId, items) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const root = byId.get(itemId);
  if (!root) return { completed: 0, total: 0, percent: 0 };

  const directChildren = getChildren(itemId, items);
  if (!directChildren.length) {
    return {
      completed: root.done ? 1 : 0,
      total: 1,
      percent: root.done ? 100 : 0,
    };
  }

  let completed = 0;
  let total = 0;

  const walkLeaves = (parentId, depth = 0) => {
    if (depth > 20) return;
    const children = getChildren(parentId, items);
    children.forEach((child) => {
      const grandChildren = getChildren(child.id, items);
      if (grandChildren.length) {
        walkLeaves(child.id, depth + 1);
      } else {
        total += 1;
        if (child.done) completed += 1;
      }
    });
  };

  walkLeaves(itemId);
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { completed, total, percent };
}

function extractSectionsFromDocument(documentText = "") {
  if (!documentText.trim()) return [];

  const lines = documentText
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(
      (line) =>
        line.length >= 4 &&
        line.length <= 120 &&
        !/^drive reference:/i.test(line) &&
        !/^---\s.+\s---$/.test(line) &&
        !/https?:\/\//i.test(line)
    );

  const headingPattern =
    /^(?:#{1,3}\s+|chương\s+\d+|chuong\s+\d+|phần\s+\d+|phan\s+\d+|bài\s+\d+|bai\s+\d+|mục\s+\d+|chapter\s+\d+|unit\s+\d+|lesson\s+\d+|module\s+\d+|part\s+\d+|section\s+\d+|\d+\.\s+[A-ZÀ-Ỹ]|[IVX]+\.\s+)/i;

  const matched = [];
  const seen = new Set();

  for (const line of lines) {
    if (headingPattern.test(line)) {
      const cleaned = line.replace(/^#{1,3}\s+/, "").trim();
      const key = cleaned.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        matched.push(cleaned);
      }
    }
    if (matched.length >= 6) break;
  }

  if (matched.length >= 2) return matched;

  // Fallback: take concise non-empty lines as topics
  const fallback = [];
  for (const line of lines) {
    if (line.length <= 80 && !seen.has(line.toLowerCase())) {
      seen.add(line.toLowerCase());
      fallback.push(line);
    }
    if (fallback.length >= 5) break;
  }

  return fallback;
}

export function buildLocalBreakdown({
  goal = "",
  deadline = "",
  documentText = "",
  fileNames = [],
  lang = "vi",
  todayStr = formatDateLocal(new Date()),
}) {
  const startDate = parseDateLocal(todayStr);
  const targetDate = deadline ? parseDateLocal(deadline) : addDays(startDate, 7);
  const totalDays = Math.max(
    1,
    Math.round((targetDate.getTime() - startDate.getTime()) / 86400000)
  );

  const cleanProjectTitle =
    goal
      .replace(/(?:để|cho|trước|before|by|for)\s+\d{1,2}[/-]\d{1,2}(?:[/-]\d{4})?\s*(?:thi|exam|deadline)?/gi, "")
      .replace(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{4})?\b/g, "")
      .replace(/\s+/g, " ")
      .trim() ||
    (fileNames[0] ? fileNames[0].replace(/\.[^.]+$/, "") : lang === "en" ? "New Project" : "Dự án mới");

  const docSections = extractSectionsFromDocument(documentText);

  const defaultPhases =
    lang === "en"
      ? [
          "Phase 1: Scope & Core Concepts",
          "Phase 2: Deep Study & Key Examples",
          "Phase 3: Practice Problems & Exercises",
          "Phase 4: Review & Mock Test",
        ]
      : [
          "Giai đoạn 1: Tổng quan & Nắm khái niệm cốt lõi",
          "Giai đoạn 2: Học sâu từng chuyên đề chính",
          "Giai đoạn 3: Luyện bài tập & Ví dụ trọng tâm",
          "Giai đoạn 4: Tổng ôn & Làm đề trước hạn",
        ];

  const phases = docSections.length ? docSections : defaultPhases;
  const subprojects = phases.map((phaseTitle, index) => {
    const dayOffset = Math.min(
      totalDays,
      Math.floor((index * totalDays) / Math.max(phases.length, 1))
    );
    const phaseDate = formatDateLocal(addDays(startDate, dayOffset));
    const nextDate = formatDateLocal(
      addDays(startDate, Math.min(totalDays, dayOffset + 1))
    );

    const children =
      lang === "en"
        ? [
            {
              title: `Read & summarize: ${phaseTitle}`,
              date: phaseDate,
              startTime: "09:00",
              durationValue: 1,
              durationUnit: "hour",
              notes: "Highlight key formulas, definitions, and core ideas.",
            },
            {
              title: `Practice & self-check: ${phaseTitle}`,
              date: nextDate,
              startTime: "19:30",
              durationValue: 1,
              durationUnit: "hour",
              notes: "Solve exercises without looking at solutions first.",
            },
          ]
        : [
            {
              title: `Đọc & tóm tắt ý chính: ${phaseTitle}`,
              date: phaseDate,
              startTime: "09:00",
              durationValue: 1,
              durationUnit: "hour",
              notes: "Ghi chú lại công thức, khái niệm trọng tâm và ví dụ mẫu.",
            },
            {
              title: `Luyện bài tập & tự kiểm tra: ${phaseTitle}`,
              date: nextDate,
              startTime: "19:30",
              durationValue: 1,
              durationUnit: "hour",
              notes: "Tự giải bài tập áp dụng và đánh dấu chỗ còn vướng.",
            },
          ];

    return {
      title: phaseTitle,
      date: phaseDate,
      startTime: "09:00",
      durationValue: 2,
      durationUnit: "hour",
      notes:
        lang === "en"
          ? `Milestone ${index + 1} of ${phases.length} toward ${formatDateLocal(targetDate)}.`
          : `Chặng ${index + 1}/${phases.length} hướng tới hạn ${formatDateLocal(targetDate)}.`,
      children,
    };
  });

  return {
    projectTitle: cleanProjectTitle.charAt(0).toUpperCase() + cleanProjectTitle.slice(1),
    deadline: formatDateLocal(targetDate),
    summary:
      lang === "en"
        ? `Structured ${phases.length}-step plan from ${todayStr} to ${formatDateLocal(targetDate)}.`
        : `Lộ trình ${phases.length} chặng từ ${todayStr} đến ${formatDateLocal(targetDate)}.`,
    subprojects,
  };
}

export function flattenPlanToItems({
  plan,
  existingRootId = null,
  rootType = "study",
  rootAttachments = [],
}) {
  const created = [];
  const rootId = existingRootId || crypto.randomUUID();
  const nowIso = new Date().toISOString();

  if (!existingRootId) {
    created.push({
      id: rootId,
      parentId: null,
      isProject: true,
      title: plan.projectTitle || "Dự án mới",
      notes: plan.summary || "",
      date: plan.deadline || formatDateLocal(new Date()),
      startTime: "09:00",
      durationValue: 2,
      durationUnit: "hour",
      scheduleReminderEnabled: true,
      remindBefore: 30,
      focusReminderEnabled: true,
      focusInterval: 15,
      repeatEnabled: false,
      repeatEvery: 1,
      repeatUnit: "day",
      type: rootType,
      customType: "",
      location: "",
      done: false,
      isUrgent: false,
      isImportant: true,
      attachments: rootAttachments,
      createdAt: nowIso,
    });
  }

  const addNodes = (nodes = [], parentId) => {
    nodes.forEach((node) => {
      const id = crypto.randomUUID();
      const hasChildren = Array.isArray(node.children) && node.children.length > 0;
      created.push({
        id,
        parentId,
        isProject: true,
        title: node.title || "Bước thực hiện",
        notes: node.notes || "",
        date: node.date || plan.deadline || formatDateLocal(new Date()),
        startTime: node.startTime || "09:00",
        durationValue: Number(node.durationValue || 1),
        durationUnit: node.durationUnit || "hour",
        scheduleReminderEnabled: true,
        remindBefore: 10,
        focusReminderEnabled: true,
        focusInterval: 10,
        repeatEnabled: false,
        repeatEvery: 1,
        repeatUnit: "day",
        type: rootType,
        customType: "",
        location: "",
        done: false,
        isUrgent: false,
        isImportant: hasChildren,
        attachments: [],
        createdAt: nowIso,
      });

      if (hasChildren) {
        addNodes(node.children, id);
      }
    });
  };

  addNodes(plan.subprojects || [], rootId);

  return { rootId, items: created };
}
