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
      goal = "",
      deadline = "",
      today = new Date().toISOString().slice(0, 10),
      documentText = "",
      fileNames = [],
      lang = "vi",
    } = req.body || {};

    if (!goal.trim() && !documentText.trim()) {
      return res.status(400).json({ error: "Missing goal or document content" });
    }

    const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const clippedDoc = String(documentText || "").slice(0, 28000);
    const languageInstruction =
      lang === "en"
        ? "Write all titles and notes in clear, concise English."
        : "Viết tất cả tiêu đề và ghi chú bằng tiếng Việt gọn gàng, dễ hiểu.";

    const systemPrompt = [
      "You are PlanEase's expert study & project planner.",
      "Break the user's goal and attached source documents into a realistic, step-by-step hierarchical project plan (subprojects and nested child steps).",
      languageInstruction,
      `Today is ${today}. Target deadline is ${deadline || "in 7 days"}.`,
      "Distribute dates logically from today up to the deadline so the user can study/work step by step without cramming.",
      "Return ONLY valid JSON matching this exact schema:",
      JSON.stringify({
        projectTitle: "string (short clean project name)",
        deadline: "YYYY-MM-DD",
        summary: "string (1-2 sentence overview of the plan)",
        subprojects: [
          {
            title: "string (phase or chapter name)",
            date: "YYYY-MM-DD",
            startTime: "HH:MM (24h format, e.g. 09:00 or 19:30)",
            durationValue: 2,
            durationUnit: "hour",
            notes: "string (brief study/action guidance)",
            children: [
              {
                title: "string (concrete smaller step)",
                date: "YYYY-MM-DD",
                startTime: "HH:MM",
                durationValue: 1,
                durationUnit: "hour",
                notes: "string",
              },
            ],
          },
        ],
      }),
      "Create 3 to 6 top-level subprojects, each with 2 to 4 concrete child steps when appropriate.",
    ].join("\n");

    const userPrompt = [
      `Goal: ${goal || "Plan from attached documents"}`,
      fileNames.length ? `Attached files: ${fileNames.join(", ")}` : "",
      clippedDoc ? `Source document content:\n${clippedDoc}` : "No file text provided; infer a practical structured syllabus/plan from the goal.",
    ]
      .filter(Boolean)
      .join("\n\n");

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
          temperature: 0.3,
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
      plan: parsed,
    });
  } catch (error) {
    return res.status(200).json({
      fallback: true,
      reason: "PARSE_OR_NETWORK_ERROR",
      detail: String(error?.message || error),
    });
  }
}
