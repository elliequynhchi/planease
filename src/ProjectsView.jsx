import { useRef, useState } from "react";
import {
  deleteLocalFileRecord,
  extractTextFromFile,
  formatFileSize,
  getLocalFileRecord,
  saveLocalFileRecord,
} from "./fileStorage";
import {
  buildLocalBreakdown,
  flattenPlanToItems,
  getAncestors,
  getChildren,
  getDescendantIds,
  getProgressStats,
} from "./projectUtils";
import { parseTaskWithAI } from "./taskParser";

export default function ProjectsView({
  tasks,
  t,
  lang,
  taskTypeKeys,
  typeColors,
  remindValues,
  selectedProjectId,
  onSelectProject,
  onAddItems,
  onUpdateTask,
  onToggleDone,
  onDeleteTree,
  onStartFocus,
  activeFocusTaskId,
  parseDateFromText,
}) {
  const [goalInput, setGoalInput] = useState("");
  const [goalDeadline, setGoalDeadline] = useState("");
  const [goalType, setGoalType] = useState("study");
  const [pendingAttachments, setPendingAttachments] = useState([]);
  const [pendingTexts, setPendingTexts] = useState({});
  const [driveName, setDriveName] = useState("");
  const [driveUrl, setDriveUrl] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiStatusBanner, setAiStatusBanner] = useState(null);

  const [newSubTitle, setNewSubTitle] = useState("");
  const [isAddingSub, setIsAddingSub] = useState(false);
  const [detailDriveName, setDetailDriveName] = useState("");
  const [detailDriveUrl, setDetailDriveUrl] = useState("");

  const creatorFileRef = useRef(null);
  const detailFileRef = useRef(null);

  const todayStr = new Date().toISOString().slice(0, 10);

  async function handleCreatorFiles(event) {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;

    const addedAttachments = [];
    const addedTexts = {};

    for (const file of files) {
      const fileId = crypto.randomUUID();
      const extractedText = await extractTextFromFile(file);

      await saveLocalFileRecord({
        id: fileId,
        name: file.name,
        mimeType: file.type,
        size: file.size,
        blob: file,
        extractedText,
        createdAt: new Date().toISOString(),
      });

      addedAttachments.push({
        id: fileId,
        kind: "local",
        name: file.name,
        size: file.size,
        mimeType: file.type,
        textPreview: extractedText.slice(0, 300),
        createdAt: new Date().toISOString(),
      });
      addedTexts[fileId] = extractedText;
    }

    setPendingAttachments((prev) => [...prev, ...addedAttachments]);
    setPendingTexts((prev) => ({ ...prev, ...addedTexts }));
    event.target.value = "";
  }

  function handleAddCreatorDrive() {
    const trimmedUrl = driveUrl.trim();
    if (!trimmedUrl) return;

    setPendingAttachments((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        kind: "drive",
        name: driveName.trim() || trimmedUrl,
        url: trimmedUrl,
        createdAt: new Date().toISOString(),
      },
    ]);
    setDriveName("");
    setDriveUrl("");
  }

  function removePendingAttachment(attId) {
    setPendingAttachments((prev) => prev.filter((item) => item.id !== attId));
    setPendingTexts((prev) => {
      const next = { ...prev };
      delete next[attId];
      return next;
    });
    deleteLocalFileRecord(attId);
  }

  async function runBreakdown({ goal, deadline, attachments, textsMap, existingRootId = null, rootType = "study" }) {
    setIsGenerating(true);
    setAiStatusBanner(null);

    try {
      const combinedTextParts = [];
      for (const att of attachments) {
        if (textsMap && textsMap[att.id]) {
          combinedTextParts.push(`--- ${att.name} ---\n${textsMap[att.id]}`);
        } else if (att.kind === "local") {
          const rec = await getLocalFileRecord(att.id);
          if (rec?.extractedText) {
            combinedTextParts.push(`--- ${att.name} ---\n${rec.extractedText}`);
          }
        } else if (att.kind === "drive") {
          combinedTextParts.push(`Drive reference: ${att.name} (${att.url})`);
        }
      }

      const documentText = combinedTextParts.join("\n\n");
      const fileNames = attachments.map((a) => a.name);
      const resolvedDeadline =
        deadline || (goal && parseDateFromText ? parseDateFromText(goal) : "") || "";

      let plan = null;
      let usedProvider = "local";

      try {
        const savedKey = typeof window !== "undefined" ? localStorage.getItem("planease_gemini_key") || "" : "";
        const headers = { "Content-Type": "application/json" };
        if (savedKey) headers["x-gemini-key"] = savedKey;

        const res = await fetch("/api/breakdown", {
          method: "POST",
          headers,
          body: JSON.stringify({
            goal,
            deadline: resolvedDeadline,
            today: todayStr,
            documentText,
            fileNames,
            lang,
          }),
        });

        if (res.ok) {
          const payload = await res.json();
          if (!payload.fallback && payload.plan?.subprojects?.length) {
            plan = payload.plan;
            usedProvider = "gemini";
          }
        }
      } catch {
        // Fallback smoothly to local outline breakdown
      }

      if (!plan) {
        plan = buildLocalBreakdown({
          goal,
          deadline: resolvedDeadline,
          documentText,
          fileNames,
          lang,
          todayStr,
        });
      }

      const { rootId, items } = flattenPlanToItems({
        plan,
        existingRootId,
        rootType,
        rootAttachments: existingRootId ? [] : attachments,
      });

      onAddItems(items);
      setAiStatusBanner(usedProvider);

      if (!existingRootId) {
        setGoalInput("");
        setGoalDeadline("");
        setPendingAttachments([]);
        setPendingTexts({});
        onSelectProject(rootId);
      }
    } finally {
      setIsGenerating(false);
    }
  }

  function handleCreateBlankProject() {
    const id = crypto.randomUUID();
    const blankProject = {
      id,
      parentId: null,
      isProject: true,
      title: lang === "en" ? "Untitled Project" : "Dự án mới",
      notes: "",
      date: todayStr,
      startTime: "09:00",
      durationValue: 2,
      durationUnit: "hour",
      scheduleReminderEnabled: true,
      remindBefore: 15,
      focusReminderEnabled: true,
      focusInterval: 10,
      repeatEnabled: false,
      repeatEvery: 1,
      repeatUnit: "day",
      type: "project",
      customType: "",
      location: "",
      done: false,
      isUrgent: false,
      isImportant: true,
      attachments: [],
      createdAt: new Date().toISOString(),
    };
    onAddItems([blankProject]);
    onSelectProject(id);
  }

  async function handleOpenAttachment(att) {
    if (att.kind === "drive" && att.url) {
      window.open(att.url, "_blank", "noopener,noreferrer");
      return;
    }

    const record = await getLocalFileRecord(att.id);
    if (record?.blob) {
      const objectUrl = URL.createObjectURL(record.blob);
      window.open(objectUrl, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
    }
  }

  const currentItem = selectedProjectId
    ? tasks.find((item) => item.id === selectedProjectId) || null
    : null;

  // ==================== UNIFIED NOTION + CLICKUP DETAIL SCREEN ====================
  if (currentItem) {
    const ancestors = getAncestors(currentItem.id, tasks);
    const children = getChildren(currentItem.id, tasks);
    const progress = getProgressStats(currentItem.id, tasks);
    const isFocusActive = activeFocusTaskId === currentItem.id;
    const attachments = currentItem.attachments || [];

    async function handleDetailLocalFiles(event) {
      const files = Array.from(event.target.files || []);
      if (!files.length) return;

      const added = [];
      for (const file of files) {
        const fileId = crypto.randomUUID();
        const extractedText = await extractTextFromFile(file);
        await saveLocalFileRecord({
          id: fileId,
          name: file.name,
          mimeType: file.type,
          size: file.size,
          blob: file,
          extractedText,
          createdAt: new Date().toISOString(),
        });
        added.push({
          id: fileId,
          kind: "local",
          name: file.name,
          size: file.size,
          mimeType: file.type,
          textPreview: extractedText.slice(0, 300),
          createdAt: new Date().toISOString(),
        });
      }

      onUpdateTask(currentItem.id, {
        attachments: [...attachments, ...added],
      });
      event.target.value = "";
    }

    function handleDetailAddDrive() {
      const trimmedUrl = detailDriveUrl.trim();
      if (!trimmedUrl) return;
      onUpdateTask(currentItem.id, {
        attachments: [
          ...attachments,
          {
            id: crypto.randomUUID(),
            kind: "drive",
            name: detailDriveName.trim() || trimmedUrl,
            url: trimmedUrl,
            createdAt: new Date().toISOString(),
          },
        ],
      });
      setDetailDriveName("");
      setDetailDriveUrl("");
    }

    function handleDetailRemoveAttachment(attId) {
      onUpdateTask(currentItem.id, {
        attachments: attachments.filter((a) => a.id !== attId),
      });
      deleteLocalFileRecord(attId);
    }

    async function handleAddSubproject() {
      const rawText = newSubTitle.trim();
      if (!rawText || isAddingSub) return;

      setIsAddingSub(true);
      try {
        const { task: parsed, provider } = await parseTaskWithAI({
          text: rawText,
          lang,
          defaultParentId: currentItem.id,
          defaultType: currentItem.type || "project",
          defaultDate: currentItem.date || todayStr,
        });

        const subItem = {
          ...parsed,
          parentId: currentItem.id,
          isProject: true,
          scheduleReminderEnabled: currentItem.scheduleReminderEnabled !== false,
          focusReminderEnabled: currentItem.focusReminderEnabled !== false,
          location: parsed.location || currentItem.location || "",
        };

        onAddItems([subItem]);
        setAiStatusBanner(provider);
        setNewSubTitle("");
      } finally {
        setIsAddingSub(false);
      }
    }

    function handleDeleteCurrent() {
      const descIds = getDescendantIds(currentItem.id, tasks);
      const ok = window.confirm(t.projects.confirmDeleteTree(currentItem.title, descIds.size));
      if (!ok) return;
      const parentId = currentItem.parentId || null;
      onDeleteTree(currentItem.id);
      onSelectProject(parentId);
    }

    return (
      <section className="project-detail-page">
        <div className="project-breadcrumb-bar">
          <div className="project-breadcrumbs">
            <button
              type="button"
              className="breadcrumb-link"
              onClick={() => onSelectProject(null)}
            >
              {t.projects.backToAll}
            </button>
            {ancestors.map((node, idx) => {
              const isLast = idx === ancestors.length - 1;
              return (
                <span className="breadcrumb-item" key={node.id}>
                  <span className="breadcrumb-sep">›</span>
                  {isLast ? (
                    <span className="breadcrumb-current">{node.title}</span>
                  ) : (
                    <button
                      type="button"
                      className="breadcrumb-link"
                      onClick={() => onSelectProject(node.id)}
                    >
                      {node.title}
                    </button>
                  )}
                </span>
              );
            })}
          </div>

          <button
            type="button"
            className="ghost-button compact-btn danger-ghost"
            onClick={handleDeleteCurrent}
          >
            {t.projects.deleteItem}
          </button>
        </div>

        {aiStatusBanner && (
          <div className={`ai-banner ${aiStatusBanner === "gemini" ? "ai-live" : "ai-local"}`}>
            <span>
              {aiStatusBanner === "gemini"
                ? t.projects.aiBadgeGemini
                : t.projects.aiBadgeLocal}
            </span>
            <button type="button" onClick={() => setAiStatusBanner(null)}>
              ×
            </button>
          </div>
        )}

        <div className="card notion-page-card">
          <div className="notion-header">
            <div className="notion-title-row">
              <label className="task-check">
                <input
                  type="checkbox"
                  checked={Boolean(currentItem.done)}
                  onChange={() => onToggleDone(currentItem.id)}
                />
              </label>
              <input
                className="notion-title-input"
                value={currentItem.title}
                onChange={(e) => onUpdateTask(currentItem.id, { title: e.target.value })}
                aria-label={t.creator.fieldTitle}
              />
            </div>

            <div className="notion-progress-block">
              <div className="progress-meta">
                <span>
                  {t.projects.progressLabel}: <strong>{progress.percent}%</strong>
                </span>
                <span>
                  {progress.completed}/{progress.total}
                </span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{
                    width: `${progress.percent}%`,
                    background: typeColors[currentItem.type] || "#0f766e",
                  }}
                />
              </div>
            </div>
          </div>

          <div className="notion-props-grid">
            <label>
              {t.creator.fieldDate}
              <input
                type="date"
                value={currentItem.date}
                onChange={(e) => onUpdateTask(currentItem.id, { date: e.target.value })}
              />
            </label>
            <label>
              {t.creator.fieldTime}
              <input
                type="time"
                value={currentItem.startTime}
                onChange={(e) => onUpdateTask(currentItem.id, { startTime: e.target.value })}
              />
            </label>
            <label>
              {t.creator.fieldDuration}
              <div className="inline-duration">
                <input
                  type="number"
                  min="1"
                  value={currentItem.durationValue}
                  onChange={(e) =>
                    onUpdateTask(currentItem.id, { durationValue: Number(e.target.value) || 1 })
                  }
                />
                <select
                  value={currentItem.durationUnit}
                  onChange={(e) => onUpdateTask(currentItem.id, { durationUnit: e.target.value })}
                >
                  <option value="minute">{t.unitOptions.minute}</option>
                  <option value="hour">{t.unitOptions.hour}</option>
                  <option value="day">{t.unitOptions.day}</option>
                </select>
              </div>
            </label>
            <label>
              {t.creator.fieldType}
              <select
                value={currentItem.type}
                onChange={(e) => onUpdateTask(currentItem.id, { type: e.target.value })}
              >
                {taskTypeKeys.map((key) => (
                  <option key={key} value={key}>
                    {t.taskTypes[key]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t.creator.fieldLocation}
              <input
                value={currentItem.location || ""}
                onChange={(e) => onUpdateTask(currentItem.id, { location: e.target.value })}
                placeholder={t.creator.locationPlaceholder}
              />
            </label>
            <div className="notion-flags">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={Boolean(currentItem.isUrgent)}
                  onChange={(e) => onUpdateTask(currentItem.id, { isUrgent: e.target.checked })}
                />
                <span>{t.creator.urgent}</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={Boolean(currentItem.isImportant)}
                  onChange={(e) => onUpdateTask(currentItem.id, { isImportant: e.target.checked })}
                />
                <span>{t.creator.important}</span>
              </label>
            </div>
          </div>

          {/* TWO INDEPENDENT REMINDER SETTINGS */}
          <div className="notion-section">
            <h3 className="notion-section-title">{t.projects.reminderSettingsTitle}</h3>
            <div className="reminder-settings-grid">
              <div className={`reminder-mode-card ${currentItem.scheduleReminderEnabled !== false ? "is-on" : ""}`}>
                <div className="reminder-mode-head">
                  <div>
                    <strong>{t.projects.scheduleReminderTitle}</strong>
                    <p>{t.projects.scheduleReminderDesc}</p>
                  </div>
                  <label className="toggle-pill">
                    <input
                      type="checkbox"
                      checked={currentItem.scheduleReminderEnabled !== false}
                      onChange={(e) =>
                        onUpdateTask(currentItem.id, { scheduleReminderEnabled: e.target.checked })
                      }
                    />
                    <span>
                      {currentItem.scheduleReminderEnabled !== false
                        ? t.projects.enabled
                        : t.projects.disabled}
                    </span>
                  </label>
                </div>

                {currentItem.scheduleReminderEnabled !== false && (
                  <select
                    value={currentItem.remindBefore}
                    onChange={(e) =>
                      onUpdateTask(currentItem.id, { remindBefore: Number(e.target.value) })
                    }
                  >
                    {remindValues.map((val) => (
                      <option key={val} value={val}>
                        {t.remindOptions[val]}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className={`reminder-mode-card ${currentItem.focusReminderEnabled !== false ? "is-on" : ""}`}>
                <div className="reminder-mode-head">
                  <div>
                    <strong>{t.projects.focusReminderTitle}</strong>
                    <p>{t.projects.focusReminderDesc}</p>
                  </div>
                  <label className="toggle-pill">
                    <input
                      type="checkbox"
                      checked={currentItem.focusReminderEnabled !== false}
                      onChange={(e) =>
                        onUpdateTask(currentItem.id, { focusReminderEnabled: e.target.checked })
                      }
                    />
                    <span>
                      {currentItem.focusReminderEnabled !== false
                        ? t.projects.enabled
                        : t.projects.disabled}
                    </span>
                  </label>
                </div>

                {currentItem.focusReminderEnabled !== false ? (
                  <div className="focus-mode-controls">
                    <select
                      value={currentItem.focusInterval || 10}
                      onChange={(e) =>
                        onUpdateTask(currentItem.id, { focusInterval: Number(e.target.value) })
                      }
                    >
                      {[3, 5, 10, 15, 20, 30].map((m) => (
                        <option key={m} value={m}>
                          {t.creator.focusEvery(m)}
                        </option>
                      ))}
                    </select>
                    {!currentItem.done && (
                      <button
                        type="button"
                        className={isFocusActive ? "focus-button active" : "focus-button"}
                        onClick={() => onStartFocus(currentItem.id)}
                      >
                        {isFocusActive ? t.taskCard.focusing : t.projects.startFocusNow}
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="small-muted">{t.projects.focusDisabledHint}</p>
                )}
              </div>
            </div>
          </div>

          {/* SOURCE MATERIALS (LOCAL FILES + GOOGLE DRIVE) */}
          <div className="notion-section">
            <div className="notion-section-head">
              <h3 className="notion-section-title">{t.projects.sourcesTitle}</h3>
              <button
                type="button"
                className="secondary-button compact-btn"
                disabled={isGenerating}
                onClick={() =>
                  runBreakdown({
                    goal: currentItem.title,
                    deadline: currentItem.date,
                    attachments,
                    textsMap: {},
                    existingRootId: currentItem.id,
                    rootType: currentItem.type || "study",
                  })
                }
              >
                {isGenerating ? t.projects.generatingBtn : `✨ ${t.projects.breakdownSubBtn}`}
              </button>
            </div>

            <div className="source-upload-bar">
              <input
                ref={detailFileRef}
                type="file"
                multiple
                accept=".pdf,.docx,.txt,.md,.csv,.json"
                style={{ display: "none" }}
                onChange={handleDetailLocalFiles}
              />
              <button
                type="button"
                className="ghost-button compact-btn"
                onClick={() => detailFileRef.current?.click()}
              >
                + {t.projects.uploadLocalBtn}
              </button>

              <div className="drive-inline-form">
                <input
                  value={detailDriveName}
                  onChange={(e) => setDetailDriveName(e.target.value)}
                  placeholder={t.projects.driveNamePlaceholder}
                />
                <input
                  value={detailDriveUrl}
                  onChange={(e) => setDetailDriveUrl(e.target.value)}
                  placeholder={t.projects.driveUrlPlaceholder}
                />
                <button
                  type="button"
                  className="ghost-button compact-btn"
                  onClick={handleDetailAddDrive}
                >
                  {t.projects.addDriveBtn}
                </button>
              </div>
            </div>

            {attachments.length ? (
              <div className="attachment-list">
                {attachments.map((att) => (
                  <div className="attachment-chip" key={att.id}>
                    <div className="attachment-info">
                      <span className={`att-kind ${att.kind}`}>
                        {att.kind === "drive" ? t.projects.driveFileTag : t.projects.localFileTag}
                      </span>
                      <strong>{att.name}</strong>
                      {att.size ? <span className="small-muted">{formatFileSize(att.size)}</span> : null}
                    </div>
                    <div className="attachment-actions">
                      <button
                        type="button"
                        className="ghost-button compact-btn"
                        onClick={() => handleOpenAttachment(att)}
                      >
                        {t.projects.openFile}
                      </button>
                      <button
                        type="button"
                        className="delete-task-button"
                        aria-label={t.projects.removeFile}
                        onClick={() => handleDetailRemoveAttachment(att.id)}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="small-muted">{t.projects.sourcesEmpty}</p>
            )}
          </div>

          {/* NOTION-STYLE NOTES */}
          <div className="notion-section">
            <h3 className="notion-section-title">{t.projects.notesTitle}</h3>
            <textarea
              className="notion-notes-area"
              rows={4}
              value={currentItem.notes || ""}
              onChange={(e) => onUpdateTask(currentItem.id, { notes: e.target.value })}
              placeholder={t.projects.notesPlaceholder}
            />
          </div>

          {/* CLICKUP-STYLE NESTED SUB-PROJECTS */}
          <div className="notion-section">
            <div className="notion-section-head">
              <h3 className="notion-section-title">
                {t.projects.subprojectsTitle}
                <span className="section-count">{children.length}</span>
              </h3>
            </div>

            <div className="subproject-add-row">
              <input
                value={newSubTitle}
                onChange={(e) => setNewSubTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddSubproject();
                  }
                }}
                placeholder={t.projects.addSubPlaceholder}
              />
              <button
                type="button"
                className="primary-button"
                disabled={isAddingSub || !newSubTitle.trim()}
                onClick={handleAddSubproject}
              >
                {isAddingSub ? t.projects.addingSubBtn : t.projects.addSubBtn}
              </button>
            </div>

            {children.length ? (
              <div className="subproject-list">
                {children.map((child) => {
                  const childProgress = getProgressStats(child.id, tasks);
                  const grandChildren = getChildren(child.id, tasks);
                  return (
                    <div
                      className={`subproject-row ${child.done ? "done" : ""}`}
                      key={child.id}
                    >
                      <label className="task-check">
                        <input
                          type="checkbox"
                          checked={Boolean(child.done)}
                          onChange={() => onToggleDone(child.id)}
                        />
                      </label>

                      <button
                        type="button"
                        className="subproject-main-btn"
                        onClick={() => onSelectProject(child.id)}
                      >
                        <div className="subproject-title-line">
                          <strong>{child.title}</strong>
                          {child.isUrgent && (
                            <span className="urgent-badge">{t.taskCard.urgent}</span>
                          )}
                          {child.isImportant && (
                            <span className="important-badge">{t.taskCard.important}</span>
                          )}
                          {grandChildren.length > 0 && (
                            <span className="soft-badge">
                              {t.projects.subCount(grandChildren.length)}
                            </span>
                          )}
                        </div>
                        <div className="subproject-meta-line">
                          <span>{child.date} • {child.startTime}</span>
                          <span>• {child.durationValue || 1} {t.units[child.durationUnit] || t.units.hour}</span>
                          {child.type && <span>• {t.taskTypes[child.type] || child.type}</span>}
                          {child.location && <span>• {child.location}</span>}
                          {child.scheduleReminderEnabled !== false && (
                            <span className="mini-tag">{t.projects.scheduleTagOn}</span>
                          )}
                          {child.focusReminderEnabled !== false && (
                            <span className="mini-tag focus">{t.projects.focusTagOn}</span>
                          )}
                        </div>
                      </button>

                      {grandChildren.length > 0 && (
                        <div className="subproject-mini-progress">
                          <div className="progress-track small">
                            <div
                              className="progress-fill"
                              style={{
                                width: `${childProgress.percent}%`,
                                background: typeColors[child.type] || "#0f766e",
                              }}
                            />
                          </div>
                          <span>{childProgress.percent}%</span>
                        </div>
                      )}

                      <button
                        type="button"
                        className="edit-task-button"
                        onClick={() => onSelectProject(child.id)}
                      >
                        →
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="small-muted">{t.projects.subEmpty}</p>
            )}
          </div>
        </div>
      </section>
    );
  }

  // ==================== PROJECTS OVERVIEW SCREEN ====================
  const topLevelProjects = tasks.filter(
    (item) => !item.parentId && (item.isProject || getChildren(item.id, tasks).length > 0)
  );

  return (
    <section className="projects-page">
      <div className="card projects-hero-card">
        <div className="projects-hero-head">
          <div>
            <span className="step-label">{t.projects.kicker}</span>
            <h1>{t.projects.title}</h1>
            <p>{t.projects.subtitle}</p>
          </div>
          <button
            type="button"
            className="secondary-button"
            onClick={handleCreateBlankProject}
          >
            {t.projects.newProjectBtn}
          </button>
        </div>

        <div className="ai-creator-box">
          <div className="card-head">
            <div>
              <h2>{t.projects.aiPanelTitle}</h2>
              <p>{t.projects.aiPanelDesc}</p>
            </div>
          </div>

          <div className="ai-creator-inputs">
            <label className="ai-goal-field">
              {t.projects.goalLabel}
              <input
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                placeholder={t.projects.goalPlaceholder}
              />
            </label>

            <label>
              {t.projects.deadlineLabel}
              <input
                type="date"
                value={goalDeadline}
                onChange={(e) => setGoalDeadline(e.target.value)}
              />
            </label>

            <label>
              {t.projects.typeLabel}
              <select value={goalType} onChange={(e) => setGoalType(e.target.value)}>
                {taskTypeKeys.map((key) => (
                  <option key={key} value={key}>
                    {t.taskTypes[key]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="source-upload-bar">
            <input
              ref={creatorFileRef}
              type="file"
              multiple
              accept=".pdf,.docx,.txt,.md,.csv,.json"
              style={{ display: "none" }}
              onChange={handleCreatorFiles}
            />
            <button
              type="button"
              className="ghost-button compact-btn"
              onClick={() => creatorFileRef.current?.click()}
            >
              + {t.projects.uploadLocalBtn}
            </button>

            <div className="drive-inline-form">
              <input
                value={driveName}
                onChange={(e) => setDriveName(e.target.value)}
                placeholder={t.projects.driveNamePlaceholder}
              />
              <input
                value={driveUrl}
                onChange={(e) => setDriveUrl(e.target.value)}
                placeholder={t.projects.driveUrlPlaceholder}
              />
              <button
                type="button"
                className="ghost-button compact-btn"
                onClick={handleAddCreatorDrive}
              >
                {t.projects.addDriveBtn}
              </button>
            </div>
          </div>

          {pendingAttachments.length > 0 && (
            <div className="attachment-list">
              {pendingAttachments.map((att) => (
                <div className="attachment-chip" key={att.id}>
                  <div className="attachment-info">
                    <span className={`att-kind ${att.kind}`}>
                      {att.kind === "drive" ? t.projects.driveFileTag : t.projects.localFileTag}
                    </span>
                    <strong>{att.name}</strong>
                    {att.size ? <span className="small-muted">{formatFileSize(att.size)}</span> : null}
                  </div>
                  <button
                    type="button"
                    className="delete-task-button"
                    aria-label={t.projects.removeFile}
                    onClick={() => removePendingAttachment(att.id)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="button-row">
            <button
              type="button"
              className="primary-button"
              disabled={isGenerating || (!goalInput.trim() && !pendingAttachments.length)}
              onClick={() =>
                runBreakdown({
                  goal: goalInput.trim(),
                  deadline: goalDeadline,
                  attachments: pendingAttachments,
                  textsMap: pendingTexts,
                  rootType: goalType,
                })
              }
            >
              {isGenerating ? t.projects.generatingBtn : `✨ ${t.projects.generateBtn}`}
            </button>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="section-heading compact" style={{ marginBottom: "14px" }}>
          <h3>
            {t.projects.listTitle}
            <span className="section-count">{topLevelProjects.length}</span>
          </h3>
        </div>

        {topLevelProjects.length ? (
          <div className="projects-grid">
            {topLevelProjects.map((project) => {
              const stats = getProgressStats(project.id, tasks);
              const subCount = getDescendantIds(project.id, tasks).size;
              const fileCount = (project.attachments || []).length;
              const accent = typeColors[project.type] || "#0f766e";

              return (
                <article
                  className="project-card"
                  key={project.id}
                  style={{ borderTopColor: accent }}
                  onClick={() => onSelectProject(project.id)}
                >
                  <div className="project-card-top">
                    <span className="soft-badge">{t.taskTypes[project.type]}</span>
                    <span className="small-muted">
                      {t.projects.duePrefix}: {project.date}
                    </span>
                  </div>

                  <h3>{project.title}</h3>
                  {project.notes && <p className="project-card-notes">{project.notes}</p>}

                  <div className="project-card-progress">
                    <div className="progress-meta">
                      <span>{t.projects.progressLabel}</span>
                      <strong>{stats.percent}%</strong>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{ width: `${stats.percent}%`, background: accent }}
                      />
                    </div>
                  </div>

                  <div className="project-card-footer">
                    <div className="project-card-tags">
                      <span>{t.projects.subCount(subCount)}</span>
                      {fileCount > 0 && <span>• {t.projects.fileCount(fileCount)}</span>}
                    </div>
                    <span className="project-open-link">{t.projects.openDetail}</span>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="empty-state">
            <h4>{t.projects.emptyTitle}</h4>
            <p>{t.projects.emptyDesc}</p>
          </div>
        )}
      </div>
    </section>
  );
}
