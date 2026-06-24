package com.example.taskmanager.service.auth;

import jakarta.servlet.http.HttpServletRequest;

public record RequestMetadata(String userAgent, String ipAddress) {
    public static RequestMetadata from(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        String ip = forwarded == null || forwarded.isBlank()
                ? request.getRemoteAddr()
                : forwarded.split(",", 2)[0].trim();
        return new RequestMetadata(limit(request.getHeader("User-Agent"), 255), limit(ip, 64));
    }

    private static String limit(String value, int max) {
        if (value == null) {
            return null;
        }
        return value.length() <= max ? value : value.substring(0, max);
    }
}
