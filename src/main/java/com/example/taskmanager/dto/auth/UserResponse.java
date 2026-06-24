package com.example.taskmanager.dto.auth;

import com.example.taskmanager.entity.AppUser;

public record UserResponse(Long id, String username, String role) {
    public static UserResponse from(AppUser user) {
        return new UserResponse(user.getId(), user.getUsername(), user.getRole().name());
    }
}
