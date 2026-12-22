import type { Task, TaskPatch } from "./types";
import { ClosedEyeIcon } from "./TaskRow";

interface Props {
  tasks: Task[];
  onUpdate: (id: string, patch: TaskPatch) => Promise<void>;
}

function formatWake(ms: number) {
  return new Date(ms).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

// Tasks that are asleep. They live only here until their wake time passes,
// when they move to the Inbox.
export function SleepingDogs({ tasks, onUpdate }: Props) {
  const sorted = [...tasks].sort((a, b) => (a.sleepUntil ?? 0) - (b.sleepUntil ?? 0));
  return (
    <section className="recent-activity-panel sleeping-dogs" id="sleeping-dogs">
      <h2>Sleeping Dogs</h2>
      {sorted.length === 0 ? (
        <p className="muted">No sleeping tasks.</p>
      ) : (
        <div className="recent-activity-table-wrap">
          <table className="recent-activity-table">
            <thead>
              <tr>
                <th aria-label="Sleeping" />
                <th>Task</th>
                <th>Wakes</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((task) => (
                <tr key={task.id} data-searchable>
                  <td className="sleeping-dogs-icon" title="Sleeping">
                    <ClosedEyeIcon />
                  </td>
                  <td>{task.description}</td>
                  <td>{formatWake(task.sleepUntil!)}</td>
                  <td>
                    <button type="button" onClick={() => onUpdate(task.id, { sleepUntil: null })}>
                      Wake now
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
