package com.example.taskmanager.service.impl;

import com.example.taskmanager.dto.TaskRequest;
import com.example.taskmanager.dto.TaskResponse;
import com.example.taskmanager.dto.TaskPatchRequest;
import com.example.taskmanager.dto.BulkTaskRequest;
import com.example.taskmanager.entity.Task;
import com.example.taskmanager.entity.TaskPriority;
import com.example.taskmanager.entity.TaskStatus;
import com.example.taskmanager.exception.TaskNotFoundException;
import com.example.taskmanager.exception.InvalidTaskRequestException;
import com.example.taskmanager.repository.TaskRepository;
import com.example.taskmanager.service.TaskService;
import com.example.taskmanager.service.auth.CurrentUserService;
import java.time.LocalDateTime;
import java.time.LocalDate;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import jakarta.persistence.criteria.JoinType;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class TaskServiceImpl implements TaskService {

    private static final Set<String> ALLOWED_SORT_PROPERTIES = Set.of(
            "id", "title", "status", "priority", "createdAt", "updatedAt", "dueDate", "completedAt"
    );
    private static final Set<String> ALLOWED_DUE_FILTERS = Set.of("today", "overdue", "week", "none");

    private final TaskRepository taskRepository;
    private final CurrentUserService currentUserService;

    @Override
    @Transactional
    public TaskResponse create(TaskRequest request) {
        Task task = new Task();
        task.setOwner(currentUserService.currentUser());
        task.setTitle(normalizeTitle(request.getTitle()));
        task.setDescription(normalizeDescription(request.getDescription()));
        task.setStatus(request.getStatus() == null ? TaskStatus.TO_DO : request.getStatus());
        task.setPriority(request.getPriority() == null ? TaskPriority.MEDIUM : request.getPriority());
        task.setDueDate(request.getDueDate());
        task.setTags(normalizeTags(request.getTags()));
        syncCompletedAt(task, task.getStatus());

        return toResponse(taskRepository.save(task));
    }

    @Override
    @Transactional(readOnly = true)
    public Page<TaskResponse> getAll(
            TaskStatus status,
            TaskPriority priority,
            String tag,
            String query,
            String due,
            Pageable pageable
    ) {
        validatePageable(pageable);
        Long userId = currentUserService.currentUserId();
        Specification<Task> specification = buildSpecification(
                userId,
                status,
                priority,
                normalizeFilterTag(tag),
                normalizeQuery(query),
                normalizeDueFilter(due)
        );
        return taskRepository.findAll(specification, pageable).map(this::toResponse);
    }

    @Override
    @Transactional(readOnly = true)
    public TaskResponse getById(Long id) {
        return toResponse(findTask(id));
    }

    @Override
    @Transactional
    public TaskResponse update(Long id, TaskRequest request) {
        Task task = findTask(id);
        task.setTitle(normalizeTitle(request.getTitle()));
        task.setDescription(normalizeDescription(request.getDescription()));
        task.setDueDate(request.getDueDate());
        task.setTags(normalizeTags(request.getTags()));
        task.setPriority(request.getPriority() == null ? priorityOrDefault(task) : request.getPriority());

        if (request.getStatus() != null) {
            syncCompletedAt(task, request.getStatus());
        }

        return toResponse(taskRepository.save(task));
    }

    @Override
    @Transactional
    public TaskResponse patch(Long id, TaskPatchRequest request) {
        Task task = findTask(id);

        if (request.getTitle() != null) {
            task.setTitle(normalizeTitle(request.getTitle()));
        }
        if (request.getDescription() != null) {
            task.setDescription(normalizeDescription(request.getDescription()));
        }
        if (request.getPriority() != null) {
            task.setPriority(request.getPriority());
        }
        if (request.isDueDatePresent()) {
            task.setDueDate(request.getDueDate());
        }
        if (request.getTags() != null) {
            task.setTags(normalizeTags(request.getTags()));
        }
        if (request.getStatus() != null) {
            syncCompletedAt(task, request.getStatus());
        }

        return toResponse(taskRepository.save(task));
    }

    @Override
    @Transactional
    public TaskResponse duplicate(Long id) {
        Task source = findTask(id);
        Task copy = new Task();
        copy.setOwner(source.getOwner());
        copy.setTitle(copyTitle(source.getTitle()));
        copy.setDescription(source.getDescription());
        copy.setStatus(TaskStatus.TO_DO);
        copy.setPriority(priorityOrDefault(source));
        copy.setDueDate(source.getDueDate());
        copy.setTags(new LinkedHashSet<>(tagsOrEmpty(source)));
        copy.setCompletedAt(null);
        return toResponse(taskRepository.save(copy));
    }

    @Override
    @Transactional
    public List<TaskResponse> bulkUpdate(BulkTaskRequest request) {
        if (request == null || request.getIds() == null || request.getIds().isEmpty()) {
            throw new InvalidTaskRequestException("Bulk request must contain task ids");
        }
        if (request.getIds().size() > 100) {
            throw new InvalidTaskRequestException("Bulk request can contain at most 100 task ids");
        }
        List<Task> tasks = taskRepository.findAllByIdInAndOwnerId(request.getIds(), currentUserService.currentUserId());
        Set<Long> foundIds = tasks.stream().map(Task::getId).collect(java.util.stream.Collectors.toSet());
        LinkedHashSet<Long> missingIds = new LinkedHashSet<>(request.getIds());
        missingIds.removeAll(foundIds);
        if (!missingIds.isEmpty()) {
            throw new TaskNotFoundException(missingIds);
        }

        validateBulkRequest(request, tasks);

        if (Boolean.TRUE.equals(request.getDelete())) {
            taskRepository.deleteAll(tasks);
            return List.of();
        }

        String addTag = normalizeTag(request.getAddTag());
        String removeTag = normalizeTag(request.getRemoveTag());

        for (Task task : tasks) {
            if (request.getStatus() != null) {
                syncCompletedAt(task, request.getStatus());
            }
            if (request.getPriority() != null) {
                task.setPriority(request.getPriority());
            }
            if (task.getTags() == null) {
                task.setTags(new LinkedHashSet<>());
            }
            if (addTag != null && task.getTags().size() < 8) {
                task.getTags().add(addTag);
            }
            if (removeTag != null) {
                task.getTags().removeIf(tag -> tag.equalsIgnoreCase(removeTag));
            }
        }

        return taskRepository.saveAll(tasks).stream().map(this::toResponse).toList();
    }

    @Override
    @Transactional
    public TaskResponse updateStatus(Long id, TaskStatus status) {
        if (status == null) {
            throw new InvalidTaskRequestException("Task status must not be null");
        }
        Task task = findTask(id);
        syncCompletedAt(task, status);
        return toResponse(taskRepository.save(task));
    }

    @Override
    @Transactional
    public TaskResponse updatePriority(Long id, TaskPriority priority) {
        if (priority == null) {
            throw new InvalidTaskRequestException("Task priority must not be null");
        }
        Task task = findTask(id);
        task.setPriority(priority);
        return toResponse(taskRepository.save(task));
    }

    @Override
    @Transactional
    public void delete(Long id) {
        taskRepository.delete(findTask(id));
    }

    private Task findTask(Long id) {
        return taskRepository.findByIdAndOwnerId(id, currentUserService.currentUserId())
                .orElseThrow(() -> new TaskNotFoundException(id));
    }

    private void syncCompletedAt(Task task, TaskStatus nextStatus) {
        if (nextStatus == TaskStatus.DONE && task.getCompletedAt() == null) {
            task.setCompletedAt(LocalDateTime.now());
        }

        if (nextStatus != TaskStatus.DONE) {
            task.setCompletedAt(null);
        }

        task.setStatus(nextStatus);
    }

    private TaskPriority priorityOrDefault(Task task) {
        return task.getPriority() == null ? TaskPriority.MEDIUM : task.getPriority();
    }

    private TaskResponse toResponse(Task task) {
        return TaskResponse.builder()
                .id(task.getId())
                .title(task.getTitle())
                .description(task.getDescription())
                .status(task.getStatus())
                .priority(priorityOrDefault(task))
                .createdAt(task.getCreatedAt())
                .updatedAt(task.getUpdatedAt())
                .dueDate(task.getDueDate())
                .completedAt(task.getCompletedAt())
                .tags(Set.copyOf(tagsOrEmpty(task)))
                .build();
    }

    private Set<String> normalizeTags(Set<String> tags) {
        if (tags == null) {
            return new LinkedHashSet<>();
        }

        if (tags.size() > 8) {
            throw new InvalidTaskRequestException("A task can have at most 8 tags");
        }

        LinkedHashSet<String> normalized = new LinkedHashSet<>();
        tags.stream()
                .map(this::normalizeTag)
                .filter(java.util.Objects::nonNull)
                .forEach(normalized::add);
        return normalized;
    }

    private String normalizeTag(String tag) {
        if (tag == null || tag.isBlank()) {
            return null;
        }
        String normalized = tag.trim().toLowerCase(Locale.ROOT);
        if (normalized.length() > 30) {
            throw new InvalidTaskRequestException("A tag can contain at most 30 characters");
        }
        return normalized;
    }

    private Specification<Task> buildSpecification(
            Long userId,
            TaskStatus status,
            TaskPriority priority,
            String tag,
            String query,
            String due
    ) {
        return (root, criteriaQuery, builder) -> {
            var predicates = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();

            predicates.add(builder.equal(root.get("owner").get("id"), userId));

            if (status != null) {
                predicates.add(builder.equal(root.get("status"), status));
            }
            if (priority != null) {
                predicates.add(builder.equal(root.get("priority"), priority));
            }
            if (tag != null) {
                var tags = root.<Task, String>join("tags", JoinType.LEFT);
                predicates.add(builder.equal(builder.lower(tags), tag));
                criteriaQuery.distinct(true);
            }
            if (query != null) {
                String pattern = "%" + escapeLikePattern(query.toLowerCase(Locale.ROOT)) + "%";
                var tags = root.<Task, String>join("tags", JoinType.LEFT);
                predicates.add(builder.or(
                        builder.like(builder.lower(root.get("title")), pattern, '\\'),
                        builder.like(builder.lower(root.get("description")), pattern, '\\'),
                        builder.like(builder.lower(tags), pattern, '\\'),
                        builder.like(builder.lower(root.get("priority").as(String.class)), pattern, '\\')
                ));
                criteriaQuery.distinct(true);
            }

            LocalDate today = LocalDate.now();
            if (due != null) {
                switch (due) {
                    case "today" -> predicates.add(builder.equal(root.get("dueDate"), today));
                    case "overdue" -> {
                        predicates.add(builder.lessThan(root.get("dueDate"), today));
                        predicates.add(builder.notEqual(root.get("status"), TaskStatus.DONE));
                    }
                    case "week" -> predicates.add(builder.between(root.get("dueDate"), today, today.plusDays(7)));
                    case "none" -> predicates.add(builder.isNull(root.get("dueDate")));
                    default -> throw new IllegalStateException("Unsupported normalized due filter: " + due);
                }
            }

            return builder.and(predicates.toArray(jakarta.persistence.criteria.Predicate[]::new));
        };
    }

    private Set<String> tagsOrEmpty(Task task) {
        return task.getTags() == null ? Set.of() : task.getTags();
    }

    private String normalizeTitle(String title) {
        if (title == null || title.isBlank()) {
            throw new InvalidTaskRequestException("Task title must not be blank");
        }
        String normalized = title.trim();
        if (normalized.length() > 200) {
            throw new InvalidTaskRequestException("Task title can contain at most 200 characters");
        }
        return normalized;
    }

    private String normalizeDescription(String description) {
        if (description != null && description.length() > 2000) {
            throw new InvalidTaskRequestException("Task description can contain at most 2000 characters");
        }
        return description;
    }

    private String copyTitle(String sourceTitle) {
        String suffix = " — копия";
        int sourceLimit = 200 - suffix.length();
        String normalizedSource = normalizeTitle(sourceTitle);
        if (normalizedSource.length() > sourceLimit) {
            normalizedSource = normalizedSource.substring(0, sourceLimit).stripTrailing();
        }
        return normalizedSource + suffix;
    }

    private String normalizeFilterTag(String tag) {
        return normalizeTag(tag);
    }

    private String normalizeQuery(String query) {
        if (query == null || query.isBlank()) {
            return null;
        }
        String normalized = query.trim();
        if (normalized.length() > 200) {
            throw new InvalidTaskRequestException("Search query can contain at most 200 characters");
        }
        return normalized;
    }

    private String normalizeDueFilter(String due) {
        if (due == null || due.isBlank()) {
            return null;
        }
        String normalized = due.trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_DUE_FILTERS.contains(normalized)) {
            throw new InvalidTaskRequestException("Unsupported due filter: " + due);
        }
        return normalized;
    }

    private void validatePageable(Pageable pageable) {
        if (pageable.getPageSize() > 100) {
            throw new InvalidTaskRequestException("Page size cannot exceed 100");
        }
        for (Sort.Order order : pageable.getSort()) {
            if (!ALLOWED_SORT_PROPERTIES.contains(order.getProperty())) {
                throw new InvalidTaskRequestException("Unsupported sort property: " + order.getProperty());
            }
        }
    }

    private void validateBulkRequest(BulkTaskRequest request, List<Task> tasks) {
        boolean delete = Boolean.TRUE.equals(request.getDelete());
        boolean hasUpdate = request.getStatus() != null
                || request.getPriority() != null
                || request.getAddTag() != null
                || request.getRemoveTag() != null;

        if (!delete && !hasUpdate) {
            throw new InvalidTaskRequestException("Bulk request must contain an operation");
        }
        if (delete && hasUpdate) {
            throw new InvalidTaskRequestException("Bulk delete cannot be combined with update operations");
        }

        String addTag = normalizeTag(request.getAddTag());
        if (addTag == null) {
            return;
        }

        for (Task task : tasks) {
            Set<String> tags = tagsOrEmpty(task);
            boolean alreadyPresent = tags.stream().anyMatch(tag -> tag.equalsIgnoreCase(addTag));
            if (!alreadyPresent && tags.size() >= 8) {
                throw new InvalidTaskRequestException("Task " + task.getId() + " already has the maximum of 8 tags");
            }
        }
    }

    private String escapeLikePattern(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
