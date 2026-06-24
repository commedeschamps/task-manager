package com.example.taskmanager.controller;

import com.example.taskmanager.config.AuthProperties;
import com.example.taskmanager.dto.auth.AuthResponse;
import com.example.taskmanager.dto.auth.LoginRequest;
import com.example.taskmanager.dto.auth.RegisterRequest;
import com.example.taskmanager.dto.auth.UserResponse;
import com.example.taskmanager.exception.InvalidRefreshTokenException;
import com.example.taskmanager.service.auth.AuthService;
import com.example.taskmanager.service.auth.CurrentUserService;
import com.example.taskmanager.service.auth.IssuedSession;
import com.example.taskmanager.service.auth.RequestMetadata;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.time.Duration;
import java.util.Arrays;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {
    private static final String REFRESH_COOKIE = "task_manager_refresh";

    private final AuthService authService;
    private final CurrentUserService currentUserService;
    private final AuthProperties properties;

    @PostMapping("/register")
    public ResponseEntity<AuthResponse> register(
            @Valid @RequestBody RegisterRequest request,
            HttpServletRequest httpRequest
    ) {
        return sessionResponse(authService.register(request, RequestMetadata.from(httpRequest)));
    }

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(
            @Valid @RequestBody LoginRequest request,
            HttpServletRequest httpRequest
    ) {
        return sessionResponse(authService.login(request, RequestMetadata.from(httpRequest)));
    }

    @PostMapping("/refresh")
    public ResponseEntity<AuthResponse> refresh(HttpServletRequest request) {
        IssuedSession session = authService.refresh(refreshCookie(request), RequestMetadata.from(request));
        return sessionResponse(session);
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest request) {
        authService.logout(optionalRefreshCookie(request));
        return ResponseEntity.noContent()
                .header(HttpHeaders.SET_COOKIE, refreshCookie("", Duration.ZERO).toString())
                .build();
    }

    @GetMapping("/me")
    public UserResponse me() {
        return authService.me(currentUserService.currentUserId());
    }

    private ResponseEntity<AuthResponse> sessionResponse(IssuedSession session) {
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, refreshCookie(
                        session.refreshToken(), Duration.ofDays(properties.getRefreshTtlDays())).toString())
                .body(session.response());
    }

    private ResponseCookie refreshCookie(String value, Duration maxAge) {
        return ResponseCookie.from(REFRESH_COOKIE, value)
                .httpOnly(true)
                .secure(properties.isCookieSecure())
                .sameSite(properties.getCookieSameSite())
                .path("/api/auth")
                .maxAge(maxAge)
                .build();
    }

    private String refreshCookie(HttpServletRequest request) {
        String value = optionalRefreshCookie(request);
        if (value == null || value.isBlank()) {
            throw new InvalidRefreshTokenException();
        }
        return value;
    }

    private String optionalRefreshCookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        return Arrays.stream(cookies)
                .filter(cookie -> REFRESH_COOKIE.equals(cookie.getName()))
                .map(Cookie::getValue)
                .findFirst()
                .orElse(null);
    }
}
