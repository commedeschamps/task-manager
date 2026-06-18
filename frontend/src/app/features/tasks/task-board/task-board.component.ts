import { A11yModule } from '@angular/cdk/a11y';
import { OverlayModule } from '@angular/cdk/overlay';
import { CommonModule } from '@angular/common';
import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideActivity,
  LucideCalendar,
  LucideCheckCircle2,
  LucideCommand,
  LucideDownload,
  LucideInbox,
  LucidePencil,
  LucidePlus,
  LucideSearch,
  LucideSettings,
  LucideSlidersHorizontal,
  LucideTrash2,
  LucideUpload,
  LucideX,
  LucideZap
} from '@lucide/angular';
import { addDays, endOfWeek, format, isBefore, isWithinInterval, parseISO, startOfToday } from 'date-fns';
import { ru } from 'date-fns/locale';
import { Subject, debounceTime, distinctUntilChanged, forkJoin, takeUntil } from 'rxjs';
import { CreateTaskPayload, StatusRailViewModel, Task, TaskPriority, TaskStatus, UpdateTaskPayload } from '../../../core/models/task.model';
import { TaskService } from '../../../core/services/task.service';
import { DeleteConfirmDialogComponent } from '../delete-confirm-dialog/delete-confirm-dialog.component';
import { EmptyStateComponent } from '../empty-state/empty-state.component';
import { ErrorAlertComponent } from '../error-alert/error-alert.component';
import { MoveTaskRequest, StatusRailComponent } from '../status-rail/status-rail.component';
import { TaskDialogComponent } from '../task-dialog/task-dialog.component';

type ActiveView = 'tasks' | 'activity' | 'calendar' | 'filters' | 'settings';
type FilterStatus = 'ALL' | TaskStatus;
type FilterPriority = 'ALL' | TaskPriority;
type DateFilter = 'ALL' | 'TODAY' | 'THIS_WEEK' | 'NO_DATE' | 'OVERDUE';
type SortMode = 'createdNewest' | 'createdOldest' | 'dueDate' | 'title' | 'priority';
type ActivityType = 'created' | 'updated' | 'deleted' | 'moved' | 'priority' | 'completed' | 'imported' | 'exported';
type ActivityFilter = 'ALL' | 'created' | 'updated' | 'completed' | 'deleted';
type CommandType = 'create' | 'view' | 'filter' | 'task';

interface ErrorState {
  title: string;
  text: string;
}

interface ActivityEvent {
  id: string;
  type: ActivityType;
  title: string;
  detail: string;
  timestamp: string;
  taskId?: string;
}

interface ActivityGroup {
  key: string;
  label: string;
  events: ActivityEvent[];
}

interface AgendaGroup {
  key: string;
  title: string;
  subtitle: string;
  tasks: Task[];
}

interface QuickFilter {
  id: string;
  label: string;
  description: string;
  status: FilterStatus;
  date: DateFilter;
  priority: FilterPriority;
}

interface SavedView extends QuickFilter {
  count: number;
}

interface CommandItem {
  id: string;
  type: CommandType;
  title: string;
  subtitle: string;
  run: () => void;
}

interface StatusMeta {
  status: TaskStatus;
  label: 'TO DO' | 'IN PROGRESS' | 'DONE';
  tone: 'todo' | 'progress' | 'done';
}

interface UndoAction {
  label: string;
  run: () => void;
}

interface ImportPreview {
  tasks: CreateTaskPayload[];
  filename: string;
}

const STATUS_META: StatusMeta[] = [
  { status: 'TO_DO', label: 'TO DO', tone: 'todo' },
  { status: 'IN_PROGRESS', label: 'IN PROGRESS', tone: 'progress' },
  { status: 'DONE', label: 'DONE', tone: 'done' }
];

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  HIGH: 0,
  MEDIUM: 1,
  LOW: 2
};

const VIEW_STORAGE_KEY = 'task-manager:last-view';
const SETTINGS_STORAGE_KEY = 'task-manager:settings';

@Component({
  selector: 'app-task-board',
  standalone: true,
  imports: [
    CommonModule,
    A11yModule,
    OverlayModule,
    FormsModule,
    LucideActivity,
    LucideCalendar,
    LucideCheckCircle2,
    LucideCommand,
    LucideDownload,
    LucideInbox,
    LucidePencil,
    LucidePlus,
    LucideSearch,
    LucideSettings,
    LucideSlidersHorizontal,
    LucideTrash2,
    LucideUpload,
    LucideX,
    LucideZap,
    DeleteConfirmDialogComponent,
    EmptyStateComponent,
    ErrorAlertComponent,
    StatusRailComponent,
    TaskDialogComponent
  ],
  templateUrl: './task-board.component.html',
  styleUrl: './task-board.component.scss'
})
export class TaskBoardComponent implements OnInit, OnDestroy {
  private readonly taskService = inject(TaskService);
  private successTimer?: ReturnType<typeof setTimeout>;
  private readonly destroy$ = new Subject<void>();
  private readonly searchInput$ = new Subject<string>();
  readonly statusMeta = STATUS_META;

  @ViewChild('searchInput') private searchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('commandInput') private commandInput?: ElementRef<HTMLInputElement>;
  @ViewChild('inspectorTitleInput') private inspectorTitleInput?: ElementRef<HTMLInputElement>;
  @ViewChild('importInput') private importInput?: ElementRef<HTMLInputElement>;

  readonly tasks = signal<Task[]>([]);
  readonly isLoading = signal(true);
  readonly searchDraft = signal('');
  readonly searchQuery = signal('');
  readonly activeView = signal<ActiveView>(this.initialView());
  readonly filtersOpen = signal(false);
  readonly commandOpen = signal(false);
  readonly commandValue = signal('');
  readonly commandIndex = signal(0);
  readonly searchLoading = signal(false);
  readonly statusFilter = signal<FilterStatus>('ALL');
  readonly priorityFilter = signal<FilterPriority>('ALL');
  readonly dateFilter = signal<DateFilter>('ALL');
  readonly sortMode = signal<SortMode>('createdNewest');
  readonly activityFilter = signal<ActivityFilter>('ALL');
  readonly hideDone = signal(this.loadBooleanSetting('hideDone', false));
  readonly compactMode = signal(this.loadBooleanSetting('compactMode', false));
  readonly overdueFirst = signal(this.loadBooleanSetting('overdueFirst', true));
  readonly confirmComplete = signal(this.loadBooleanSetting('confirmComplete', false));
  readonly rememberLastView = signal(this.loadBooleanSetting('rememberLastView', true));
  readonly autoFocusCreate = signal(this.loadBooleanSetting('autoFocusCreate', true));
  readonly openInInspector = signal(this.loadBooleanSetting('openInInspector', true));
  readonly autoFocusQuickAdd = signal(this.loadBooleanSetting('autoFocusQuickAdd', true));
  readonly showShortcutHints = signal(this.loadBooleanSetting('showShortcutHints', true));
  readonly editorTask = signal<Task | null | undefined>(undefined);
  readonly inspectorTask = signal<Task | null>(null);
  readonly inspectorTitle = signal('');
  readonly inspectorDescription = signal('');
  readonly inspectorStatus = signal<TaskStatus>('TO_DO');
  readonly inspectorPriority = signal<TaskPriority>('MEDIUM');
  readonly inspectorDueDate = signal<string | null>(null);
  readonly shortcutHelpOpen = signal(false);
  readonly deleteTarget = signal<Task | null>(null);
  readonly error = signal<ErrorState | null>(null);
  readonly retryAction = signal<(() => void) | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly undoAction = signal<UndoAction | null>(null);
  readonly activities = signal<ActivityEvent[]>([]);
  readonly importPreview = signal<ImportPreview | null>(null);
  readonly lastUpdated = signal<Date | null>(null);

  readonly quickFilters: QuickFilter[] = [
    { id: 'all', label: 'Все задачи', description: 'Полный список', status: 'ALL', date: 'ALL', priority: 'ALL' },
    { id: 'today', label: 'Сегодня', description: 'Задачи с датой выполнения сегодня', status: 'ALL', date: 'TODAY', priority: 'ALL' },
    { id: 'overdue', label: 'Просрочено', description: 'Активные задачи с прошедшей датой', status: 'ALL', date: 'OVERDUE', priority: 'ALL' },
    { id: 'no-date', label: 'Без даты', description: 'Незапланированные задачи', status: 'ALL', date: 'NO_DATE', priority: 'ALL' },
    { id: 'high', label: 'Высокий приоритет', description: 'Самые важные задачи', status: 'ALL', date: 'ALL', priority: 'HIGH' },
    { id: 'progress', label: 'В работе', description: 'Задачи в процессе', status: 'IN_PROGRESS', date: 'ALL', priority: 'ALL' },
    { id: 'done', label: 'Завершённые', description: 'Готовые задачи', status: 'DONE', date: 'ALL', priority: 'ALL' }
  ];

  readonly filteredTasks = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const statusFilter = this.statusFilter();
    const priorityFilter = this.priorityFilter();
    const dateFilter = this.dateFilter();
    const hideDone = this.hideDone();
    const sortMode = this.sortMode();

    const filtered = this.tasks().filter((task) => {
      if (hideDone && task.status === 'DONE') {
        return false;
      }

      if (statusFilter !== 'ALL' && task.status !== statusFilter) {
        return false;
      }

      if (priorityFilter !== 'ALL' && task.priority !== priorityFilter) {
        return false;
      }

      if (!this.matchesDateFilter(task, dateFilter)) {
        return false;
      }

      if (!query) {
        return true;
      }

      return [task.title, task.description ?? ''].join(' ').toLowerCase().includes(query);
    });

    return [...filtered].sort((first, second) => this.compareTasks(first, second, sortMode));
  });

  readonly rails = computed<StatusRailViewModel[]>(() => {
    const tasks = this.filteredTasks();
    const statusFilter = this.statusFilter();
    const hideDone = this.hideDone();

    return STATUS_META
      .filter((meta) => !hideDone || meta.status !== 'DONE')
      .filter((meta) => statusFilter === 'ALL' || meta.status === statusFilter)
      .map((meta) => ({
        status: meta.status,
        label: meta.label,
        tone: meta.tone,
        tasks: tasks.filter((task) => task.status === meta.status)
      }));
  });

  readonly totalCount = computed(() => this.tasks().length);
  readonly filteredCount = computed(() => this.filteredTasks().length);
  readonly isEmpty = computed(() => this.tasks().length === 0);
  readonly noResults = computed(() => !this.isEmpty() && this.filteredTasks().length === 0);
  readonly undatedCount = computed(() => this.tasks().filter((task) => !task.dueDate).length);
  readonly calendarTaskCount = computed(() => this.tasks().filter((task) => !!task.dueDate).length);
  readonly todayCount = computed(() => this.tasks().filter((task) => task.dueDate === this.todayKey()).length);
  readonly overdueCount = computed(() => this.tasks().filter((task) => this.isOverdue(task)).length);
  readonly inProgressCount = computed(() => this.tasks().filter((task) => task.status === 'IN_PROGRESS').length);
  readonly completedWeekCount = computed(() => this.tasks().filter((task) => task.status === 'DONE' && this.completedThisWeek(task)).length);
  readonly highPriorityCount = computed(() => this.tasks().filter((task) => task.priority === 'HIGH').length);

  readonly savedViews = computed<SavedView[]>(() => this.quickFilters.map((filter) => ({
    ...filter,
    count: this.countForQuickFilter(filter)
  })));

  readonly commandResults = computed<CommandItem[]>(() => {
    const value = this.commandValue().trim();
    const needle = value.toLowerCase();
    const items: CommandItem[] = [];

    if (value) {
      const parsed = this.parseQuickAdd(value);
      if (parsed.title) {
        items.push({
          id: 'create',
          type: 'create',
          title: `Создать задачу "${parsed.title}"`,
          subtitle: `${this.priorityLabel(parsed.priority ?? 'MEDIUM')} · ${this.statusCommandLabel(parsed.status ?? 'TO_DO')}`,
          run: () => this.submitCommandCreate()
        });
      }
    }

    const views: Array<{ view: ActiveView; label: string }> = [
      { view: 'tasks', label: 'Задачи' },
      { view: 'calendar', label: 'Календарь' },
      { view: 'activity', label: 'Активность' },
      { view: 'filters', label: 'Фильтры' },
      { view: 'settings', label: 'Настройки' }
    ];

    for (const view of views) {
      if (!needle || view.label.toLowerCase().includes(needle)) {
        items.push({
          id: `view-${view.view}`,
          type: 'view',
          title: `Открыть: ${view.label}`,
          subtitle: 'Перейти в раздел',
          run: () => {
            this.selectView(view.view);
            this.closeCommandCenter();
          }
        });
      }
    }

    for (const filter of this.quickFilters.filter((item) => item.id !== 'all')) {
      if (!needle || [filter.label, filter.description].join(' ').toLowerCase().includes(needle)) {
        items.push({
          id: `filter-${filter.id}`,
          type: 'filter',
          title: `Фильтр: ${filter.label}`,
          subtitle: filter.description,
          run: () => {
            this.applyQuickFilter(filter);
            this.closeCommandCenter();
          }
        });
      }
    }

    const matchedTasks = needle
      ? this.tasks().filter((task) => [task.title, task.description ?? ''].join(' ').toLowerCase().includes(needle)).slice(0, 6)
      : this.tasks().slice(0, 4);

    for (const task of matchedTasks) {
      items.push({
        id: `task-${task.id}`,
        type: 'task',
        title: `Открыть: ${task.title}`,
        subtitle: `${this.statusLabel(task.status)} · ${this.priorityLabel(task.priority)} · ${this.dateLabel(task)}`,
        run: () => {
          this.openEdit(task);
          this.closeCommandCenter();
        }
      });
    }

    return items.slice(0, 12);
  });

  readonly agendaGroups = computed<AgendaGroup[]>(() => {
    const tasks = this.filteredTasks();
    const today = this.todayKey();
    const tomorrow = this.offsetDateKey(1);
    const groups: AgendaGroup[] = [
      {
        key: 'today',
        title: `Сегодня, ${this.formatAgendaDate(today)}`,
        subtitle: 'Задачи на сегодня',
        tasks: tasks.filter((task) => task.dueDate === today)
      },
      {
        key: 'tomorrow',
        title: `Завтра, ${this.formatAgendaDate(tomorrow)}`,
        subtitle: 'Следующий день',
        tasks: tasks.filter((task) => task.dueDate === tomorrow)
      },
      {
        key: 'week',
        title: 'На этой неделе',
        subtitle: 'После завтра и до конца недели',
        tasks: tasks.filter((task) => this.isThisWeek(task) && task.dueDate !== today && task.dueDate !== tomorrow)
      },
      {
        key: 'later',
        title: 'Позже',
        subtitle: 'Следующие недели',
        tasks: tasks.filter((task) => !!task.dueDate && !this.isThisWeek(task) && !this.isOverdue(task))
      },
      {
        key: 'no-date',
        title: 'Без даты',
        subtitle: 'Эти задачи не запланированы.',
        tasks: tasks.filter((task) => !task.dueDate)
      }
    ];

    const overdue = tasks.filter((task) => this.isOverdue(task));
    return overdue.length > 0
      ? [{ key: 'overdue', title: 'Просрочено', subtitle: 'Требует внимания', tasks: overdue }, ...groups]
      : groups;
  });

  readonly visibleSettingsSummary = computed(() => [
    this.compactMode() ? 'Компактные строки' : 'Обычная плотность',
    this.hideDone() ? 'завершённые скрыты' : 'завершённые показаны',
    this.overdueFirst() ? 'просроченные сверху' : 'обычная сортировка'
  ].join(' / '));

  readonly activityGroups = computed<ActivityGroup[]>(() => {
    const groups = new Map<string, ActivityEvent[]>();

    for (const activity of this.filteredActivities()) {
      const key = format(parseISO(activity.timestamp), 'yyyy-MM-dd');
      groups.set(key, [...(groups.get(key) ?? []), activity]);
    }

    return [...groups.entries()].map(([key, events]) => ({
      key,
      label: this.activityGroupLabel(key),
      events
    }));
  });

  readonly filteredActivities = computed(() => {
    const filter = this.activityFilter();

    if (filter === 'ALL') {
      return this.activities();
    }

    if (filter === 'updated') {
      return this.activities().filter((activity) => ['updated', 'moved', 'priority'].includes(activity.type));
    }

    return this.activities().filter((activity) => activity.type === filter);
  });

  ngOnInit(): void {
    this.searchInput$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        takeUntil(this.destroy$)
      )
      .subscribe((value) => {
        this.searchQuery.set(value.trim());
        this.searchLoading.set(false);
      });

    this.loadTasks();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.closeSuccess();
  }

  isMacPlatform(): boolean {
    return typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform);
  }

  quickActionShortcut(): string {
    return this.isMacPlatform() ? '⌘K' : 'Ctrl K';
  }

  @HostListener('window:keydown', ['$event'])
  handleGlobalKeys(event: KeyboardEvent): void {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.openCommandCenter();
      return;
    }

    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && this.inspectorTask()) {
      event.preventDefault();
      this.saveInspector();
      return;
    }

    if (event.key === '?' && !this.isTextInput(event.target)) {
      event.preventDefault();
      this.shortcutHelpOpen.set(true);
      return;
    }

    if (event.key === '/' || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f')) {
      if (this.isTextInput(event.target) && event.key === '/') {
        return;
      }
      event.preventDefault();
      this.searchInput?.nativeElement.focus();
      return;
    }

    if (event.key === 'Escape') {
      if (document.activeElement === this.searchInput?.nativeElement && this.searchDraft()) {
        event.preventDefault();
        this.clearSearch();
        return;
      }
      if (this.commandOpen() || this.inspectorTask() || this.shortcutHelpOpen()) {
        event.preventDefault();
      }
      this.closeTransientSurfaces();
    }
  }

  loadTasks(): void {
    this.isLoading.set(true);
    this.taskService.getTasks().subscribe({
      next: (tasks) => {
        this.tasks.set(tasks);
        this.lastUpdated.set(new Date());
        this.isLoading.set(false);
      },
      error: () => this.showError(
        'Не удалось загрузить задачи',
        'Произошла ошибка на сервере. Попробуйте ещё раз.',
        () => this.loadTasks()
      )
    });
  }

  onSearchInput(value: string): void {
    this.searchDraft.set(value);
    this.searchLoading.set(true);
    this.searchInput$.next(value);
    setTimeout(() => {
      if (this.searchDraft() === value && this.searchQuery() === value.trim()) {
        this.searchLoading.set(false);
      }
    }, 340);
  }

  clearSearch(): void {
    this.searchDraft.set('');
    this.searchQuery.set('');
    this.searchLoading.set(false);
  }

  handleSearchKey(event: KeyboardEvent): void {
    if (event.key === 'Enter' && this.filteredTasks().length > 0) {
      event.preventDefault();
      this.commandValue.set(this.searchDraft());
      this.openCommandCenter(false);
    }
  }

  selectView(view: ActiveView): void {
    this.activeView.set(view);
    if (this.rememberLastView()) {
      localStorage.setItem(VIEW_STORAGE_KEY, view);
    }
  }

  toggleFilters(event?: MouseEvent): void {
    event?.stopPropagation();
    this.filtersOpen.update((value) => !value);
  }

  setStatusFilter(status: FilterStatus): void {
    this.statusFilter.set(status);
  }

  setPriorityFilter(priority: FilterPriority): void {
    this.priorityFilter.set(priority);
  }

  setDateFilter(dateFilter: DateFilter): void {
    this.dateFilter.set(dateFilter);
  }

  setSortMode(sortMode: SortMode): void {
    this.sortMode.set(sortMode);
  }

  resetFilters(): void {
    this.clearSearch();
    this.statusFilter.set('ALL');
    this.priorityFilter.set('ALL');
    this.dateFilter.set('ALL');
    this.sortMode.set('createdNewest');
    this.hideDone.set(false);
    this.saveBooleanSetting('hideDone', false);
  }

  applyQuickFilter(filter: QuickFilter): void {
    this.statusFilter.set(filter.status);
    this.priorityFilter.set(filter.priority);
    this.dateFilter.set(filter.date);
    this.activeView.set('tasks');
  }

  toggleSavedView(filter: QuickFilter): void {
    const isActive = this.statusFilter() === filter.status
      && this.priorityFilter() === filter.priority
      && this.dateFilter() === filter.date;

    if (isActive && filter.id !== 'all') {
      this.statusFilter.set('ALL');
      this.priorityFilter.set('ALL');
      this.dateFilter.set('ALL');
      return;
    }

    this.applyQuickFilter(filter);
  }

  isSavedViewActive(filter: QuickFilter): boolean {
    return this.statusFilter() === filter.status
      && this.priorityFilter() === filter.priority
      && this.dateFilter() === filter.date;
  }

  openCreate(): void {
    this.inspectorTask.set(null);
    this.editorTask.set(null);
  }

  openEdit(task: Task): void {
    if (!this.openInInspector()) {
      this.editorTask.set(task);
      return;
    }

    this.openInspector(task);
  }

  closeEditor(): void {
    this.editorTask.set(undefined);
  }

  openInspector(task: Task): void {
    this.editorTask.set(undefined);
    this.inspectorTask.set(task);
    this.inspectorTitle.set(task.title);
    this.inspectorDescription.set(task.description ?? '');
    this.inspectorStatus.set(task.status);
    this.inspectorPriority.set(task.priority);
    this.inspectorDueDate.set(task.dueDate ?? null);
    queueMicrotask(() => this.inspectorTitleInput?.nativeElement.focus());
  }

  closeInspector(): void {
    this.inspectorTask.set(null);
  }

  saveInspector(): void {
    const task = this.inspectorTask();

    if (!task || !this.inspectorTitle().trim()) {
      return;
    }

    this.updateTask(task.id, {
      title: this.inspectorTitle().trim(),
      description: this.inspectorDescription().trim(),
      status: this.inspectorStatus(),
      priority: this.inspectorPriority(),
      dueDate: this.inspectorDueDate() || null
    }, task, false);
  }

  saveTask(payload: UpdateTaskPayload): void {
    const currentTask = this.editorTask();

    if (currentTask) {
      this.updateTask(currentTask.id, payload, currentTask);
      return;
    }

    this.taskService.createTask(payload).subscribe({
      next: (created) => {
        this.tasks.update((tasks) => [created, ...tasks]);
        this.closeEditor();
        this.recordActivity('created', created.title, `Создана задача "${created.title}"`, created.id);
        this.showSuccess('Задача создана');
      },
      error: () => this.showError(
        'Не удалось сохранить задачу',
        'Произошла ошибка на сервере. Попробуйте ещё раз.',
        () => this.saveTask(payload)
      )
    });
  }

  updateTask(id: string, payload: UpdateTaskPayload, previous?: Task, closeEditor = true): void {
    this.taskService.updateTask(id, payload).subscribe({
      next: (updated) => {
        this.tasks.update((tasks) => tasks.map((task) => task.id === updated.id ? updated : task));
        if (closeEditor) {
          this.closeEditor();
        }
        if (this.inspectorTask()?.id === updated.id) {
          this.openInspector(updated);
        }
        this.recordUpdateActivity(previous, updated);
        this.showSuccess('Задача сохранена');
      },
      error: () => this.showError(
        'Не удалось сохранить задачу',
        'Произошла ошибка на сервере. Попробуйте ещё раз.',
        () => this.updateTask(id, payload, previous, closeEditor)
      )
    });
  }

  moveTask(request: MoveTaskRequest): void {
    this.changeStatus(request.task, request.status);
  }

  toggleDone(task: Task): void {
    const nextStatus = task.status === 'DONE' ? 'TO_DO' : 'DONE';
    this.changeStatus(task, nextStatus);
  }

  requestDelete(task: Task): void {
    this.deleteTarget.set(task);
  }

  confirmDelete(): void {
    const target = this.deleteTarget();

    if (!target) {
      return;
    }

    this.taskService.deleteTask(target.id).subscribe({
      next: () => {
        this.tasks.update((tasks) => tasks.filter((task) => task.id !== target.id));
        this.deleteTarget.set(null);
        if (this.inspectorTask()?.id === target.id) {
          this.closeInspector();
        }
        this.recordActivity('deleted', target.title, `Удалена задача "${target.title}"`, target.id);
        this.showSuccess('Задача удалена', {
          label: 'Отменить удаление',
          run: () => this.restoreDeletedTask(target)
        });
      },
      error: () => this.showError(
        'Не удалось удалить задачу',
        'Произошла ошибка на сервере. Попробуйте ещё раз.',
        () => this.confirmDelete()
      )
    });
  }

  toggleCompactMode(): void {
    this.compactMode.update((value) => !value);
    this.saveBooleanSetting('compactMode', this.compactMode());
  }

  toggleHideDone(): void {
    this.hideDone.update((value) => !value);
    this.saveBooleanSetting('hideDone', this.hideDone());
  }

  toggleOverdueFirst(): void {
    this.overdueFirst.update((value) => !value);
    this.saveBooleanSetting('overdueFirst', this.overdueFirst());
  }

  toggleConfirmComplete(): void {
    this.confirmComplete.update((value) => !value);
    this.saveBooleanSetting('confirmComplete', this.confirmComplete());
  }

  toggleRememberLastView(): void {
    this.rememberLastView.update((value) => !value);
    this.saveBooleanSetting('rememberLastView', this.rememberLastView());
    if (this.rememberLastView()) {
      localStorage.setItem(VIEW_STORAGE_KEY, this.activeView());
    } else {
      localStorage.removeItem(VIEW_STORAGE_KEY);
    }
  }

  toggleAutoFocusCreate(): void {
    this.autoFocusCreate.update((value) => !value);
    this.saveBooleanSetting('autoFocusCreate', this.autoFocusCreate());
  }

  toggleOpenInInspector(): void {
    this.openInInspector.update((value) => !value);
    this.saveBooleanSetting('openInInspector', this.openInInspector());
  }

  toggleAutoFocusQuickAdd(): void {
    this.autoFocusQuickAdd.update((value) => !value);
    this.saveBooleanSetting('autoFocusQuickAdd', this.autoFocusQuickAdd());
  }

  toggleShowShortcutHints(): void {
    this.showShortcutHints.update((value) => !value);
    this.saveBooleanSetting('showShortcutHints', this.showShortcutHints());
  }

  openCommandCenter(resetValue = true): void {
    if (resetValue) {
      this.commandValue.set('');
    }
    this.commandIndex.set(0);
    this.commandOpen.set(true);
    queueMicrotask(() => {
      if (this.autoFocusQuickAdd()) {
        this.commandInput?.nativeElement.focus();
      }
    });
  }

  closeCommandCenter(): void {
    this.commandOpen.set(false);
    this.commandValue.set('');
    this.commandIndex.set(0);
  }

  setCommandValue(value: string): void {
    this.commandValue.set(value);
    this.commandIndex.set(0);
  }

  handleCommandKey(event: KeyboardEvent): void {
    const results = this.commandResults();

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.commandIndex.update((index) => Math.min(index + 1, Math.max(results.length - 1, 0)));
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.commandIndex.update((index) => Math.max(index - 1, 0));
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      this.runCommand(this.commandIndex());
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeCommandCenter();
    }
  }

  runCommand(index: number): void {
    const command = this.commandResults()[index];
    command?.run();
  }

  submitCommandCreate(): void {
    const payload = this.parseQuickAdd(this.commandValue());

    if (!payload.title) {
      return;
    }

    this.taskService.createTask(payload).subscribe({
      next: (created) => {
        this.tasks.update((tasks) => [created, ...tasks]);
        this.recordActivity('created', created.title, `Быстро создана задача "${created.title}"`, created.id);
        this.showSuccess('Задача создана');
        this.closeCommandCenter();
      },
      error: () => this.showError(
        'Не удалось создать задачу',
        'Произошла ошибка на сервере. Попробуйте ещё раз.',
        () => this.submitCommandCreate()
      )
    });
  }

  exportJson(): void {
    const payload = {
      exportedAt: new Date().toISOString(),
      tasks: this.tasks()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `task-manager-${format(new Date(), 'yyyy-MM-dd-HHmm')}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    this.recordActivity('exported', 'Экспорт задач', `Экспортировано ${this.tasks().length} задач`);
    this.showSuccess('Экспорт готов');
  }

  openImportPicker(): void {
    this.importInput?.nativeElement.click();
  }

  handleImportFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';

    if (!file) {
      return;
    }

    file.text()
      .then((text) => this.parseImportFile(text, file.name))
      .catch(() => this.showError('Не удалось прочитать файл', 'Выберите корректный файл с задачами.', null));
  }

  confirmImport(): void {
    const preview = this.importPreview();

    if (!preview || preview.tasks.length === 0) {
      return;
    }

    forkJoin(preview.tasks.map((task) => this.taskService.createTask(task))).subscribe({
      next: (createdTasks) => {
        this.tasks.update((tasks) => [...createdTasks, ...tasks]);
        this.importPreview.set(null);
        this.recordActivity('imported', 'Импорт задач', `Добавлено ${createdTasks.length} задач`);
        this.showSuccess('Задачи импортированы');
      },
      error: () => this.showError(
        'Не удалось импортировать задачи',
        'Проверьте файл и попробуйте ещё раз.',
        () => this.confirmImport()
      )
    });
  }

  cancelImport(): void {
    this.importPreview.set(null);
  }

  undo(): void {
    const action = this.undoAction();
    this.closeSuccess();
    action?.run();
  }

  closeError(): void {
    this.error.set(null);
    this.retryAction.set(null);
  }

  retry(): void {
    const action = this.retryAction();
    this.closeError();
    action?.();
  }

  closeSuccess(): void {
    this.successMessage.set(null);
    this.undoAction.set(null);
    if (this.successTimer) {
      clearTimeout(this.successTimer);
      this.successTimer = undefined;
    }
  }

  trackRail(_: number, rail: StatusRailViewModel): string {
    return rail.status;
  }

  trackTask(_: number, task: Task): string {
    return task.id;
  }

  trackAgendaGroup(_: number, group: AgendaGroup): string {
    return group.key;
  }

  trackQuickFilter(_: number, filter: QuickFilter): string {
    return filter.id;
  }

  trackActivity(_: number, activity: ActivityEvent): string {
    return activity.id;
  }

  trackActivityGroup(_: number, group: ActivityGroup): string {
    return group.key;
  }

  isViewActive(view: ActiveView): boolean {
    return this.activeView() === view;
  }

  statusLabel(status: TaskStatus): string {
    const labels: Record<TaskStatus, string> = {
      TO_DO: 'К выполнению',
      IN_PROGRESS: 'В работе',
      DONE: 'Завершено'
    };
    return labels[status];
  }

  priorityLabel(priority: TaskPriority): string {
    const labels: Record<TaskPriority, string> = {
      LOW: 'Низкий',
      MEDIUM: 'Средний',
      HIGH: 'Высокий'
    };
    return labels[priority];
  }

  dateLabel(task: Task): string {
    return task.dueDate ? this.formatAgendaDate(task.dueDate) : 'Без даты';
  }

  activityTime(activity: ActivityEvent): string {
    return format(parseISO(activity.timestamp), 'HH:mm');
  }

  activityIcon(activity: ActivityEvent): string {
    const icons: Record<ActivityType, string> = {
      created: 'plus',
      updated: 'pencil',
      deleted: 'trash',
      moved: 'activity',
      priority: 'zap',
      completed: 'check',
      imported: 'upload',
      exported: 'download'
    };
    return icons[activity.type];
  }

  activityTask(activity: ActivityEvent): Task | undefined {
    return this.tasks().find((task) => task.id === activity.taskId || task.title === activity.title);
  }

  openActivityTask(activity: ActivityEvent): void {
    const task = this.activityTask(activity);
    if (task) {
      this.openEdit(task);
    }
  }

  activityText(activity: ActivityEvent): string {
    switch (activity.type) {
      case 'created':
        return 'Создана задача';
      case 'updated':
        return 'Обновлена задача';
      case 'deleted':
        return 'Удалена задача';
      case 'moved':
        return activity.detail.replace(/: ".*"/, '');
      case 'priority':
        return activity.detail.replace(/: ".*"/, '');
      case 'completed':
        return 'Завершена задача';
      case 'imported':
        return activity.detail;
      case 'exported':
        return activity.detail;
    }
  }

  lastUpdatedLabel(): string {
    const value = this.lastUpdated();
    return value ? `Обновлено ${format(value, 'HH:mm')}` : 'Ожидание данных';
  }

  isOverdue(task: Task): boolean {
    if (!task.dueDate || task.status === 'DONE') {
      return false;
    }

    return isBefore(parseISO(task.dueDate), startOfToday());
  }

  inspectorDateState(task: Task): string {
    if (this.isOverdue(task)) {
      return 'Просрочено';
    }
    if (task.dueDate === this.todayKey()) {
      return 'Сегодня';
    }
    return task.dueDate ? this.dateLabel(task) : 'Без даты';
  }

  formatDateTime(value?: string | null): string {
    return value ? format(parseISO(value), 'dd.MM.yyyy, HH:mm') : 'Нет данных';
  }

  statusCommandLabel(status: TaskStatus): string {
    const labels: Record<TaskStatus, string> = {
      TO_DO: 'TO DO',
      IN_PROGRESS: 'IN PROGRESS',
      DONE: 'DONE'
    };
    return labels[status];
  }

  private changeStatus(task: Task, status: TaskStatus): void {
    if (task.status === status) {
      return;
    }

    if (status === 'DONE' && this.confirmComplete() && !confirm(`Завершить задачу "${task.title}"?`)) {
      return;
    }

    const previous = { ...task };
    const optimistic: Task = {
      ...task,
      status,
      completedAt: status === 'DONE' ? new Date().toISOString() : null
    };

    this.tasks.update((tasks) => tasks.map((current) => current.id === task.id ? optimistic : current));

    this.taskService.updateStatus(task.id, status).subscribe({
      next: (updated) => {
        this.tasks.update((tasks) => tasks.map((current) => current.id === updated.id ? updated : current));
        const type: ActivityType = updated.status === 'DONE' ? 'completed' : 'moved';
        const detail = updated.status === 'DONE'
          ? `Задача завершена: "${updated.title}"`
          : `Статус изменён: "${updated.title}" → ${this.statusLabel(updated.status)}`;
        this.recordActivity(type, updated.title, detail, updated.id);
        this.showSuccess(updated.status === 'DONE' ? 'Задача завершена' : 'Статус обновлён', {
          label: 'Отменить',
          run: () => this.changeStatus(updated, previous.status)
        });
      },
      error: () => {
        this.tasks.update((tasks) => tasks.map((current) => current.id === previous.id ? previous : current));
        this.showError(
          'Не удалось обновить статус',
          'Произошла ошибка на сервере. Попробуйте ещё раз.',
          () => this.changeStatus(task, status)
        );
      }
    });
  }

  private restoreDeletedTask(task: Task): void {
    this.taskService.createTask({
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate ?? null
    }).subscribe({
      next: (restored) => {
        this.tasks.update((tasks) => [restored, ...tasks]);
        this.recordActivity('created', restored.title, `Восстановлена задача "${restored.title}"`, restored.id);
        this.showSuccess('Задача восстановлена');
      },
      error: () => this.showError(
        'Не удалось восстановить задачу',
        'Произошла ошибка на сервере. Попробуйте ещё раз.',
        () => this.restoreDeletedTask(task)
      )
    });
  }

  private showError(title: string, text: string, retry: (() => void) | null): void {
    this.isLoading.set(false);
    this.error.set({ title, text });
    this.retryAction.set(retry);
  }

  private showSuccess(message: string, undo?: UndoAction): void {
    this.successMessage.set(message);
    this.undoAction.set(undo ?? null);
    if (this.successTimer) {
      clearTimeout(this.successTimer);
    }
    this.successTimer = setTimeout(() => this.closeSuccess(), 4200);
  }

  private recordActivity(type: ActivityType, title: string, detail: string, taskId?: string): void {
    this.activities.update((activities) => [{
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      type,
      title,
      detail,
      timestamp: new Date().toISOString(),
      taskId
    }, ...activities].slice(0, 60));
  }

  private recordUpdateActivity(previous: Task | undefined, updated: Task): void {
    if (previous?.priority !== updated.priority) {
      this.recordActivity('priority', updated.title, `Приоритет изменён: "${updated.title}" → ${this.priorityLabel(updated.priority)}`, updated.id);
      return;
    }

    if (previous?.status !== updated.status) {
      this.recordActivity('moved', updated.title, `Статус изменён: "${updated.title}" → ${this.statusLabel(updated.status)}`, updated.id);
      return;
    }

    this.recordActivity('updated', updated.title, `Обновлена задача "${updated.title}"`, updated.id);
  }

  private closeTransientSurfaces(): void {
    this.filtersOpen.set(false);
    this.commandOpen.set(false);
    this.editorTask.set(undefined);
    this.inspectorTask.set(null);
    this.shortcutHelpOpen.set(false);
    this.deleteTarget.set(null);
    this.importPreview.set(null);
    this.closeError();
  }

  private compareTasks(first: Task, second: Task, sortMode: SortMode): number {
    if (this.overdueFirst()) {
      const overdueDelta = Number(this.isOverdue(second)) - Number(this.isOverdue(first));
      if (overdueDelta !== 0) {
        return overdueDelta;
      }
    }

    if (sortMode === 'title') {
      return first.title.localeCompare(second.title, 'ru');
    }

    if (sortMode === 'dueDate') {
      return this.dateSortValue(first) - this.dateSortValue(second);
    }

    if (sortMode === 'priority') {
      return PRIORITY_WEIGHT[first.priority] - PRIORITY_WEIGHT[second.priority];
    }

    const firstTime = new Date(first.createdAt).getTime();
    const secondTime = new Date(second.createdAt).getTime();
    return sortMode === 'createdOldest' ? firstTime - secondTime : secondTime - firstTime;
  }

  private dateSortValue(task: Task): number {
    return task.dueDate ? parseISO(task.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
  }

  private countForQuickFilter(filter: QuickFilter): number {
    return this.tasks().filter((task) => {
      if (filter.status !== 'ALL' && task.status !== filter.status) {
        return false;
      }

      if (filter.priority !== 'ALL' && task.priority !== filter.priority) {
        return false;
      }

      return this.matchesDateFilter(task, filter.date);
    }).length;
  }

  private completedThisWeek(task: Task): boolean {
    const completedAt = task.completedAt ?? (task.status === 'DONE' ? task.updatedAt : null);

    if (!completedAt) {
      return false;
    }

    return isWithinInterval(parseISO(completedAt), {
      start: startOfToday(),
      end: endOfWeek(startOfToday(), { weekStartsOn: 1 })
    });
  }

  private isTextInput(target: EventTarget | null): boolean {
    const element = target as HTMLElement | null;
    return !!element && ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName);
  }

  private matchesDateFilter(task: Task, filter: DateFilter): boolean {
    if (filter === 'ALL') {
      return true;
    }

    if (filter === 'NO_DATE') {
      return !task.dueDate;
    }

    if (filter === 'OVERDUE') {
      return this.isOverdue(task);
    }

    if (filter === 'TODAY') {
      return task.dueDate === this.todayKey();
    }

    return this.isThisWeek(task);
  }

  private isThisWeek(task: Task): boolean {
    if (!task.dueDate) {
      return false;
    }

    return isWithinInterval(parseISO(task.dueDate), {
      start: startOfToday(),
      end: endOfWeek(startOfToday(), { weekStartsOn: 1 })
    });
  }

  private todayKey(): string {
    return format(startOfToday(), 'yyyy-MM-dd');
  }

  private offsetDateKey(days: number): string {
    return format(addDays(startOfToday(), days), 'yyyy-MM-dd');
  }

  private formatAgendaDate(value: string): string {
    return format(parseISO(value), 'd MMMM', { locale: ru });
  }

  private activityGroupLabel(key: string): string {
    const today = this.todayKey();
    const yesterday = this.offsetDateKey(-1);

    if (key === today) {
      return 'Сегодня';
    }

    if (key === yesterday) {
      return 'Вчера';
    }

    return format(parseISO(key), 'd MMMM', { locale: ru });
  }

  private parseQuickAdd(value: string): CreateTaskPayload {
    const tokens = value.trim().split(/\s+/).filter(Boolean);
    let priority: TaskPriority = 'MEDIUM';
    let status: TaskStatus = 'TO_DO';
    let dueDate: string | null = null;

    const titleTokens = tokens.filter((token) => {
      const normalized = token.toLowerCase();

      if (normalized === '!high' || normalized === 'высокий') {
        priority = 'HIGH';
        return false;
      }

      if (normalized === '!medium' || normalized === 'средний') {
        priority = 'MEDIUM';
        return false;
      }

      if (normalized === '!low' || normalized === 'низкий') {
        priority = 'LOW';
        return false;
      }

      if (normalized === 'today' || normalized === 'сегодня') {
        dueDate = this.todayKey();
        return false;
      }

      if (normalized === 'tomorrow' || normalized === 'завтра') {
        dueDate = this.offsetDateKey(1);
        return false;
      }

      if (normalized === '#todo' || normalized === 'к-выполнению') {
        status = 'TO_DO';
        return false;
      }

      if (normalized === '#progress' || normalized === 'в-работе') {
        status = 'IN_PROGRESS';
        return false;
      }

      if (normalized === '#done' || normalized === 'завершено') {
        status = 'DONE';
        return false;
      }

      return true;
    });

    return {
      title: titleTokens.join(' ').trim(),
      description: '',
      status,
      priority,
      dueDate
    };
  }

  private parseImportFile(text: string, filename: string): void {
    let parsed: unknown;

    try {
      parsed = JSON.parse(text);
    } catch {
      this.showError('Не удалось импортировать задачи', 'Файл должен содержать список задач.', null);
      return;
    }

    const rawTasks = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { tasks?: unknown }).tasks)
        ? (parsed as { tasks: unknown[] }).tasks
        : [];

    const tasks = rawTasks
      .map((item) => this.normalizeImportTask(item))
      .filter((task): task is CreateTaskPayload => task !== null);

    if (tasks.length === 0) {
      this.showError('Не удалось импортировать задачи', 'В файле не найдено задач с названием.', null);
      return;
    }

    this.importPreview.set({ tasks, filename });
  }

  private normalizeImportTask(item: unknown): CreateTaskPayload | null {
    if (typeof item !== 'object' || item === null) {
      return null;
    }

    const source = item as Partial<Task>;
    const title = typeof source.title === 'string' ? source.title.trim() : '';

    if (!title) {
      return null;
    }

    return {
      title,
      description: typeof source.description === 'string' ? source.description : '',
      status: this.isStatus(source.status) ? source.status : 'TO_DO',
      priority: this.isPriority(source.priority) ? source.priority : 'MEDIUM',
      dueDate: typeof source.dueDate === 'string' && source.dueDate ? source.dueDate : null
    };
  }

  private isStatus(value: unknown): value is TaskStatus {
    return value === 'TO_DO' || value === 'IN_PROGRESS' || value === 'DONE';
  }

  private isPriority(value: unknown): value is TaskPriority {
    return value === 'LOW' || value === 'MEDIUM' || value === 'HIGH';
  }

  private initialView(): ActiveView {
    if (localStorage.getItem(`${SETTINGS_STORAGE_KEY}:rememberLastView`) === 'false') {
      return 'tasks';
    }

    const value = localStorage.getItem(VIEW_STORAGE_KEY);
    return value === 'activity' || value === 'calendar' || value === 'filters' || value === 'settings' || value === 'tasks'
      ? value
      : 'tasks';
  }

  private loadBooleanSetting(key: string, fallback: boolean): boolean {
    const raw = localStorage.getItem(`${SETTINGS_STORAGE_KEY}:${key}`);
    return raw === null ? fallback : raw === 'true';
  }

  private saveBooleanSetting(key: string, value: boolean): void {
    localStorage.setItem(`${SETTINGS_STORAGE_KEY}:${key}`, String(value));
  }
}
