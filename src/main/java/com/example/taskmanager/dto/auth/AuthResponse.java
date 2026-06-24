package com.example.taskmanager.dto.auth;

public record AuthResponse(UserResponse user, String accessToken, long expiresIn) {}
