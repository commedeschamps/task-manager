package com.example.taskmanager.service.auth;

import com.example.taskmanager.dto.auth.AuthResponse;

public record IssuedSession(AuthResponse response, String refreshToken) {}
