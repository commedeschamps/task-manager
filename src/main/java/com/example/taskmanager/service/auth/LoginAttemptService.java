package com.example.taskmanager.service.auth;

import com.example.taskmanager.exception.TooManyLoginAttemptsException;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Service;

@Service
public class LoginAttemptService {
    private static final int MAX_FAILURES = 5;
    private static final Duration WINDOW = Duration.ofMinutes(15);
    private final ConcurrentHashMap<String, Attempt> attempts = new ConcurrentHashMap<>();

    public void checkAllowed(String username, String ipAddress) {
        Attempt attempt = attempts.get(key(username, ipAddress));
        if (attempt == null) {
            return;
        }
        if (attempt.startedAt().plus(WINDOW).isBefore(Instant.now())) {
            attempts.remove(key(username, ipAddress));
            return;
        }
        if (attempt.failures() >= MAX_FAILURES) {
            throw new TooManyLoginAttemptsException();
        }
    }

    public void recordFailure(String username, String ipAddress) {
        String key = key(username, ipAddress);
        attempts.compute(key, (ignored, current) -> {
            Instant now = Instant.now();
            if (current == null || current.startedAt().plus(WINDOW).isBefore(now)) {
                return new Attempt(1, now);
            }
            return new Attempt(current.failures() + 1, current.startedAt());
        });
    }

    public void clear(String username, String ipAddress) {
        attempts.remove(key(username, ipAddress));
    }

    private String key(String username, String ipAddress) {
        return (username == null ? "" : username.trim().toLowerCase(Locale.ROOT)) + "|" + ipAddress;
    }

    private record Attempt(int failures, Instant startedAt) {}
}
