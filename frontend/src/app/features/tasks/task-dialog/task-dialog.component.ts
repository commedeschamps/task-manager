import { CommonModule, formatDate } from '@angular/common';
import { A11yModule } from '@angular/cdk/a11y';
import { AfterViewInit, Component, ElementRef, EventEmitter, HostListener, Input, OnChanges, Output, SimpleChanges, ViewChild, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Task, TaskPriority, TaskStatus, UpdateTaskPayload } from '../../../core/models/task.model';

interface StatusOption {
  value: TaskStatus;
  label: string;
  tone: 'todo' | 'progress' | 'done';
}

@Component({
  selector: 'app-task-dialog',
  standalone: true,
  imports: [CommonModule, A11yModule, ReactiveFormsModule],
  templateUrl: './task-dialog.component.html',
  styleUrl: './task-dialog.component.scss'
})
export class TaskDialogComponent implements OnChanges, AfterViewInit {
  private readonly formBuilder = inject(FormBuilder);

  @Input() task: Task | null = null;
  @Input() initialTitle = '';
  @Input() autoFocus = true;
  @Input() isSaving = false;
  @Output() saveTask = new EventEmitter<UpdateTaskPayload>();
  @Output() cancel = new EventEmitter<void>();
  @Output() deleteTask = new EventEmitter<Task>();

  @ViewChild('titleInput') private titleInput?: ElementRef<HTMLInputElement>;

  readonly statusOptions: StatusOption[] = [
    { value: 'TO_DO', label: 'TO DO', tone: 'todo' },
    { value: 'IN_PROGRESS', label: 'IN PROGRESS', tone: 'progress' },
    { value: 'DONE', label: 'DONE', tone: 'done' }
  ];

  readonly priorityOptions: Array<{ value: TaskPriority; label: string }> = [
    { value: 'LOW', label: 'Низкий' },
    { value: 'MEDIUM', label: 'Средний' },
    { value: 'HIGH', label: 'Высокий' }
  ];

  readonly form = this.formBuilder.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(200)]],
    description: ['', [Validators.maxLength(2000)]],
    status: this.formBuilder.nonNullable.control<TaskStatus>('TO_DO'),
    priority: this.formBuilder.nonNullable.control<TaskPriority>('MEDIUM'),
    dueDate: this.formBuilder.control<string | null>(null),
    tags: ['', [Validators.maxLength(247)]]
  });

  get titleError(): string {
    const control = this.form.controls.title;

    if (!control.touched || control.valid) {
      return '';
    }

    if (control.hasError('required')) {
      return 'Введите название задачи.';
    }

    return 'Название должно быть не длиннее 200 символов.';
  }

  ngOnChanges(_: SimpleChanges): void {
    this.form.reset({
      title: this.task?.title ?? this.initialTitle,
      description: this.task?.description ?? '',
      status: this.task?.status ?? 'TO_DO',
      priority: this.task?.priority ?? 'MEDIUM',
      dueDate: this.task?.dueDate ?? null,
      tags: this.task?.tags.join(', ') ?? ''
    });
    queueMicrotask(() => this.focusTitle());
  }

  ngAfterViewInit(): void {
    this.focusTitle();
  }

  @HostListener('window:keydown', ['$event'])
  handleDialogKeys(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.requestCancel();
    }

    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      this.submit();
    }
  }

  setStatus(status: TaskStatus): void {
    this.form.controls.status.setValue(status);
  }

  setPriority(priority: TaskPriority): void {
    this.form.controls.priority.setValue(priority);
  }

  submit(): void {
    this.form.markAllAsTouched();

    if (this.form.invalid || this.tagsError()) {
      this.focusTitle();
      return;
    }

    const value = this.form.getRawValue();
    this.saveTask.emit({
      title: value.title.trim(),
      description: value.description.trim(),
      status: value.status,
      priority: value.priority,
      dueDate: value.dueDate || null,
      tags: this.parseTags(value.tags)
    });
  }

  createdLabel(): string {
    const value = this.task?.createdAt ? new Date(this.task.createdAt) : new Date();
    return formatDate(value, 'dd.MM.yyyy, HH:mm', 'ru-RU');
  }

  updatedLabel(): string {
    return formatDate(new Date(this.task?.updatedAt ?? this.task?.createdAt ?? new Date()), 'dd.MM.yyyy, HH:mm', 'ru-RU');
  }

  completedLabel(): string {
    return formatDate(new Date(this.task?.completedAt ?? new Date()), 'dd.MM.yyyy, HH:mm', 'ru-RU');
  }

  tagsError(): string {
    const tags = this.parseTags(this.form.controls.tags.value);
    if (tags.length > 8) {
      return 'Можно добавить не более 8 тегов.';
    }
    if (tags.some((tag) => tag.length > 30)) {
      return 'Тег должен быть не длиннее 30 символов.';
    }
    return '';
  }

  requestCancel(): void {
    if (this.form.dirty && !window.confirm('Закрыть без сохранения? Изменения будут потеряны.')) {
      return;
    }
    this.cancel.emit();
  }

  dueDateHint(): string {
    const value = this.form.controls.dueDate.value;

    if (!value) {
      return 'Без даты выполнения';
    }

    return new Intl.DateTimeFormat('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(new Date(`${value}T12:00:00`));
  }

  private focusTitle(): void {
    if (!this.autoFocus) {
      return;
    }

    this.titleInput?.nativeElement.focus();
  }

  private parseTags(value: string): string[] {
    return [...new Set(value.split(',').map((tag) => tag.trim().toLowerCase()).filter(Boolean))];
  }
}
