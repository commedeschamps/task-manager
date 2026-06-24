package com.example.taskmanager.service.auth;

import com.example.taskmanager.config.AuthProperties;
import com.example.taskmanager.dto.auth.AuthResponse;
import com.example.taskmanager.dto.auth.LoginRequest;
import com.example.taskmanager.dto.auth.RegisterRequest;
import com.example.taskmanager.dto.auth.UserResponse;
import com.example.taskmanager.entity.AppUser;
import com.example.taskmanager.entity.RefreshToken;
import com.example.taskmanager.entity.UserRole;
import com.example.taskmanager.exception.DuplicateUsernameException;
import com.example.taskmanager.exception.InvalidRefreshTokenException;
import com.example.taskmanager.repository.AppUserRepository;
import com.example.taskmanager.repository.RefreshTokenRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.dao.DataIntegrityViolationException;

@Service
@RequiredArgsConstructor
public class AuthService {
    private static final String DUMMY_PASSWORD_HASH = "$2a$10$7EqJtq98hPqEX7fNZaFWoO5lCwB4YYCbhj3xUP31KRY3qHnU8zV1S";
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final AppUserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuthProperties properties;
    private final LoginAttemptService loginAttemptService;

    @Transactional
    public IssuedSession register(RegisterRequest request, RequestMetadata metadata) {
        String username = normalizeUsername(request.username());
        if (userRepository.existsByUsername(username)) {
            throw new DuplicateUsernameException();
        }

        AppUser user = new AppUser();
        user.setUsername(username);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setRole(UserRole.USER);
        user.setEnabled(true);
        user.setLastLoginAt(LocalDateTime.now());
        try {
            user = userRepository.save(user);
        } catch (DataIntegrityViolationException exception) {
            throw new DuplicateUsernameException();
        }
        return issueSession(user, metadata);
    }

    @Transactional
    public IssuedSession login(LoginRequest request, RequestMetadata metadata) {
        String username = normalizeUsername(request.username());
        loginAttemptService.checkAllowed(username, metadata.ipAddress());
        AppUser user = userRepository.findByUsername(username).orElse(null);
        String hash = user == null ? DUMMY_PASSWORD_HASH : user.getPasswordHash();
        boolean valid = passwordEncoder.matches(request.password(), hash);
        if (!valid || user == null || !user.isEnabled()) {
            loginAttemptService.recordFailure(username, metadata.ipAddress());
            throw new BadCredentialsException("Invalid username or password");
        }

        loginAttemptService.clear(username, metadata.ipAddress());
        user.setLastLoginAt(LocalDateTime.now());
        userRepository.save(user);
        return issueSession(user, metadata);
    }

    @Transactional
    public IssuedSession refresh(String rawToken, RequestMetadata metadata) {
        if (rawToken == null || rawToken.isBlank()) {
            throw new InvalidRefreshTokenException();
        }
        RefreshToken current = refreshTokenRepository.findByTokenHash(hash(rawToken))
                .orElseThrow(InvalidRefreshTokenException::new);
        LocalDateTime now = LocalDateTime.now();
        if (current.getRevokedAt() != null) {
            revokeDescendants(current, now);
            throw new InvalidRefreshTokenException();
        }
        if (!current.getExpiresAt().isAfter(now) || !current.getUser().isEnabled()) {
            current.setRevokedAt(now);
            refreshTokenRepository.save(current);
            throw new InvalidRefreshTokenException();
        }

        String replacementRaw = newRawRefreshToken();
        RefreshToken replacement = buildRefreshToken(current.getUser(), replacementRaw, metadata);
        replacement = refreshTokenRepository.save(replacement);
        current.setRevokedAt(now);
        current.setReplacedByToken(replacement);
        refreshTokenRepository.save(current);
        return response(current.getUser(), replacementRaw);
    }

    @Transactional
    public void logout(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            return;
        }
        refreshTokenRepository.findByTokenHash(hash(rawToken)).ifPresent(token -> {
            if (token.getRevokedAt() == null) {
                token.setRevokedAt(LocalDateTime.now());
                refreshTokenRepository.save(token);
            }
        });
    }

    @Transactional(readOnly = true)
    public UserResponse me(Long userId) {
        return userRepository.findById(userId)
                .filter(AppUser::isEnabled)
                .map(UserResponse::from)
                .orElseThrow(InvalidRefreshTokenException::new);
    }

    private IssuedSession issueSession(AppUser user, RequestMetadata metadata) {
        String rawRefresh = newRawRefreshToken();
        refreshTokenRepository.save(buildRefreshToken(user, rawRefresh, metadata));
        return response(user, rawRefresh);
    }

    private IssuedSession response(AppUser user, String rawRefresh) {
        AuthResponse response = new AuthResponse(
                UserResponse.from(user),
                jwtService.createAccessToken(user),
                jwtService.accessTtlSeconds()
        );
        return new IssuedSession(response, rawRefresh);
    }

    private RefreshToken buildRefreshToken(AppUser user, String rawToken, RequestMetadata metadata) {
        RefreshToken token = new RefreshToken();
        token.setUser(user);
        token.setTokenHash(hash(rawToken));
        token.setExpiresAt(LocalDateTime.now().plusDays(properties.getRefreshTtlDays()));
        token.setUserAgent(metadata.userAgent());
        token.setIpAddress(metadata.ipAddress());
        return token;
    }

    private void revokeDescendants(RefreshToken token, LocalDateTime now) {
        RefreshToken cursor = token.getReplacedByToken();
        while (cursor != null) {
            if (cursor.getRevokedAt() == null) {
                cursor.setRevokedAt(now);
                refreshTokenRepository.save(cursor);
            }
            cursor = cursor.getReplacedByToken();
        }
    }

    private String newRawRefreshToken() {
        byte[] bytes = new byte[32];
        SECURE_RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private String hash(String rawToken) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(rawToken.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable", exception);
        }
    }

    private String normalizeUsername(String username) {
        return username.trim().toLowerCase(Locale.ROOT);
    }
}
