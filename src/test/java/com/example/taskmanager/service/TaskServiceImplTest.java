package com.example.taskmanager.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.taskmanager.dto.TaskRequest;
import com.example.taskmanager.dto.TaskResponse;
import com.example.taskmanager.entity.Task;
import com.example.taskmanager.entity.TaskPriority;
import com.example.taskmanager.entity.TaskStatus;
import com.example.taskmanager.exception.TaskNotFoundException;
import com.example.taskmanager.repository.TaskRepository;
import com.example.taskmanager.service.impl.TaskServiceImpl;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class TaskServiceImplTest {

    private static final LocalDateTime CREATED_AT = LocalDateTime.of(2026, 6, 16, 12, 0);
    private static final LocalDate DUE_DATE = LocalDate.of(2026, 6, 20);

    @Mock
    private TaskRepository taskRepository;

    @InjectMocks
    private TaskServiceImpl taskService;

    @Test
    void createDefaultsStatusAndPriority() {
        TaskRequest request = TaskRequest.builder()
                .title("Title")
                .description("Description")
                .dueDate(DUE_DATE)
                .build();

        when(taskRepository.save(any(Task.class))).thenAnswer(invocation -> {
            Task task = invocation.getArgument(0);
            task.setId(1L);
            task.setCreatedAt(CREATED_AT);
            task.setUpdatedAt(CREATED_AT);
            return task;
        });

        TaskResponse response = taskService.create(request);

        ArgumentCaptor<Task> taskCaptor = ArgumentCaptor.forClass(Task.class);
        verify(taskRepository).save(taskCaptor.capture());
        assertThat(taskCaptor.getValue().getStatus()).isEqualTo(TaskStatus.TO_DO);
        assertThat(taskCaptor.getValue().getPriority()).isEqualTo(TaskPriority.MEDIUM);
        assertThat(taskCaptor.getValue().getDueDate()).isEqualTo(DUE_DATE);
        assertThat(response.getStatus()).isEqualTo(TaskStatus.TO_DO);
        assertThat(response.getPriority()).isEqualTo(TaskPriority.MEDIUM);
        assertThat(response.getDueDate()).isEqualTo(DUE_DATE);
        assertThat(response.getId()).isEqualTo(1L);
    }

    @Test
    void createDoneTaskSetsCompletedAt() {
        TaskRequest request = TaskRequest.builder()
                .title("Title")
                .status(TaskStatus.DONE)
                .priority(TaskPriority.HIGH)
                .build();

        when(taskRepository.save(any(Task.class))).thenAnswer(invocation -> invocation.getArgument(0));

        TaskResponse response = taskService.create(request);

        assertThat(response.getStatus()).isEqualTo(TaskStatus.DONE);
        assertThat(response.getPriority()).isEqualTo(TaskPriority.HIGH);
        assertThat(response.getCompletedAt()).isNotNull();
    }

    @Test
    void updateKeepsExistingStatusWhenRequestStatusIsNullAndUpdatesDueDate() {
        Task existing = task(10L, TaskStatus.DONE);
        TaskRequest request = TaskRequest.builder()
                .title("Updated")
                .description("Updated description")
                .priority(TaskPriority.LOW)
                .dueDate(DUE_DATE.plusDays(1))
                .build();

        when(taskRepository.findById(10L)).thenReturn(Optional.of(existing));
        when(taskRepository.save(any(Task.class))).thenAnswer(invocation -> invocation.getArgument(0));

        TaskResponse response = taskService.update(10L, request);

        assertThat(response.getTitle()).isEqualTo("Updated");
        assertThat(response.getDescription()).isEqualTo("Updated description");
        assertThat(response.getStatus()).isEqualTo(TaskStatus.DONE);
        assertThat(response.getPriority()).isEqualTo(TaskPriority.LOW);
        assertThat(response.getDueDate()).isEqualTo(DUE_DATE.plusDays(1));
    }

    @Test
    void updateStatusSetsAndClearsCompletedAt() {
        Task existing = task(10L, TaskStatus.TO_DO);

        when(taskRepository.findById(10L)).thenReturn(Optional.of(existing));
        when(taskRepository.save(any(Task.class))).thenAnswer(invocation -> invocation.getArgument(0));

        TaskResponse done = taskService.updateStatus(10L, TaskStatus.DONE);

        assertThat(done.getStatus()).isEqualTo(TaskStatus.DONE);
        assertThat(done.getCompletedAt()).isNotNull();

        TaskResponse reopened = taskService.updateStatus(10L, TaskStatus.IN_PROGRESS);

        assertThat(reopened.getStatus()).isEqualTo(TaskStatus.IN_PROGRESS);
        assertThat(reopened.getCompletedAt()).isNull();
    }

    @Test
    void updatePriorityChangesOnlyPriority() {
        Task existing = task(10L, TaskStatus.TO_DO);

        when(taskRepository.findById(10L)).thenReturn(Optional.of(existing));
        when(taskRepository.save(any(Task.class))).thenAnswer(invocation -> invocation.getArgument(0));

        TaskResponse response = taskService.updatePriority(10L, TaskPriority.HIGH);

        assertThat(response.getPriority()).isEqualTo(TaskPriority.HIGH);
        assertThat(response.getStatus()).isEqualTo(TaskStatus.TO_DO);
    }

    @Test
    void getByIdThrowsWhenTaskDoesNotExist() {
        when(taskRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> taskService.getById(99L))
                .isInstanceOf(TaskNotFoundException.class)
                .hasMessage("Task with id 99 not found");
    }

    @Test
    void deleteThrowsWhenTaskDoesNotExist() {
        when(taskRepository.existsById(99L)).thenReturn(false);

        assertThatThrownBy(() -> taskService.delete(99L))
                .isInstanceOf(TaskNotFoundException.class)
                .hasMessage("Task with id 99 not found");

        verify(taskRepository, never()).deleteById(99L);
    }

    @Test
    void deleteRemovesExistingTask() {
        when(taskRepository.existsById(10L)).thenReturn(true);

        taskService.delete(10L);

        verify(taskRepository).deleteById(10L);
    }

    private Task task(Long id, TaskStatus status) {
        Task task = new Task();
        task.setId(id);
        task.setTitle("Existing");
        task.setDescription("Existing description");
        task.setStatus(status);
        task.setPriority(TaskPriority.MEDIUM);
        task.setCreatedAt(CREATED_AT);
        task.setUpdatedAt(CREATED_AT);
        task.setDueDate(DUE_DATE);
        return task;
    }
}
