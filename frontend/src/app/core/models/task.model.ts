export type TaskStatus = 'TO_DO' | 'IN_PROGRESS' | 'DONE';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH';

export interface Task {
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  createdAt: string;
  updatedAt?: string;
  dueDate?: string | null;
  completedAt?: string | null;
  tags: string[];
}

export interface CreateTaskPayload {
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string | null;
  tags?: string[];
}

export interface UpdateTaskPayload {
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string | null;
  tags?: string[];
}

export interface BulkTaskPayload {
  ids: string[];
  status?: TaskStatus;
  priority?: TaskPriority;
  delete?: boolean;
  addTag?: string;
  removeTag?: string;
}

export interface StatusRailViewModel {
  status: TaskStatus;
  label: 'TO DO' | 'IN PROGRESS' | 'DONE';
  tone: 'todo' | 'progress' | 'done';
  tasks: Task[];
}
