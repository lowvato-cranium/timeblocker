import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { LabelPicker } from "../labels/LabelPicker";
import type { Label } from "../labels/types";
import { formatDuration } from "../../shared/format";
import { TaskEditModal } from "./TaskEditModal";
import { type TaskPatch, STATUS_LABELS, type Task, type TaskStatus } from "./types";

interface Props {
  task: Task;
  labelCatalog: Label[];
  onUpdate: (id: string, patch: TaskPatch) => Promise<void>;
  onRemove: (id: string) => void;
  onAddLabel: (taskId: string, key: string, value: string) => void;
  onRemoveLabel: (taskId: string, labelId: string) => void;
  onSetActive: (taskId: string, active: boolean) => void;
  onAddSession: (taskId: string, startedAt: number, endedAt: number) => Promise<void>;
  defaultCollapsed?: boolean;
  // Color the row pulses in once a sleeping task has woken up.
  wakeColor?: string;
}

// A shut eye: a downward eyelid curve with lashes.
export function ClosedEyeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 9c3.5 5 14.5 5 18 0" />
      <path d="M12 14.2V17M6.5 12.8l-1.6 2.2M17.5 12.8l1.6 2.2" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z" />
      <path d="M15 6.75L17.25 9" />
    </svg>
  );
}

// A single horizontal bar — the "shrink" affordance shown while a task is
// expanded, evoking a minimize control.
function CollapseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
      <rect x="4" y="11" width="16" height="2" rx="1" />
    </svg>
  );
}

// An outlined square — the "expand" affordance shown while a task is
// collapsed, evoking a maximize control.
function ExpandIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="5" y="5" width="14" height="14" rx="2" />
    </svg>
  );
}

// Maps the leading number of a "priority:<n>-<label>" value (e.g. "1-High")
// to the top-bar color it should render. Any priority value that doesn't
// start with one of these digits (or a task with no priority label at all)
// gets no special top bar — just the default thin border.
const PRIORITY_BAR_CLASS: Record<string, string> = {
  "1": "priority-1", // High — red
  "2": "priority-2", // Medium — amber
  "3": "priority-3", // Low — grey
  "5": "priority-5", // Recurring — blue
};

function getPriorityBarClass(task: Task): string | null {
  const priorityLabel = task.labels.find((l) => l.key === "priority");
  if (!priorityLabel) return null;
  const match = priorityLabel.value.match(/^(\d+)/);
  if (!match) return null;
  return PRIORITY_BAR_CLASS[match[1]] ?? null;
}

export function TaskRow({
  task,
  labelCatalog,
  onUpdate,
  onRemove,
  onAddLabel,
  onRemoveLabel,
  onSetActive,
  onAddSession,
  defaultCollapsed = false,
  wakeColor,
}: Props) {
  const [notes, setNotes] = useState(task.notes);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  // Notes are rarely used, so the textarea stays hidden until asked for.
  const [notesOpen, setNotesOpen] = useState(false);
  const [sleepValue, setSleepValue] = useState("");
  const [sleepError, setSleepError] = useState<string | null>(null);

  const canSleep = task.status !== "complete" && task.status !== "rejected";
  // Past its wake time and not yet acknowledged: pulses until clicked.
  const woken = task.sleepUntil !== null && task.sleepUntil <= Date.now();

  // Picking a wake time is what turns sleep on — once a valid future time is
  // entered (and left alone briefly, so a half-typed date isn't committed),
  // the task is put to sleep until then.
  useEffect(() => {
    if (!sleepValue) {
      setSleepError(null);
      return;
    }
    const ms = new Date(sleepValue).getTime();
    if (!Number.isFinite(ms)) return;
    if (ms <= Date.now()) {
      setSleepError("Pick a time in the future.");
      return;
    }
    setSleepError(null);
    const id = window.setTimeout(() => {
      onUpdate(task.id, { sleepUntil: ms }).catch((err) =>
        setSleepError(err instanceof Error ? err.message : "Could not put task to sleep")
      );
    }, 700);
    return () => window.clearTimeout(id);
  }, [sleepValue]);

  // Keeps the inline textarea in sync when notes change from elsewhere —
  // namely a save from the edit modal.
  useEffect(() => setNotes(task.notes), [task.notes]);

  const appliedLabelIds = useMemo(() => new Set(task.labels.map((l) => l.id)), [task.labels]);
  const priorityBarClass = useMemo(() => getPriorityBarClass(task), [task.labels]);

  const sessionSummary = useMemo(() => {
    if (task.sessions.length === 0) return null;
    const now = Date.now();
    const totalMs = task.sessions.reduce((sum, s) => sum + ((s.endedAt ?? now) - s.startedAt), 0);
    const hasOpenSession = task.sessions.some((s) => s.endedAt === null);
    return { count: task.sessions.length, totalMs, hasOpenSession };
  }, [task.sessions]);

  function handleStatusChange(e: ChangeEvent<HTMLSelectElement>) {
    onUpdate(task.id, { status: e.target.value as TaskStatus });
  }

  function handleNotesBlur() {
    if (notes !== task.notes) onUpdate(task.id, { notes });
  }

  const rowClassName = [
    "task-row",
    `status-${task.status}`,
    priorityBarClass,
    collapsed ? "task-row-collapsed" : null,
    woken ? "task-row-woken" : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <li
      className={rowClassName}
      data-searchable
      style={woken && wakeColor ? ({ "--wake-color": wakeColor } as React.CSSProperties) : undefined}
      onClick={woken ? () => onUpdate(task.id, { sleepUntil: null }) : undefined}
    >
      <div className="task-row-main">
        <input
          type="checkbox"
          className="task-active-checkbox"
          checked={task.active}
          onChange={(e) => onSetActive(task.id, e.target.checked)}
          aria-label={task.active ? "Mark task inactive" : "Mark task active"}
          title={task.active ? "Active" : "Not active"}
        />
        <span className="task-description">{task.description}</span>
        <select value={task.status} onChange={handleStatusChange} aria-label="Task status">
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button className="task-remove" onClick={() => onRemove(task.id)} aria-label="Remove task">
          ×
        </button>
        {task.sleepUntil !== null && (
          <span className="task-sleep-indicator" title="Sleeping task that has woken up" aria-label="Woken sleeping task">
            <ClosedEyeIcon />
          </span>
        )}
        <button type="button" className="task-edit-btn" onClick={() => setEditOpen(true)} aria-label="Edit task">
          <PencilIcon />
        </button>
        <button
          type="button"
          className="task-collapse-btn"
          onClick={() => setCollapsed((v) => !v)}
          aria-label={collapsed ? "Expand task" : "Collapse task"}
          title={collapsed ? "Expand" : "Collapse"}
        >
          {collapsed ? <ExpandIcon /> : <CollapseIcon />}
        </button>
      </div>

      {!collapsed && (
        <>
          {sessionSummary && (
            <div className="task-sessions-summary muted">
              {sessionSummary.count} {sessionSummary.count === 1 ? "session" : "sessions"} ·{" "}
              {formatDuration(sessionSummary.totalMs)}
              {sessionSummary.hasOpenSession && " (in progress)"}
            </div>
          )}

          <div className="task-labels">
            {task.labels.map((label) => (
              <span key={label.id} className="label-chip">
                {label.key}:{label.value}
                <button
                  type="button"
                  className="label-chip-remove"
                  onClick={() => onRemoveLabel(task.id, label.id)}
                  aria-label={`Remove label ${label.key}:${label.value}`}
                >
                  ×
                </button>
              </span>
            ))}
            <div className="label-add-wrap">
              <button type="button" className="label-add-btn" onClick={() => setPickerOpen((v) => !v)}>
                + Label
              </button>
              {pickerOpen && (
                <LabelPicker
                  labels={labelCatalog}
                  excludeIds={appliedLabelIds}
                  onSelect={(key, value) => {
                    onAddLabel(task.id, key, value);
                    setPickerOpen(false);
                  }}
                  onClose={() => setPickerOpen(false)}
                />
              )}
            </div>
            {canSleep && (
              <label className="task-sleep-picker" title="Set a wake time to put this task to sleep">
                Sleep until
                <input type="datetime-local" value={sleepValue} onChange={(e) => setSleepValue(e.target.value)} />
                {sleepError && <span className="error">{sleepError}</span>}
              </label>
            )}
            <button type="button" className="label-add-btn" onClick={() => setNotesOpen((v) => !v)} aria-expanded={notesOpen}>
              {notesOpen ? "Hide notes" : task.notes.trim() ? "Notes •" : "Notes"}
            </button>
          </div>

          {notesOpen && (
            <textarea
              className="task-notes"
              placeholder="Notes..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={handleNotesBlur}
              autoFocus
            />
          )}
        </>
      )}

      {editOpen && (
        <TaskEditModal
          task={task}
          onClose={() => setEditOpen(false)}
          onSave={(patch) => onUpdate(task.id, patch)}
          onAddSession={(startedAt, endedAt) => onAddSession(task.id, startedAt, endedAt)}
        />
      )}
    </li>
  );
}
