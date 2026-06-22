import { formatDate } from '@angular/common';
import { Component, EventEmitter, HostListener, Input, Output, signal } from '@angular/core';
import { LucideCheck } from '@lucide/angular';
import { Task, TaskPriority, TaskStatus } from '../../../core/models/task.model';

@Component({
  selector: 'app-task-row',
  standalone: true,
  imports: [LucideCheck],
  templateUrl: './task-row.component.html',
  styleUrl: './task-row.component.scss'
})
export class TaskRowComponent {
  @Input({ required: true }) task!: Task;
  @Input() selected = false;
  @Input() holidayDates = new Set<string>();
  @Output() editTask = new EventEmitter<Task>();
  @Output() deleteTask = new EventEmitter<Task>();
  @Output() toggleDone = new EventEmitter<Task>();
  @Output() moveTask = new EventEmitter<TaskStatus>();
  @Output() duplicateTask = new EventEmitter<Task>();
  @Output() selectionChange = new EventEmitter<{ task: Task; shiftKey: boolean }>();
  readonly menuOpen = signal(false);

  edit(): void {
    this.menuOpen.set(false);
    this.editTask.emit(this.task);
  }

  delete(event: MouseEvent): void {
    event.stopPropagation();
    this.menuOpen.set(false);
    this.deleteTask.emit(this.task);
  }

  toggle(event: MouseEvent): void {
    event.stopPropagation();
    this.menuOpen.set(false);
    this.toggleDone.emit(this.task);
  }

  toggleMenu(event: MouseEvent): void {
    event.stopPropagation();
    this.menuOpen.update((value) => !value);
  }

  move(status: TaskStatus, event: MouseEvent): void {
    event.stopPropagation();
    this.menuOpen.set(false);
    this.moveTask.emit(status);
  }

  duplicate(event: MouseEvent): void {
    event.stopPropagation();
    this.menuOpen.set(false);
    this.duplicateTask.emit(this.task);
  }

  select(event: MouseEvent): void {
    event.stopPropagation();
    this.selectionChange.emit({ task: this.task, shiftKey: event.shiftKey });
  }

  handleRowKey(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.edit();
    }
  }

  @HostListener('document:click')
  closeMenu(): void {
    this.menuOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  closeMenuOnEscape(): void {
    this.menuOpen.set(false);
  }

  dateLabel(): string {
    if (!this.task.dueDate) {
      return 'Без даты';
    }

    return formatDate(new Date(`${this.task.dueDate}T12:00:00`), 'dd.MM', 'ru-RU');
  }

  dateTitle(): string {
    const createdAt = formatDate(new Date(this.task.createdAt), 'dd.MM.yyyy, HH:mm', 'ru-RU');

    if (!this.task.dueDate) {
      return `Создано: ${createdAt}`;
    }

    const dueDate = formatDate(new Date(`${this.task.dueDate}T12:00:00`), 'dd.MM.yyyy', 'ru-RU');
    return `Дата выполнения: ${dueDate}. Создано: ${createdAt}`;
  }

  isOverdue(): boolean {
    if (!this.task.dueDate || this.task.status === 'DONE') {
      return false;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dueDate = new Date(`${this.task.dueDate}T00:00:00`);
    return dueDate.getTime() < today.getTime();
  }

  isHoliday(): boolean {
    return !!this.task.dueDate && this.holidayDates.has(this.task.dueDate);
  }

  isWeekend(): boolean {
    if (!this.task.dueDate) {
      return false;
    }
    const day = new Date(`${this.task.dueDate}T12:00:00`).getDay();
    return day === 0 || day === 6;
  }

  priorityLabel(): string {
    const labels: Record<TaskPriority, string> = {
      LOW: 'Низкий',
      MEDIUM: 'Средний',
      HIGH: 'Высокий'
    };
    return labels[this.task.priority];
  }
}
