package com.example.taskmanager.dto.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record RegisterRequest(
        @NotBlank(message = "Введите имя пользователя.")
        @Size(min = 3, max = 32, message = "Имя пользователя должно быть от 3 до 32 символов.")
        @Pattern(
                regexp = "^[a-zA-Z0-9._-]+$",
                message = "Можно использовать только латинские буквы, цифры, точку, дефис и подчёркивание."
        )
        String username,
        @NotBlank(message = "Введите пароль.")
        @Size(min = 8, max = 128, message = "Пароль должен быть не короче 8 символов.")
        @Pattern(regexp = "^(?=.*[A-Za-z])(?=.*\\d).+$", message = "Пароль должен содержать буквы и цифры.")
        String password
) {}
