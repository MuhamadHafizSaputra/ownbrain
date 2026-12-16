import nodeNotifier from 'node-notifier';
import type { IVaultEngine, TaskWithStats, VaultChangeEvent } from '@second-brain/core';

export interface ReminderNotificationPayload {
  title?: string;
  message: string;
  sound?: boolean | string;
  wait?: boolean;
  appID?: string;
  [key: string]: unknown;
}

export interface ReminderNotifier {
  notify(
    notification: ReminderNotificationPayload,
    callback?: (err: Error | null, response: string, metadata?: unknown) => void,
  ): void;
}

export interface ReminderLogger {
  warn?(obj: unknown, msg?: string): void;
  error?(obj: unknown, msg?: string): void;
}

export interface ReminderSchedulerOptions {
  engine?: IVaultEngine;
  getEngine?: () => IVaultEngine;
  onReminder: (event: VaultChangeEvent) => void;
  enableToast?: boolean;
  notifier?: ReminderNotifier;
  intervalMs?: number;
  logger?: ReminderLogger;
}

export const DEFAULT_REMINDER_INTERVAL_MS = 30_000;

export class ReminderScheduler {
  private readonly resolveEngine: () => IVaultEngine;
  private readonly onReminder: (event: VaultChangeEvent) => void;
  private readonly enableToast: boolean;
  private readonly notifier: ReminderNotifier;
  private readonly intervalMs: number;
  private readonly logger?: ReminderLogger;

  private timer: NodeJS.Timeout | null = null;
  private inFlight = false;
  private readonly processingIds = new Set<string>();

  constructor(options: ReminderSchedulerOptions) {
    if (options.getEngine) {
      this.resolveEngine = options.getEngine;
    } else if (options.engine) {
      const fixedEngine = options.engine;
      this.resolveEngine = () => fixedEngine;
    } else {
      throw new Error('ReminderScheduler requires either engine or getEngine');
    }
    this.onReminder = options.onReminder;
    this.enableToast = options.enableToast ?? true;
    this.notifier = options.notifier ?? nodeNotifier;
    this.intervalMs = options.intervalMs ?? DEFAULT_REMINDER_INTERVAL_MS;
    this.logger = options.logger;
  }

  start(): void {
    if (this.timer !== null) {
      return;
    }
    this.timer = setInterval(() => {
      void this.checkDueReminders();
    }, this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async checkDueReminders(nowIso?: string): Promise<TaskWithStats[]> {
    if (this.inFlight) {
      return [];
    }
    this.inFlight = true;
    const firedTasks: TaskWithStats[] = [];

    try {
      const engine = this.resolveEngine();
      const dueTasks = engine.getDueReminders(nowIso);
      for (const task of dueTasks) {
        if (task.reminder_sent || this.processingIds.has(task.id)) {
          continue;
        }
        if (task.judul === 'Done' || task.judul === 'Archived') {
          continue;
        }

        this.processingIds.add(task.id);
        try {
          if (this.enableToast) {
            try {
              this.notifier.notify({
                title: 'Second Brain Reminder',
                message: task.due ? `${task.title} (Due: ${task.due})` : task.title,
                sound: true,
                appID: 'Second Brain',
              });
            } catch (err) {
              this.logger?.warn?.({ err, taskId: task.id }, 'Failed to trigger Windows toast notification');
            }
          }

          const updatedTask = await engine.markReminderSent(task.id);
          const event: VaultChangeEvent = {
            event: 'reminder',
            entity_type: 'task',
            id: updatedTask.id,
            file_path: updatedTask.file_path,
            source: 'system',
            timestamp: new Date().toISOString(),
            message: updatedTask.title,
          };
          this.onReminder(event);
          firedTasks.push(updatedTask);
        } catch (err) {
          this.logger?.error?.({ err, taskId: task.id }, 'Failed to process due reminder');
        } finally {
          this.processingIds.delete(task.id);
        }
      }
    } catch (err) {
      this.logger?.error?.({ err }, 'Failed to query due reminders');
    } finally {
      this.inFlight = false;
    }

    return firedTasks;
  }
}
