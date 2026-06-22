package com.example.taskmanager.dto;

import com.example.taskmanager.entity.TaskPriority;
import com.example.taskmanager.entity.TaskStatus;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.Set;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class BulkTaskRequest {

    @NotEmpty
    @Size(max = 100)
    private Set<Long> ids;

    private TaskStatus status;
    private TaskPriority priority;
    private Boolean delete;

    @Size(max = 30)
    @Pattern(regexp = "(?s).*\\S.*", message = "must not be blank")
    private String addTag;

    @Size(max = 30)
    @Pattern(regexp = "(?s).*\\S.*", message = "must not be blank")
    private String removeTag;
}
