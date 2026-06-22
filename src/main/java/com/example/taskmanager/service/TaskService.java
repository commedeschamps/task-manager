package com.example.taskmanager.service;

import com.example.taskmanager.dto.TaskRequest;
import com.example.taskmanager.dto.TaskPatchRequest;
import com.example.taskmanager.dto.BulkTaskRequest;
import com.example.taskmanager.dto.TaskResponse;
import com.example.taskmanager.entity.TaskPriority;
import com.example.taskmanager.entity.TaskStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

public interface TaskService {

    TaskResponse create(TaskRequest request);

    Page<TaskResponse> getAll(TaskStatus status, TaskPriority priority, String tag, String query, String due, Pageable pageable);

    TaskResponse getById(Long id);

    TaskResponse update(Long id, TaskRequest request);

    TaskResponse patch(Long id, TaskPatchRequest request);

    TaskResponse duplicate(Long id);

    java.util.List<TaskResponse> bulkUpdate(BulkTaskRequest request);

    TaskResponse updateStatus(Long id, TaskStatus status);

    TaskResponse updatePriority(Long id, TaskPriority priority);

    void delete(Long id);
}
