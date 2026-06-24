package com.example.taskmanager.exception;

public class DuplicateUsernameException extends RuntimeException {
    public DuplicateUsernameException() {
        super("A user with this username already exists");
    }
}
