import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { StatusRailViewModel, Task, TaskStatus } from '../../../core/models/task.model';
import { TaskRowComponent } from '../task-row/task-row.component';

export interface MoveTaskRequest {
  task: Task;
  status: TaskStatus;
}

export interface SelectTaskRequest {
  task: Task;
  shiftKey: boolean;
}

@Component({
  selector: 'app-status-rail',
  standalone: true,
  imports: [CommonModule, DragDropModule, TaskRowComponent],
  templateUrl: './status-rail.component.html',
  styleUrl: './status-rail.component.scss'
})
export class StatusRailComponent {
  @Input({ required: true }) rail!: StatusRailViewModel;
  @Input() selectedTaskIds = new Set<string>();
  @Input() holidayDates = new Set<string>();
  @Output() editTask = new EventEmitter<Task>();
  @Output() deleteTask = new EventEmitter<Task>();
  @Output() toggleDone = new EventEmitter<Task>();
  @Output() moveTask = new EventEmitter<MoveTaskRequest>();
  @Output() duplicateTask = new EventEmitter<Task>();
  @Output() selectionChange = new EventEmitter<SelectTaskRequest>();
  readonly collapsed = signal(false);

  visibleTasks(): Task[] {
    return this.collapsed() ? this.rail.tasks.slice(0, 3) : this.rail.tasks;
  }

  toggleCollapsed(): void {
    this.collapsed.update((value) => !value);
  }

  statusLabel(): string {
    const labels: Record<TaskStatus, string> = {
      TO_DO: 'К выполнению',
      IN_PROGRESS: 'В работе',
      DONE: 'Завершено'
    };
    return labels[this.rail.status];
  }

  drop(event: CdkDragDrop<Task[]>): void {
    const task = event.item.data as Task | undefined;

    if (!task || task.status === this.rail.status) {
      return;
    }

    this.moveTask.emit({ task, status: this.rail.status });
  }

  trackTask(_: number, task: Task): string {
    return task.id;
  }
}
