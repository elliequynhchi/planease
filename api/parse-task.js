export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY || req.headers["x-gemini-key"];
  if (!apiKey) {
    return res.status(200).json({
      fallback: true,
      reason: "MISSING_API_KEY",
    });
  }

  try {
    const {
      text = "",
      today = new Date().toISOString().slice(0, 10),
      lang = "vi",
      projects = [],
    } = req.body || {};

    if (!String(text).trim()) {
      return res.status(400).json({ error: "Missing task input text" });
    }

    const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const languageInstruction =
      lang === "en"
        ? "Return title, location, customType, and notes in concise natural English (matching user's language if Vietnamese)."
        : "Trả về title, location, customType và notes ngắn gọn, tự nhiên theo đúng ngôn ngữ người dùng nhập (ưu tiên tiếng Việt).";

    const projectListText = Array.isArray(projects) && projects.length
      ? `Existing projects (id | title):\n${projects
          .slice(0, 40)
          .map((p) => `- ${p.id} | ${p.title}`)
          .join("\n")}`
      : "No existing projects.";

    const systemPrompt = [
      "You are PlanEase's natural-language task & schedule parser.",
      "Understand the user's free-form task input (Vietnamese or English) and extract structured scheduling fields.",
      languageInstruction,
      `Today is ${today}. Resolve relative dates like 'hôm nay', 'ngày mai', 'ngày kia', 'thứ 6', 'tuần sau', 'tomorrow', 'next Monday' relative to ${today}.`,
      "For span phrases like '19 ngày tới' or 'trong 2 tuần tới' (a task lasting N days starting now), set date to today and durationValue=19 (or 14), durationUnit='day'.",
      "If no date is mentioned, default to today. If no time is mentioned, default to '08:00' (or a sensible time like '09:00' for morning, '14:00' for afternoon, '19:30' for evening).",
      "Strip filler pronouns/modals like 'tôi phải', 'mình cần', '19 ngày tới' from title so title is clean and actionable (e.g., 'Hoàn thành WorldQuant BRAIN tutorial').",
      "Allowed durationUnit: 'minute' | 'hour' | 'day'.",
      "Allowed remindBefore (minutes): 0, 5, 10, 15, 30, 60, 1440.",
      "Allowed focusInterval (minutes): 3, 5, 10, 15, 20, 30.",
      "Allowed type: 'deadline' | 'study' | 'appointment' | 'household' | 'personal' | 'work' | 'health' | 'finance' | 'social' | 'project' | 'custom'.",
      "Allowed repeatUnit: 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year'.",
      "If the user explicitly mentions putting this task inside one of the existing projects, set parentId to that project's exact id; otherwise set parentId to null.",
      "Strip date/time/location/priority/repeat filler words from title so title is clean and actionable.",
      "Return ONLY valid JSON matching this exact schema:",
      JSON.stringify({
        title: "string",
        date: "YYYY-MM-DD",
        endDate: "YYYY-MM-DD or empty string if single-day",
        startTime: "HH:MM",
        durationValue: 1,
        durationUnit: "hour",
        remindBefore: 10,
        focusInterval: 10,
        type: "personal",
        customType: "",
        location: "",
        isUrgent: false,
        isImportant: false,
        isProject: false,
        repeatEnabled: false,
        repeatEvery: 1,
        repeatUnit: "day",
        parentId: null,
        notes: "",
      }),
    ].join("\n");

    const userPrompt = [`Task input: ${text}`, projectListText].join("\n\n");

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return res.status(200).json({
        fallback: true,
        reason: "GEMINI_ERROR",
        detail: errText.slice(0, 300),
      });
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const parsed = JSON.parse(rawText);

    return res.status(200).json({
      fallback: false,
      provider: "gemini",
      task: parsed,
    });
  } catch (error) {
    return res.status(200).json({
      fallback: true,
      reason: "PARSE_OR_NETWORK_ERROR",
      detail: String(error?.message || error),
    });
  }
}
