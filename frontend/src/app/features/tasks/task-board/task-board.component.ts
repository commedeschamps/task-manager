import { A11yModule } from '@angular/cdk/a11y';
import { OverlayModule } from '@angular/cdk/overlay';
import { CommonModule } from '@angular/common';
import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import {
  LucideActivity,
  LucideCalendar,
  LucideCalendarDays,
  LucideCheckCircle2,
  LucideCloudSun,
  LucideCommand,
  LucideDownload,
  LucideInbox,
  LucideLogOut,
  LucidePencil,
  LucidePlus,
  LucideSearch,
  LucideSettings,
  LucideSlidersHorizontal,
  LucideTrash2,
  LucideUmbrella,
  LucideUpload,
  LucideX,
  LucideZap
} from '@lucide/angular';
import { addDays, endOfWeek, format, isBefore, isWithinInterval, parseISO, startOfToday } from 'date-fns';
import { ru } from 'date-fns/locale';
import { Subject, debounceTime, distinctUntilChanged, forkJoin, takeUntil } from 'rxjs';
import { GeocodeResult, Holiday, HolidayContext, WeatherContext } from '../../../core/models/context.model';
import { BulkTaskPayload, CreateTaskPayload, StatusRailViewModel, Task, TaskPriority, TaskStatus, UpdateTaskPayload } from '../../../core/models/task.model';
import { ContextService } from '../../../core/services/context.service';
import { TaskService } from '../../../core/services/task.service';
import { AuthService } from '../../../core/auth/auth.service';
import { LocationRequestError, LocationService, SavedLocation } from '../../../core/location/location.service';
import { DeleteConfirmDialogComponent } from '../delete-confirm-dialog/delete-confirm-dialog.component';
import { EmptyStateComponent } from '../empty-state/empty-state.component';
import { ErrorAlertComponent } from '../error-alert/error-alert.component';
import { MoveTaskRequest, SelectTaskRequest, StatusRailComponent } from '../status-rail/status-rail.component';
import { TaskDialogComponent } from '../task-dialog/task-dialog.component';

type ActiveView = 'tasks' | 'activity' | 'calendar' | 'filters' | 'settings';
type FilterStatus = 'ALL' | TaskStatus;
type FilterPriority = 'ALL' | TaskPriority;
type DateFilter = 'ALL' | 'TODAY' | 'THIS_WEEK' | 'NO_DATE' | 'OVERDUE' | 'NON_WORKING';
type SortMode = 'createdNewest' | 'createdOldest' | 'dueDate' | 'title' | 'priority';
type ActivityType = 'created' | 'updated' | 'deleted' | 'moved' | 'priority' | 'completed' | 'imported' | 'exported';
type ActivityFilter = 'ALL' | 'created' | 'updated' | 'completed' | 'deleted';
type ActivityRange = 'TODAY' | 'WEEK' | 'ALL';
type CommandType = 'create' | 'view' | 'filter' | 'task' | 'status';
type WeatherState = 'idle' | 'requestingLocation' | 'locationDenied' | 'locationUnavailable'
  | 'loadingWeather' | 'weatherReady' | 'weatherUnavailable' | 'manualCitySearch';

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
    LucideCalendarDays,
    LucideCheckCircle2,
    LucideCloudSun,
    LucideCommand,
    LucideDownload,
    LucideInbox,
    LucideLogOut,
    LucidePencil,
    LucidePlus,
    LucideSearch,
    LucideSettings,
    LucideSlidersHorizontal,
    LucideTrash2,
    LucideUmbrella,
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
  private readonly contextService = inject(ContextService);
  private readonly locationService = inject(LocationService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private successTimer?: ReturnType<typeof setTimeout>;
  private readonly destroy$ = new Subject<void>();
  private readonly searchInput$ = new Subject<string>();
  readonly statusMeta = STATUS_META;
  readonly currentUser = this.authService.currentUser;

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
  readonly quickAddDraft = signal('');
  readonly quickAddError = signal<string | null>(null);
  readonly createInitialTitle = signal('');
  readonly isSavingTask = signal(false);
  readonly statusFilter = signal<FilterStatus>('ALL');
  readonly priorityFilter = signal<FilterPriority>('ALL');
  readonly dateFilter = signal<DateFilter>('ALL');
  readonly sortMode = signal<SortMode>('createdNewest');
  readonly selectedTagFilters = signal<Set<string>>(new Set());
  readonly selectedTaskIds = signal<Set<string>>(new Set());
  readonly bulkDeletePending = signal(false);
  readonly activityRange = signal<ActivityRange>('TODAY');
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
  readonly inspectorTags = signal('');
  readonly shortcutHelpOpen = signal(false);
  readonly deleteTarget = signal<Task | null>(null);
  readonly error = signal<ErrorState | null>(null);
  readonly retryAction = signal<(() => void) | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly undoAction = signal<UndoAction | null>(null);
  readonly activities = signal<ActivityEvent[]>([]);
  readonly importPreview = signal<ImportPreview | null>(null);
  readonly lastUpdated = signal<Date | null>(null);
  readonly weather = signal<WeatherContext | null>(null);
  readonly holidays = signal<HolidayContext | null>(null);
  readonly weatherState = signal<WeatherState>('idle');
  readonly weatherLoading = computed(() => ['requestingLocation', 'loadingWeather'].includes(this.weatherState()));
  readonly holidaysLoading = signal(true);
  readonly weatherBackendUnavailable = signal(false);
  readonly holidaysBackendUnavailable = signal(false);
  readonly cityQuery = signal('');
  readonly cityResults = signal<GeocodeResult[]>([]);
  readonly citySearchLoading = signal(false);
  readonly citySearchMessage = signal<string | null>(null);

  logout(): void {
    this.authService.logout().subscribe({
      next: () => void this.router.navigateByUrl('/auth'),
      error: () => {
        this.authService.clearSession();
        void this.router.navigateByUrl('/auth');
      }
    });
  }

  readonly quickFilters: QuickFilter[] = [
    { id: 'all', label: 'Все задачи', description: 'Полный список', status: 'ALL', date: 'ALL', priority: 'ALL' },
    { id: 'today', label: 'Сегодня', description: 'Задачи с датой выполнения сегодня', status: 'ALL', date: 'TODAY', priority: 'ALL' },
    { id: 'overdue', label: 'Просрочено', description: 'Активные задачи с прошедшей датой', status: 'ALL', date: 'OVERDUE', priority: 'ALL' },
    { id: 'non-working', label: 'Праздники/выходные', description: 'Задачи на нерабочие дни', status: 'ALL', date: 'NON_WORKING', priority: 'ALL' },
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

      const selectedTags = this.selectedTagFilters();
      if (selectedTags.size > 0 && ![...selectedTags].every((tag) => task.tags.includes(tag))) {
        return false;
      }

      if (!query) {
        return true;
      }

      return [task.title, task.description ?? '', task.priority, ...task.tags].join(' ').toLowerCase().includes(query);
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
  readonly availableTags = computed(() => [...new Set(this.tasks().flatMap((task) => task.tags))].sort((a, b) => a.localeCompare(b, 'ru')));
  readonly selectedCount = computed(() => this.selectedTaskIds().size);
  readonly filteredCount = computed(() => this.filteredTasks().length);
  readonly isEmpty = computed(() => this.tasks().length === 0);
  readonly noResults = computed(() => !this.isEmpty() && this.filteredTasks().length === 0);
  readonly undatedCount = computed(() => this.tasks().filter((task) => !task.dueDate).length);
  readonly calendarTaskCount = computed(() => this.tasks().filter((task) => !!task.dueDate).length);
  readonly todayCount = computed(() => this.tasks().filter((task) => task.dueDate === this.todayKey()).length);
  readonly overdueCount = computed(() => this.tasks().filter((task) => this.isOverdue(task)).length);
  readonly inProgressCount = computed(() => this.tasks().filter((task) => task.status === 'IN_PROGRESS').length);
  readonly completedCount = computed(() => this.tasks().filter((task) => task.status === 'DONE').length);
  readonly completedWeekCount = computed(() => this.tasks().filter((task) => task.status === 'DONE' && this.completedThisWeek(task)).length);
  readonly highPriorityCount = computed(() => this.tasks().filter((task) => task.priority === 'HIGH').length);
  readonly createdTodayCount = computed(() => this.tasks().filter((task) => task.createdAt.slice(0, 10) === this.todayKey()).length);
  readonly completedTodayCount = computed(() => this.tasks().filter((task) => task.completedAt?.slice(0, 10) === this.todayKey()).length);
  readonly holidayDateKeys = computed(() => new Set((this.holidays()?.holidays ?? []).map((holiday) => holiday.date)));
  readonly todayHoliday = computed(() => this.holidays()?.holidays.find((holiday) => holiday.date === this.todayKey()) ?? null);
  readonly nonWorkingCount = computed(() => this.tasks().filter((task) => this.isNonWorkingTask(task)).length);
  readonly focusCount = computed(() => this.tasks().filter((task) => task.status !== 'DONE' && task.dueDate === this.todayKey()).length);
  readonly outdoorWeatherRisk = computed(() => {
    const weather = this.weather();
    if (!weather?.available || !this.isBadWeather(weather)) {
      return false;
    }

    const outdoorTags = new Set(['outside', 'walk', 'travel', 'shopping', 'sport']);
    return this.tasks().some((task) => task.status !== 'DONE'
      && task.tags.some((tag) => outdoorTags.has(tag.toLowerCase())));
  });

  readonly savedViews = computed<SavedView[]>(() => this.quickFilters
    .filter((filter) => filter.id !== 'non-working' || this.nonWorkingCount() > 0)
    .map((filter) => ({
      ...filter,
      count: this.countForQuickFilter(filter)
    })));

  readonly commandResults = computed<CommandItem[]>(() => {
    const value = this.commandValue().trim();
    const needle = value.toLowerCase();
    const items: CommandItem[] = [];

    if (!value) {
      items.push({
        id: 'create-empty',
        type: 'create',
        title: 'Создать новую задачу',
        subtitle: 'Открыть полную форму',
        run: () => {
          this.openCreate();
          this.closeCommandCenter();
        }
      });
    }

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

    if (!needle || 'сбросить фильтры'.includes(needle)) {
      items.push({
        id: 'reset-filters',
        type: 'filter',
        title: 'Сбросить фильтры',
        subtitle: 'Показать все задачи',
        run: () => {
          this.resetFilters();
          this.closeCommandCenter();
        }
      });
    }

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

      if (needle && task === matchedTasks[0]) {
        for (const status of STATUS_META.filter((item) => item.status !== task.status)) {
          items.push({
            id: `task-${task.id}-status-${status.status}`,
            type: 'status',
            title: `Переместить «${task.title}»`,
            subtitle: `Новый статус: ${this.statusLabel(status.status)}`,
            run: () => {
              this.changeStatus(task, status.status);
              this.closeCommandCenter();
            }
          });
        }
      }
    }

    return items.slice(0, 14);
  });

  readonly agendaGroups = computed<AgendaGroup[]>(() => {
    const tasks = [...this.tasks()].sort((first, second) => this.dateSortValue(first) - this.dateSortValue(second));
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

    return [
      { key: 'overdue', title: 'Просрочено', subtitle: 'Требует внимания', tasks: tasks.filter((task) => this.isOverdue(task)) },
      ...groups
    ];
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
    const range = this.activityRange();
    const today = this.todayKey();
    const weekStart = addDays(startOfToday(), -6);
    const activities = this.activities().filter((activity) => {
      const timestamp = parseISO(activity.timestamp);
      if (range === 'TODAY') {
        return format(timestamp, 'yyyy-MM-dd') === today;
      }
      return range === 'ALL' || timestamp >= weekStart;
    });

    if (filter === 'ALL') {
      return activities;
    }

    if (filter === 'updated') {
      return activities.filter((activity) => ['updated', 'moved', 'priority'].includes(activity.type));
    }

    return activities.filter((activity) => activity.type === filter);
  });

  ngOnInit(): void {
    this.restoreQueryParams();
    this.searchInput$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        takeUntil(this.destroy$)
      )
      .subscribe((value) => {
        this.searchQuery.set(value.trim());
        this.searchLoading.set(false);
        this.syncQueryParams();
      });

    this.loadTasks();
    this.loadContext();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.closeSuccess();
  }

  @HostListener('window:keydown', ['$event'])
  handleGlobalKeys(event: KeyboardEvent): void {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (this.searchDraft().trim()) {
        this.searchInput?.nativeElement.focus();
      } else {
        this.openCommandCenter();
      }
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
        'Backend недоступен или не отвечает. Проверьте запуск Spring Boot на localhost:8080.',
        () => {
          this.loadTasks();
          this.loadContext();
        }
      )
    });
  }

  loadContext(): void {
    this.holidaysLoading.set(true);
    this.holidaysBackendUnavailable.set(false);

    const savedLocation = this.locationService.getSavedLocation();
    if (savedLocation) {
      this.loadWeather(savedLocation);
    } else {
      this.weather.set(null);
      this.weatherState.set('idle');
      this.weatherBackendUnavailable.set(false);
    }

    this.contextService.getHolidays('KZ', new Date().getFullYear())
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (holidays) => {
          this.holidays.set(holidays);
          this.holidaysBackendUnavailable.set(false);
          this.holidaysLoading.set(false);
        },
        error: () => {
          this.holidays.set({
            country: 'KZ',
            year: new Date().getFullYear(),
            available: false,
            holidays: []
          });
          this.holidaysBackendUnavailable.set(true);
          this.holidaysLoading.set(false);
        }
      });
  }

  requestLocation(): void {
    this.weatherState.set('requestingLocation');
    this.weatherBackendUnavailable.set(false);
    this.locationService.getCurrentPosition()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (coordinates) => {
          const location: SavedLocation = {
            latitude: coordinates.latitude,
            longitude: coordinates.longitude,
            label: 'Текущая геопозиция',
            source: 'browser'
          };
          this.locationService.saveLocation(location);
          this.loadWeather(location);
        },
        error: (error: unknown) => {
          this.weather.set(null);
          this.weatherState.set(error instanceof LocationRequestError && error.code === 'permissionDenied'
            ? 'locationDenied'
            : 'locationUnavailable');
        }
      });
  }

  openCityPicker(): void {
    this.cityResults.set([]);
    this.citySearchMessage.set(null);
    this.weatherState.set('manualCitySearch');
  }

  closeCityPicker(): void {
    this.cityResults.set([]);
    this.citySearchMessage.set(null);
    this.weatherState.set(this.weather()?.available ? 'weatherReady' : 'idle');
  }

  searchCity(): void {
    const query = this.cityQuery().trim();
    if (!query || this.citySearchLoading()) return;

    this.citySearchLoading.set(true);
    this.cityResults.set([]);
    this.citySearchMessage.set(null);
    this.contextService.geocode(query)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          this.citySearchLoading.set(false);
          if (!response.available) {
            this.citySearchMessage.set('Поиск городов временно недоступен.');
            return;
          }
          this.cityResults.set(response.results);
          if (response.results.length === 0) {
            this.citySearchMessage.set('Город не найден. Проверьте название.');
          }
        },
        error: () => {
          this.citySearchLoading.set(false);
          this.citySearchMessage.set('Backend не отвечает. Задачи продолжают работать.');
        }
      });
  }

  selectCity(city: GeocodeResult): void {
    const location: SavedLocation = {
      latitude: city.latitude,
      longitude: city.longitude,
      label: `${city.name}, ${city.country}`,
      source: 'city'
    };
    this.locationService.saveLocation(location);
    this.cityQuery.set(city.name);
    this.cityResults.set([]);
    this.loadWeather(location);
  }

  resetWeatherLocation(): void {
    this.locationService.clearLocation();
    this.weather.set(null);
    this.weatherBackendUnavailable.set(false);
    this.cityQuery.set('');
    this.cityResults.set([]);
    this.citySearchMessage.set(null);
    this.weatherState.set('idle');
  }

  private loadWeather(location: SavedLocation): void {
    this.weatherState.set('loadingWeather');
    this.weatherBackendUnavailable.set(false);
    this.contextService.getWeather(location.latitude, location.longitude)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (weather) => {
          this.weather.set(weather);
          this.weatherBackendUnavailable.set(false);
          this.weatherState.set(weather.available ? 'weatherReady' : 'weatherUnavailable');
        },
        error: () => {
          this.weather.set(this.weatherFallback());
          this.weatherBackendUnavailable.set(true);
          this.weatherState.set('weatherUnavailable');
        }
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
    this.syncQueryParams();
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
    this.syncQueryParams();
  }

  setPriorityFilter(priority: FilterPriority): void {
    this.priorityFilter.set(priority);
    this.syncQueryParams();
  }

  setDateFilter(dateFilter: DateFilter): void {
    this.dateFilter.set(dateFilter);
    this.syncQueryParams();
  }

  setSortMode(sortMode: SortMode): void {
    this.sortMode.set(sortMode);
    this.syncQueryParams();
  }

  resetFilters(): void {
    this.clearSearch();
    this.statusFilter.set('ALL');
    this.priorityFilter.set('ALL');
    this.dateFilter.set('ALL');
    this.sortMode.set('createdNewest');
    this.selectedTagFilters.set(new Set());
    this.hideDone.set(false);
    this.saveBooleanSetting('hideDone', false);
    this.syncQueryParams();
  }

  applyQuickFilter(filter: QuickFilter): void {
    this.statusFilter.set(filter.status);
    this.priorityFilter.set(filter.priority);
    this.dateFilter.set(filter.date);
    this.activeView.set('tasks');
    this.syncQueryParams();
  }

  toggleSavedView(filter: QuickFilter): void {
    const isActive = this.statusFilter() === filter.status
      && this.priorityFilter() === filter.priority
      && this.dateFilter() === filter.date;

    if (isActive && filter.id !== 'all') {
      this.statusFilter.set('ALL');
      this.priorityFilter.set('ALL');
      this.dateFilter.set('ALL');
      this.syncQueryParams();
      return;
    }

    this.applyQuickFilter(filter);
  }

  isSavedViewActive(filter: QuickFilter): boolean {
    return this.statusFilter() === filter.status
      && this.priorityFilter() === filter.priority
      && this.dateFilter() === filter.date;
  }

  openCreate(initialTitle = ''): void {
    this.createInitialTitle.set(initialTitle);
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
    this.createInitialTitle.set('');
    this.isSavingTask.set(false);
  }

  openInspector(task: Task): void {
    this.editorTask.set(undefined);
    this.inspectorTask.set(task);
    this.inspectorTitle.set(task.title);
    this.inspectorDescription.set(task.description ?? '');
    this.inspectorStatus.set(task.status);
    this.inspectorPriority.set(task.priority);
    this.inspectorDueDate.set(task.dueDate ?? null);
    this.inspectorTags.set(task.tags.join(', '));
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
      dueDate: this.inspectorDueDate() || null,
      tags: [...new Set(this.inspectorTags().split(',').map((tag) => tag.trim().toLowerCase()).filter(Boolean))].slice(0, 8)
    }, task, false);
  }

  saveTask(payload: UpdateTaskPayload): void {
    const currentTask = this.editorTask();

    if (currentTask) {
      this.updateTask(currentTask.id, payload, currentTask);
      return;
    }

    this.isSavingTask.set(true);
    this.taskService.createTask(payload).subscribe({
      next: (created) => {
        this.tasks.update((tasks) => [created, ...tasks]);
        this.closeEditor();
        this.recordActivity('created', created.title, `Создана задача "${created.title}"`, created.id);
        this.showSuccess('Задача создана');
        this.isSavingTask.set(false);
      },
      error: () => {
        this.isSavingTask.set(false);
        this.showError('Не удалось сохранить задачу', 'Проверьте поля формы и попробуйте ещё раз.', () => this.saveTask(payload));
      }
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
    const nextStatus: TaskStatus = task.status === 'TO_DO' ? 'IN_PROGRESS' : 'DONE';
    this.changeStatus(task, nextStatus);
  }

  duplicateTask(task: Task): void {
    this.taskService.duplicateTask(task.id).subscribe({
      next: (copy) => {
        this.tasks.update((tasks) => [copy, ...tasks]);
        this.recordActivity('created', copy.title, `Создана копия задачи "${task.title}"`, copy.id);
        this.showSuccess('Копия задачи создана');
      },
      error: () => this.showError('Не удалось дублировать задачу', 'Попробуйте ещё раз.', () => this.duplicateTask(task))
    });
  }

  toggleTagFilter(tag: string): void {
    this.selectedTagFilters.update((current) => {
      const next = new Set(current);
      next.has(tag) ? next.delete(tag) : next.add(tag);
      return next;
    });
    this.syncQueryParams();
  }

  toggleTaskSelection(request: SelectTaskRequest): void {
    const visible = this.filteredTasks();
    const targetIndex = visible.findIndex((task) => task.id === request.task.id);
    const selected = this.selectedTaskIds();
    const selectedIndexes = visible
      .map((task, index) => selected.has(task.id) ? index : -1)
      .filter((index) => index >= 0);
    const next = new Set(selected);

    if (request.shiftKey && selectedIndexes.length > 0 && targetIndex >= 0) {
      const anchor = selectedIndexes[selectedIndexes.length - 1];
      for (let index = Math.min(anchor, targetIndex); index <= Math.max(anchor, targetIndex); index += 1) {
        next.add(visible[index].id);
      }
    } else if (next.has(request.task.id)) {
      next.delete(request.task.id);
    } else {
      next.add(request.task.id);
    }
    this.selectedTaskIds.set(next);
  }

  clearSelection(): void {
    this.selectedTaskIds.set(new Set());
  }

  bulkStatus(status: string): void {
    if (this.isStatus(status)) {
      this.runBulkAction({ ids: [...this.selectedTaskIds()], status }, 'Статусы обновлены');
    }
  }

  bulkPriority(priority: string): void {
    if (this.isPriority(priority)) {
      this.runBulkAction({ ids: [...this.selectedTaskIds()], priority }, 'Приоритеты обновлены');
    }
  }

  bulkAddTag(value: string): void {
    const tag = value.trim().toLowerCase();
    if (tag && tag.length <= 30) {
      this.runBulkAction({ ids: [...this.selectedTaskIds()], addTag: tag }, 'Тег добавлен');
    }
  }

  confirmBulkDelete(): void {
    const ids = [...this.selectedTaskIds()];
    this.taskService.bulkUpdate({ ids, delete: true }).subscribe({
      next: () => {
        this.tasks.update((tasks) => tasks.filter((task) => !ids.includes(task.id)));
        this.bulkDeletePending.set(false);
        this.clearSelection();
        this.showSuccess(`Удалено задач: ${ids.length}`);
      },
      error: () => this.showError('Не удалось удалить задачи', 'Попробуйте ещё раз.', () => this.confirmBulkDelete())
    });
  }

  handleQuickAddKey(event: KeyboardEvent): void {
    if (event.key !== 'Enter') {
      return;
    }
    event.preventDefault();
    const value = this.quickAddDraft().trim();
    if (!value) {
      this.quickAddError.set('Введите название задачи.');
      return;
    }
    if (event.shiftKey) {
      this.openCreate(value);
      this.quickAddDraft.set('');
      return;
    }
    this.handleQuickAddRetry(this.parseQuickAdd(value));
  }

  setQuickAddDraft(value: string): void {
    this.quickAddDraft.set(value);
    if (this.quickAddError()) {
      this.quickAddError.set(null);
    }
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

  statusLabel(status: TaskStatus | 'ALL'): string {
    const labels: Record<TaskStatus | 'ALL', string> = {
      ALL: 'Все статусы',
      TO_DO: 'К выполнению',
      IN_PROGRESS: 'В работе',
      DONE: 'Завершено'
    };
    return labels[status];
  }

  priorityLabel(priority: TaskPriority | 'ALL'): string {
    const labels: Record<TaskPriority | 'ALL', string> = {
      ALL: 'Все приоритеты',
      LOW: 'Низкий',
      MEDIUM: 'Средний',
      HIGH: 'Высокий'
    };
    return labels[priority];
  }

  dateLabel(task: Task): string {
    return task.dueDate ? this.formatAgendaDate(task.dueDate) : 'Без даты';
  }

  taskCountLabel(count: number): string {
    const remainder100 = count % 100;
    const remainder10 = count % 10;
    const noun = remainder100 >= 11 && remainder100 <= 14
      ? 'задач'
      : remainder10 === 1
        ? 'задача'
        : remainder10 >= 2 && remainder10 <= 4
          ? 'задачи'
          : 'задач';
    return `${count} ${noun}`;
  }

  todayContextLabel(): string {
    return format(startOfToday(), 'd MMMM, EEEE', { locale: ru });
  }

  weatherTemperatureLabel(): string {
    const temperature = this.weather()?.temperature;
    return temperature == null ? '—' : `${Math.round(temperature)}°`;
  }

  weatherConditionLabel(): string {
    const labels: Record<string, string> = {
      CLEAR: 'Ясно',
      CLOUDY: 'Облачно',
      FOG: 'Туман',
      RAIN: 'Дождь',
      SNOW: 'Снег',
      THUNDERSTORM: 'Гроза'
    };
    const condition = this.weather()?.condition;
    return condition ? labels[condition] ?? 'Переменная погода' : 'Нет данных';
  }

  holidayContextLabel(): string {
    if (!this.holidays()?.available) {
      return 'Календарь временно недоступен';
    }

    const holiday = this.todayHoliday();
    if (holiday) {
      return holiday.localName;
    }

    return this.isWeekendDate(this.todayKey()) ? 'Сегодня выходной' : 'Нет праздников сегодня';
  }

  holidayForTask(task: Task): Holiday | null {
    if (!task.dueDate) {
      return null;
    }
    return this.holidays()?.holidays.find((holiday) => holiday.date === task.dueDate) ?? null;
  }

  isWeekendTask(task: Task): boolean {
    return !!task.dueDate && this.isWeekendDate(task.dueDate);
  }

  isNonWorkingTask(task: Task): boolean {
    return !!task.dueDate && (this.holidayDateKeys().has(task.dueDate) || this.isWeekendDate(task.dueDate));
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

  private runBulkAction(payload: BulkTaskPayload, successMessage: string): void {
    if (payload.ids.length === 0) {
      return;
    }
    this.taskService.bulkUpdate(payload).subscribe({
      next: (updatedTasks) => {
        const updated = new Map(updatedTasks.map((task) => [task.id, task]));
        this.tasks.update((tasks) => tasks.map((task) => updated.get(task.id) ?? task));
        this.clearSelection();
        this.showSuccess(successMessage);
      },
      error: () => this.showError('Не удалось обновить задачи', 'Попробуйте ещё раз.', () => this.runBulkAction(payload, successMessage))
    });
  }

  private handleQuickAddRetry(payload: CreateTaskPayload): void {
    this.taskService.createTask(payload).subscribe({
      next: (created) => {
        this.tasks.update((tasks) => [created, ...tasks]);
        this.quickAddDraft.set('');
        this.quickAddError.set(null);
        this.recordActivity('created', created.title, `Быстро создана задача "${created.title}"`, created.id);
        this.showSuccess('Задача создана');
      },
      error: () => this.quickAddError.set('Не удалось создать задачу. Проверьте подключение к backend и повторите попытку.')
    });
  }

  private restoreDeletedTask(task: Task): void {
    this.taskService.createTask({
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate ?? null,
      tags: task.tags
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

    if (filter === 'NON_WORKING') {
      return this.isNonWorkingTask(task);
    }

    return this.isThisWeek(task);
  }

  private isWeekendDate(date: string): boolean {
    const day = parseISO(date).getDay();
    return day === 0 || day === 6;
  }

  private isBadWeather(weather: WeatherContext): boolean {
    return ['FOG', 'RAIN', 'SNOW', 'THUNDERSTORM'].includes(weather.condition ?? '')
      || (weather.precipitationProbability ?? 0) >= 50
      || (weather.windSpeed ?? 0) >= 10;
  }

  private weatherFallback(): WeatherContext {
    return {
      temperature: null,
      condition: null,
      precipitationProbability: null,
      windSpeed: null,
      summary: 'Погода временно недоступна',
      source: 'open-meteo',
      available: false
    };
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

  private restoreQueryParams(): void {
    const params = new URLSearchParams(window.location.search);
    const query = params.get('q') ?? '';
    const status = params.get('status');
    const priority = params.get('priority');
    const due = params.get('due');
    const sort = params.get('sort');
    this.searchDraft.set(query);
    this.searchQuery.set(query);
    if (status === 'TO_DO' || status === 'IN_PROGRESS' || status === 'DONE') this.statusFilter.set(status);
    if (priority === 'LOW' || priority === 'MEDIUM' || priority === 'HIGH') this.priorityFilter.set(priority);
    if (due === 'TODAY' || due === 'THIS_WEEK' || due === 'NO_DATE' || due === 'OVERDUE' || due === 'NON_WORKING') this.dateFilter.set(due);
    if (sort === 'createdNewest' || sort === 'createdOldest' || sort === 'dueDate' || sort === 'title' || sort === 'priority') this.sortMode.set(sort);
    this.selectedTagFilters.set(new Set((params.get('tags') ?? '').split(',').filter(Boolean)));
  }

  private syncQueryParams(): void {
    const params = new URLSearchParams();
    if (this.searchQuery()) params.set('q', this.searchQuery());
    if (this.statusFilter() !== 'ALL') params.set('status', this.statusFilter());
    if (this.priorityFilter() !== 'ALL') params.set('priority', this.priorityFilter());
    if (this.dateFilter() !== 'ALL') params.set('due', this.dateFilter());
    if (this.sortMode() !== 'createdNewest') params.set('sort', this.sortMode());
    if (this.selectedTagFilters().size > 0) params.set('tags', [...this.selectedTagFilters()].join(','));
    const query = params.toString();
    history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash}`);
  }
}
