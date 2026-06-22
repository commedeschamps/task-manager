package com.example.taskmanager.exception;

import java.util.Collection;

public class TaskNotFoundException extends RuntimeException {

    public TaskNotFoundException(Long id) {
        super("Task with id " + id + " not found");
    }

    public TaskNotFoundException(Collection<Long> ids) {
        super("Tasks with ids " + ids + " not found");
    }
}
