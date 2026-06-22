package com.example.taskmanager.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.endsWith;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.taskmanager.dto.TaskRequest;
import com.example.taskmanager.dto.TaskPatchRequest;
import com.example.taskmanager.dto.BulkTaskRequest;
import com.example.taskmanager.dto.TaskResponse;
import com.example.taskmanager.entity.TaskPriority;
import com.example.taskmanager.entity.TaskStatus;
import com.example.taskmanager.exception.GlobalExceptionHandler;
import com.example.taskmanager.exception.TaskNotFoundException;
import com.example.taskmanager.service.TaskService;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.MediaType;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.validation.beanvalidation.LocalValidatorFactoryBean;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.data.web.PageableHandlerMethodArgumentResolver;

@ExtendWith(MockitoExtension.class)
class TaskControllerTest {

    @Mock
    private TaskService taskService;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        LocalValidatorFactoryBean validator = new LocalValidatorFactoryBean();
        validator.afterPropertiesSet();

        HandlerMethodArgumentResolver pageableResolver = new PageableHandlerMethodArgumentResolver();

        mockMvc = MockMvcBuilders.standaloneSetup(new TaskController(taskService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(pageableResolver)
                .setValidator(validator)
                .build();
    }

    @Test
    void createReturnsCreatedResponseAndLocationHeader() throws Exception {
        when(taskService.create(any(TaskRequest.class))).thenReturn(response(1L, TaskStatus.TO_DO));

        mockMvc.perform(post("/api/tasks")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "First task",
                                  "description": "Description",
                                  "priority": "HIGH",
                                  "dueDate": "2026-06-20"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", endsWith("/api/tasks/1")))
                .andExpect(jsonPath("$.id").value(1))
                .andExpect(jsonPath("$.status").value("TO_DO"))
                .andExpect(jsonPath("$.priority").value("MEDIUM"))
                .andExpect(jsonPath("$.dueDate").value("2026-06-20"));

        ArgumentCaptor<TaskRequest> requestCaptor = ArgumentCaptor.forClass(TaskRequest.class);
        verify(taskService).create(requestCaptor.capture());
        assertThat(requestCaptor.getValue().getDueDate()).isEqualTo(LocalDate.of(2026, 6, 20));
        assertThat(requestCaptor.getValue().getPriority()).isEqualTo(TaskPriority.HIGH);
    }

    @Test
    void assignmentCompatibleTasksPathUsesTheSameCrudController() throws Exception {
        when(taskService.getById(1L)).thenReturn(response(1L, TaskStatus.TO_DO));

        mockMvc.perform(get("/tasks/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(1));
    }

    @Test
    void getByIdReturnsExistingTask() throws Exception {
        when(taskService.getById(1L)).thenReturn(response(1L, TaskStatus.TO_DO));

        mockMvc.perform(get("/api/tasks/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(1));
    }

    @Test
    void getAllAcceptsStatusPaginationAndSorting() throws Exception {
        Page<TaskResponse> page = new PageImpl<>(
                List.of(response(1L, TaskStatus.TO_DO)),
                PageRequest.of(0, 10, Sort.by(Sort.Direction.DESC, "createdAt")),
                1
        );
        when(taskService.getAll(eq(TaskStatus.TO_DO), isNull(), isNull(), isNull(), isNull(), any(Pageable.class))).thenReturn(page);

        mockMvc.perform(get("/api/tasks")
                        .param("status", "TO_DO")
                        .param("page", "0")
                        .param("size", "10")
                        .param("sort", "createdAt,desc"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].id").value(1));

        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(taskService).getAll(eq(TaskStatus.TO_DO), isNull(), isNull(), isNull(), isNull(), pageableCaptor.capture());
        assertThat(pageableCaptor.getValue().getPageNumber()).isZero();
        assertThat(pageableCaptor.getValue().getPageSize()).isEqualTo(10);
        assertThat(pageableCaptor.getValue().getSort().getOrderFor("createdAt").getDirection())
                .isEqualTo(Sort.Direction.DESC);
    }

    @Test
    void getAllAcceptsAdvancedFilters() throws Exception {
        Page<TaskResponse> page = new PageImpl<>(List.of(response(1L, TaskStatus.TO_DO)), PageRequest.of(0, 20), 1);
        when(taskService.getAll(eq(TaskStatus.TO_DO), eq(TaskPriority.HIGH), eq("frontend"), eq("angular"), eq("overdue"), any(Pageable.class)))
                .thenReturn(page);

        mockMvc.perform(get("/api/tasks")
                        .param("status", "TO_DO")
                        .param("priority", "HIGH")
                        .param("tag", "frontend")
                        .param("q", "angular")
                        .param("due", "overdue"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].id").value(1));
    }

    @Test
    void getByIdReturnsNotFoundErrorResponse() throws Exception {
        when(taskService.getById(99L)).thenThrow(new TaskNotFoundException(99L));

        mockMvc.perform(get("/api/tasks/99"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.error").value("Not Found"))
                .andExpect(jsonPath("$.message").value("Task with id 99 not found"))
                .andExpect(jsonPath("$.errors").value(nullValue()));
    }

    @Test
    void updateReturnsUpdatedTask() throws Exception {
        when(taskService.update(eq(1L), any(TaskRequest.class)))
                .thenReturn(response(1L, TaskStatus.IN_PROGRESS));

        mockMvc.perform(put("/api/tasks/1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Updated",
                                  "description": "Updated description",
                                  "status": "IN_PROGRESS",
                                  "priority": "LOW",
                                  "dueDate": "2026-06-21"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(1))
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.priority").value("MEDIUM"))
                .andExpect(jsonPath("$.dueDate").value("2026-06-20"));
    }

    @Test
    void updateMissingTaskReturnsNotFound() throws Exception {
        when(taskService.update(eq(99L), any(TaskRequest.class))).thenThrow(new TaskNotFoundException(99L));

        mockMvc.perform(put("/tasks/99")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "title": "Updated" }
                                """))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.message").value("Task with id 99 not found"));
    }

    @Test
    void patchStatusReturnsUpdatedTask() throws Exception {
        when(taskService.updateStatus(1L, TaskStatus.DONE))
                .thenReturn(response(1L, TaskStatus.DONE));

        mockMvc.perform(patch("/api/tasks/1/status")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "status": "DONE"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(1))
                .andExpect(jsonPath("$.status").value("DONE"));

        verify(taskService).updateStatus(1L, TaskStatus.DONE);
    }

    @Test
    void patchPriorityReturnsUpdatedTask() throws Exception {
        when(taskService.updatePriority(1L, TaskPriority.HIGH))
                .thenReturn(response(1L, TaskStatus.TO_DO, TaskPriority.HIGH));

        mockMvc.perform(patch("/api/tasks/1/priority")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "priority": "HIGH"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(1))
                .andExpect(jsonPath("$.priority").value("HIGH"));

        verify(taskService).updatePriority(1L, TaskPriority.HIGH);
    }

    @Test
    void patchTaskSupportsPartialUpdate() throws Exception {
        when(taskService.patch(eq(1L), any(TaskPatchRequest.class)))
                .thenReturn(response(1L, TaskStatus.DONE));

        mockMvc.perform(patch("/api/tasks/1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "status": "DONE", "tags": ["frontend"] }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DONE"));
    }

    @Test
    void duplicateReturnsCreatedTask() throws Exception {
        when(taskService.duplicate(1L)).thenReturn(response(2L, TaskStatus.TO_DO));

        mockMvc.perform(post("/api/tasks/1/duplicate"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(2));
    }

    @Test
    void bulkUpdateReturnsUpdatedTasks() throws Exception {
        when(taskService.bulkUpdate(any(BulkTaskRequest.class)))
                .thenReturn(List.of(response(1L, TaskStatus.DONE)));

        mockMvc.perform(patch("/api/tasks/bulk")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "ids": [1], "status": "DONE" }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].status").value("DONE"));
    }

    @Test
    void deleteReturnsNoContent() throws Exception {
        mockMvc.perform(delete("/api/tasks/1"))
                .andExpect(status().isNoContent());

        verify(taskService).delete(1L);
    }

    @Test
    void deleteMissingTaskReturnsNotFound() throws Exception {
        org.mockito.Mockito.doThrow(new TaskNotFoundException(99L)).when(taskService).delete(99L);

        mockMvc.perform(delete("/tasks/99"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    void invalidEnumReturnsBadRequestWithoutCallingService() throws Exception {
        mockMvc.perform(post("/tasks")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "title": "Task", "status": "UNKNOWN" }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"));

        verifyNoInteractions(taskService);
    }

    @Test
    void databaseConstraintConflictReturnsSafeErrorResponse() throws Exception {
        when(taskService.create(any(TaskRequest.class)))
                .thenThrow(new DataIntegrityViolationException("internal database details"));

        mockMvc.perform(post("/tasks")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "title": "Task" }
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.error").value("Conflict"))
                .andExpect(jsonPath("$.message").value("Request conflicts with current data"));
    }

    @Test
    void validationErrorReturnsFieldErrors() throws Exception {
        mockMvc.perform(post("/api/tasks")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "",
                                  "description": "Invalid task"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Validation Failed"))
                .andExpect(jsonPath("$.message").value("Request validation failed"))
                .andExpect(jsonPath("$.errors.title").value("must not be blank"));

        verifyNoInteractions(taskService);
    }

    private TaskResponse response(Long id, TaskStatus status) {
        return response(id, status, TaskPriority.MEDIUM);
    }

    private TaskResponse response(Long id, TaskStatus status, TaskPriority priority) {
        return TaskResponse.builder()
                .id(id)
                .title("Task")
                .description("Description")
                .status(status)
                .priority(priority)
                .dueDate(LocalDate.of(2026, 6, 20))
                .build();
    }
}
