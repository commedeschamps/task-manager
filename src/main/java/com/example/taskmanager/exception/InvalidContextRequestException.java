package com.example.taskmanager.exception;

public class InvalidContextRequestException extends RuntimeException {
    public InvalidContextRequestException(String message) {
        super(message);
    }
}
