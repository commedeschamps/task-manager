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
import com.example.taskmanager.entity.AppUser;
import com.example.taskmanager.entity.TaskPriority;
import com.example.taskmanager.entity.TaskStatus;
import com.example.taskmanager.exception.TaskNotFoundException;
import com.example.taskmanager.exception.InvalidTaskRequestException;
import com.example.taskmanager.repository.TaskRepository;
import com.example.taskmanager.service.impl.TaskServiceImpl;
import com.example.taskmanager.service.auth.CurrentUserService;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Optional;
import java.util.List;
import java.util.Set;
import com.example.taskmanager.dto.BulkTaskRequest;
import com.example.taskmanager.dto.TaskPatchRequest;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.BeforeEach;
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

    @Mock
    private CurrentUserService currentUserService;

    @InjectMocks
    private TaskServiceImpl taskService;

    @BeforeEach
    void setUpCurrentUser() {
        AppUser user = new AppUser();
        user.setId(7L);
        org.mockito.Mockito.lenient().when(currentUserService.currentUserId()).thenReturn(7L);
        org.mockito.Mockito.lenient().when(currentUserService.currentUser()).thenReturn(user);
    }

    @Test
    void createDefaultsStatusAndPriority() {
        TaskRequest request = TaskRequest.builder()
                .title("Title")
                .description("Description")
                .dueDate(DUE_DATE)
                .tags(Set.of("API", " backend "))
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
        assertThat(taskCaptor.getValue().getOwner().getId()).isEqualTo(7L);
        assertThat(taskCaptor.getValue().getStatus()).isEqualTo(TaskStatus.TO_DO);
        assertThat(taskCaptor.getValue().getPriority()).isEqualTo(TaskPriority.MEDIUM);
        assertThat(taskCaptor.getValue().getDueDate()).isEqualTo(DUE_DATE);
        assertThat(response.getStatus()).isEqualTo(TaskStatus.TO_DO);
        assertThat(response.getPriority()).isEqualTo(TaskPriority.MEDIUM);
        assertThat(response.getDueDate()).isEqualTo(DUE_DATE);
        assertThat(response.getId()).isEqualTo(1L);
        assertThat(response.getTags()).containsExactlyInAnyOrder("api", "backend");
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

        when(taskRepository.findByIdAndOwnerId(10L, 7L)).thenReturn(Optional.of(existing));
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

        when(taskRepository.findByIdAndOwnerId(10L, 7L)).thenReturn(Optional.of(existing));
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

        when(taskRepository.findByIdAndOwnerId(10L, 7L)).thenReturn(Optional.of(existing));
        when(taskRepository.save(any(Task.class))).thenAnswer(invocation -> invocation.getArgument(0));

        TaskResponse response = taskService.updatePriority(10L, TaskPriority.HIGH);

        assertThat(response.getPriority()).isEqualTo(TaskPriority.HIGH);
        assertThat(response.getStatus()).isEqualTo(TaskStatus.TO_DO);
    }

    @Test
    void patchUpdatesStatusAndTagsWithoutReplacingOtherFields() {
        Task existing = task(10L, TaskStatus.TO_DO);
        TaskPatchRequest request = new TaskPatchRequest();
        request.setStatus(TaskStatus.DONE);
        request.setTags(Set.of("Frontend"));
        request.setDueDate(null);

        when(taskRepository.findByIdAndOwnerId(10L, 7L)).thenReturn(Optional.of(existing));
        when(taskRepository.save(any(Task.class))).thenAnswer(invocation -> invocation.getArgument(0));

        TaskResponse response = taskService.patch(10L, request);

        assertThat(response.getTitle()).isEqualTo("Existing");
        assertThat(response.getStatus()).isEqualTo(TaskStatus.DONE);
        assertThat(response.getCompletedAt()).isNotNull();
        assertThat(response.getTags()).containsExactly("frontend");
        assertThat(response.getDueDate()).isNull();
    }

    @Test
    void duplicateCreatesTodoCopyAndKeepsMetadata() {
        Task existing = task(10L, TaskStatus.DONE);
        existing.setTags(Set.of("api"));
        when(taskRepository.findByIdAndOwnerId(10L, 7L)).thenReturn(Optional.of(existing));
        when(taskRepository.save(any(Task.class))).thenAnswer(invocation -> invocation.getArgument(0));

        TaskResponse response = taskService.duplicate(10L);

        assertThat(response.getTitle()).isEqualTo("Existing — копия");
        assertThat(response.getStatus()).isEqualTo(TaskStatus.TO_DO);
        assertThat(response.getCompletedAt()).isNull();
        assertThat(response.getTags()).containsExactly("api");
    }

    @Test
    void duplicateKeepsTitleWithinDatabaseLimit() {
        Task existing = task(10L, TaskStatus.TO_DO);
        existing.setTitle("x".repeat(200));
        when(taskRepository.findByIdAndOwnerId(10L, 7L)).thenReturn(Optional.of(existing));
        when(taskRepository.save(any(Task.class))).thenAnswer(invocation -> invocation.getArgument(0));

        TaskResponse response = taskService.duplicate(10L);

        assertThat(response.getTitle()).hasSize(200).endsWith(" — копия");
    }

    @Test
    void getByIdThrowsWhenTaskDoesNotExist() {
        when(taskRepository.findByIdAndOwnerId(99L, 7L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> taskService.getById(99L))
                .isInstanceOf(TaskNotFoundException.class)
                .hasMessage("Task with id 99 not found");
    }

    @Test
    void anotherUsersTaskIsHiddenAsNotFound() {
        when(taskRepository.findByIdAndOwnerId(44L, 7L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> taskService.getById(44L))
                .isInstanceOf(TaskNotFoundException.class)
                .hasMessage("Task with id 44 not found");

        verify(taskRepository).findByIdAndOwnerId(44L, 7L);
    }

    @Test
    void anotherUsersTaskCannotBeUpdated() {
        TaskRequest request = TaskRequest.builder().title("Not allowed").build();
        when(taskRepository.findByIdAndOwnerId(44L, 7L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> taskService.update(44L, request))
                .isInstanceOf(TaskNotFoundException.class)
                .hasMessage("Task with id 44 not found");

        verify(taskRepository, never()).save(any(Task.class));
    }

    @Test
    void getByIdMapsAllResponseFields() {
        Task existing = task(10L, TaskStatus.DONE);
        existing.setPriority(TaskPriority.HIGH);
        existing.setCompletedAt(CREATED_AT.plusHours(2));
        existing.setTags(Set.of("api", "backend"));
        when(taskRepository.findByIdAndOwnerId(10L, 7L)).thenReturn(Optional.of(existing));

        TaskResponse response = taskService.getById(10L);

        assertThat(response.getId()).isEqualTo(10L);
        assertThat(response.getTitle()).isEqualTo("Existing");
        assertThat(response.getDescription()).isEqualTo("Existing description");
        assertThat(response.getStatus()).isEqualTo(TaskStatus.DONE);
        assertThat(response.getPriority()).isEqualTo(TaskPriority.HIGH);
        assertThat(response.getCreatedAt()).isEqualTo(CREATED_AT);
        assertThat(response.getUpdatedAt()).isEqualTo(CREATED_AT);
        assertThat(response.getDueDate()).isEqualTo(DUE_DATE);
        assertThat(response.getCompletedAt()).isEqualTo(CREATED_AT.plusHours(2));
        assertThat(response.getTags()).containsExactlyInAnyOrder("api", "backend");
    }

    @Test
    void deleteThrowsWhenTaskDoesNotExist() {
        when(taskRepository.findByIdAndOwnerId(99L, 7L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> taskService.delete(99L))
                .isInstanceOf(TaskNotFoundException.class)
                .hasMessage("Task with id 99 not found");

        verify(taskRepository, never()).delete(any(Task.class));
    }

    @Test
    void deleteRemovesExistingTask() {
        Task existing = task(10L, TaskStatus.TO_DO);
        when(taskRepository.findByIdAndOwnerId(10L, 7L)).thenReturn(Optional.of(existing));

        taskService.delete(10L);

        verify(taskRepository).delete(existing);
    }

    @Test
    void bulkUpdateFailsWhenAnyRequestedTaskIsMissing() {
        BulkTaskRequest request = new BulkTaskRequest();
        request.setIds(Set.of(10L, 99L));
        request.setStatus(TaskStatus.DONE);
        when(taskRepository.findAllByIdInAndOwnerId(request.getIds(), 7L)).thenReturn(List.of(task(10L, TaskStatus.TO_DO)));

        assertThatThrownBy(() -> taskService.bulkUpdate(request))
                .isInstanceOf(TaskNotFoundException.class)
                .hasMessage("Tasks with ids [99] not found");

        verify(taskRepository, never()).saveAll(any());
        verify(taskRepository).findAllByIdInAndOwnerId(request.getIds(), 7L);
    }

    @Test
    void bulkRequestWithoutOperationIsRejected() {
        BulkTaskRequest request = new BulkTaskRequest();
        request.setIds(Set.of(10L));
        when(taskRepository.findAllByIdInAndOwnerId(request.getIds(), 7L)).thenReturn(List.of(task(10L, TaskStatus.TO_DO)));

        assertThatThrownBy(() -> taskService.bulkUpdate(request))
                .isInstanceOf(InvalidTaskRequestException.class)
                .hasMessage("Bulk request must contain an operation");
    }

    @Test
    void invalidDueFilterIsRejected() {
        assertThatThrownBy(() -> taskService.getAll(
                null, null, null, null, "tomorrow", PageRequest.of(0, 20)
        )).isInstanceOf(InvalidTaskRequestException.class)
                .hasMessage("Unsupported due filter: tomorrow");
    }

    @Test
    void invalidSortPropertyIsRejected() {
        assertThatThrownBy(() -> taskService.getAll(
                null, null, null, null, null,
                PageRequest.of(0, 20, Sort.by("drop table tasks"))
        )).isInstanceOf(InvalidTaskRequestException.class)
                .hasMessage("Unsupported sort property: drop table tasks");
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
