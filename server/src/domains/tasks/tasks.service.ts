import { nanoid } from "nanoid";
import { NotFoundError, ValidationError } from "../../shared/errors.js";
import { labelsService } from "../labels/labels.service.js";
import { tasksRepository } from "./tasks.repository.js";
import { TASK_STATUSES, type TaskSession, type TaskStatus } from "./tasks.types.js";

type TaskRow = NonNullable<ReturnType<typeof tasksRepository.findById>>;

// statusChangedAt is nullable in the schema (so the column could be added
// without a default), but every caller treats it as a timestamp. Falling
// back to createdAt here — the same value migration 0001 backfilled with —
// means the API never hands the client a null it isn't typed for.
function serialize(task: TaskRow) {
  return { ...task, statusChangedAt: task.statusChangedAt ?? task.createdAt };
}

export const tasksService = {
  list(userId: string) {
    return tasksRepository.listByUser(userId).map(serialize);
  },

  // Tasks with their labels and sessions attached — the shape every task
  // endpoint returns. Composing the two domains is a service concern, so
  // the routes stay a thin HTTP layer over a single call.
  listWithRelations(userId: string) {
    const tasks = tasksRepository.listByUser(userId);
    const taskIds = tasks.map((t) => t.id);
    const labelsByTask = labelsService.forTasks(taskIds);
    const sessionsByTask = this.sessionsForTasks(taskIds);
    return tasks.map((task) => ({
      ...serialize(task),
      labels: labelsByTask.get(task.id) ?? [],
      sessions: sessionsByTask.get(task.id) ?? [],
    }));
  },

  withRelations(task: TaskRow) {
    return {
      ...serialize(task),
      labels: labelsService.forTask(task.id),
      sessions: tasksRepository.listSessionsForTask(task.id),
    };
  },

  getOwned(userId: string, id: string) {
    const task = tasksRepository.findById(id, userId);
    if (!task) throw new NotFoundError("Task not found");
    return task;
  },

  create(userId: string, description: string) {
    const trimmed = description.trim();
    if (!trimmed) throw new ValidationError("Task description is required");
    const now = Date.now();
    return serialize(
      tasksRepository.create({
        id: nanoid(),
        userId,
        description: trimmed,
        createdAt: now,
        updatedAt: now,
        statusChangedAt: now,
      })
    );
  },

  update(
    userId: string,
    id: string,
    patch: { description?: string; notes?: string; status?: string; active?: boolean; sleepUntil?: number | null }
  ) {
    const existing = tasksRepository.findById(id, userId);
    if (!existing) throw new NotFoundError("Task not found");

    const now = Date.now();
    const update: Partial<{
      description: string;
      notes: string;
      status: TaskStatus;
      active: boolean;
      updatedAt: number;
      statusChangedAt: number;
      sleepUntil: number | null;
    }> = { updatedAt: now };

    if (patch.description !== undefined) {
      const trimmed = patch.description.trim();
      if (!trimmed) throw new ValidationError("Task description is required");
      update.description = trimmed;
    }
    if (patch.notes !== undefined) {
      update.notes = patch.notes;
    }
    if (patch.status !== undefined) {
      if (!TASK_STATUSES.includes(patch.status as TaskStatus)) throw new ValidationError("Invalid status");
      update.status = patch.status as TaskStatus;
      if (update.status !== existing.status) {
        update.statusChangedAt = now;
      }
    }
    if (patch.active !== undefined) {
      update.active = patch.active;
    }

    if (patch.sleepUntil !== undefined) {
      if (patch.sleepUntil === null) {
        update.sleepUntil = null;
      } else {
        const until = Number(patch.sleepUntil);
        if (!Number.isFinite(until) || until <= now) throw new ValidationError("Wake time must be in the future");
        const finalStatus = update.status ?? existing.status;
        if (finalStatus === "complete" || finalStatus === "rejected") {
          throw new ValidationError("Completed tasks can't sleep");
        }
        update.sleepUntil = until;
        // A sleeping task isn't being worked on.
        update.active = false;
        this.stopSession(id);
      }
    } else if (update.status === "complete" || update.status === "rejected") {
      update.sleepUntil = null;
    }

    const updated = tasksRepository.update(id, userId, update);
    if (!updated) throw new NotFoundError("Task not found");
    return updated;
  },

  remove(userId: string, id: string) {
    const existing = tasksRepository.findById(id, userId);
    if (!existing) throw new NotFoundError("Task not found");
    tasksRepository.delete(id, userId);
  },

  sessionsForTask(taskId: string) {
    return tasksRepository.listSessionsForTask(taskId);
  },

  sessionsForTasks(taskIds: string[]) {
    const rows = tasksRepository.listSessionsForTasks(taskIds);
    const map = new Map<string, TaskSession[]>();
    for (const row of rows) {
      const list = map.get(row.taskId) ?? [];
      list.push(row);
      map.set(row.taskId, list);
    }
    return map;
  },

  // Single-task session control — used when a task's Active checkbox is
  // toggled while the Focus Timer's Work phase is already running, so that
  // task starts/stops receiving credit immediately rather than waiting for
  // the next Work phase boundary.
  startSession(taskId: string) {
    if (!tasksRepository.findOpenSession(taskId)) {
      tasksRepository.createSession({ id: nanoid(), taskId, startedAt: Date.now() });
    }
    return tasksRepository.listSessionsForTask(taskId);
  },

  stopSession(taskId: string) {
    const open = tasksRepository.findOpenSession(taskId);
    if (open) tasksRepository.closeSession(open.id, Date.now());
    return tasksRepository.listSessionsForTask(taskId);
  },

  // A manually-entered session (e.g. retroactively logging time worked
  // without the Active checkbox on) — both endpoints are required, unlike
  // startSession/stopSession which record an in-progress interval.
  addManualSession(taskId: string, startedAt: number, endedAt: number) {
    if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt)) {
      throw new ValidationError("startedAt and endedAt must be valid timestamps");
    }
    if (endedAt <= startedAt) {
      throw new ValidationError("endedAt must be after startedAt");
    }
    tasksRepository.createSession({ id: nanoid(), taskId, startedAt, endedAt });
    return tasksRepository.listSessionsForTask(taskId);
  },

  // Bulk session control — used when the Focus Timer's Work phase itself
  // starts or ends, applying to every task currently marked Active.
  startActiveSessions(userId: string) {
    const now = Date.now();
    for (const task of tasksRepository.listActiveByUser(userId)) {
      if (!tasksRepository.findOpenSession(task.id)) {
        tasksRepository.createSession({ id: nanoid(), taskId: task.id, startedAt: now });
      }
    }
  },

  stopActiveSessions(userId: string) {
    const now = Date.now();
    for (const task of tasksRepository.listActiveByUser(userId)) {
      const open = tasksRepository.findOpenSession(task.id);
      if (open) tasksRepository.closeSession(open.id, now);
    }
  },
};
