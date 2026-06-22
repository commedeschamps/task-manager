import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { BulkTaskPayload, CreateTaskPayload, Task, TaskPriority, TaskStatus, UpdateTaskPayload } from '../models/task.model';

interface BackendTask {
  id: number | string;
  title: string;
  description?: string | null;
  status: TaskStatus | 'TODO';
  priority?: TaskPriority | null;
  createdAt: string;
  updatedAt?: string | null;
  dueDate?: string | null;
  completedAt?: string | null;
  tags?: string[] | null;
}

interface BackendPage<T> {
  content: T[];
}

@Injectable({ providedIn: 'root' })
export class TaskService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = environment.apiBaseUrl;

  getTasks(): Observable<Task[]> {
    return this.http.get<BackendPage<BackendTask> | BackendTask[]>(this.apiBaseUrl).pipe(
      map((response) => Array.isArray(response) ? response : response.content),
      map((tasks) => tasks.map((task) => this.fromBackend(task)))
    );
  }

  createTask(payload: CreateTaskPayload): Observable<Task> {
    return this.http.post<BackendTask>(this.apiBaseUrl, this.toBackendPayload(payload)).pipe(
      map((task) => this.fromBackend(task))
    );
  }

  updateTask(id: string, payload: UpdateTaskPayload): Observable<Task> {
    return this.http.put<BackendTask>(`${this.apiBaseUrl}/${id}`, this.toBackendPayload(payload)).pipe(
      map((task) => this.fromBackend(task))
    );
  }

  updateStatus(id: string, status: TaskStatus): Observable<Task> {
    return this.http.patch<BackendTask>(`${this.apiBaseUrl}/${id}`, { status }).pipe(
      map((task) => this.fromBackend(task))
    );
  }

  updatePriority(id: string, priority: TaskPriority): Observable<Task> {
    return this.http.patch<BackendTask>(`${this.apiBaseUrl}/${id}`, { priority }).pipe(
      map((task) => this.fromBackend(task))
    );
  }

  deleteTask(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiBaseUrl}/${id}`);
  }

  duplicateTask(id: string): Observable<Task> {
    return this.http.post<BackendTask>(`${this.apiBaseUrl}/${id}/duplicate`, {}).pipe(
      map((task) => this.fromBackend(task))
    );
  }

  bulkUpdate(payload: BulkTaskPayload): Observable<Task[]> {
    return this.http.patch<BackendTask[]>(`${this.apiBaseUrl}/bulk`, payload).pipe(
      map((tasks) => tasks.map((task) => this.fromBackend(task)))
    );
  }

  private fromBackend(task: BackendTask): Task {
    return {
      id: String(task.id),
      title: task.title,
      description: task.description ?? '',
      status: task.status === 'TODO' ? 'TO_DO' : task.status,
      priority: task.priority ?? 'MEDIUM',
      createdAt: task.createdAt,
      updatedAt: task.updatedAt ?? undefined,
      dueDate: task.dueDate ?? null,
      completedAt: task.completedAt ?? null,
      tags: task.tags ?? []
    };
  }

  private toBackendPayload(payload: CreateTaskPayload | UpdateTaskPayload): Record<string, unknown> {
    return {
      title: payload.title,
      description: payload.description ?? '',
      status: payload.status ?? 'TO_DO',
      priority: payload.priority ?? 'MEDIUM',
      dueDate: payload.dueDate ?? null,
      tags: payload.tags ?? []
    };
  }
}
