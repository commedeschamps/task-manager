package com.example.taskmanager.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.taskmanager.config.AuthProperties;
import com.example.taskmanager.dto.auth.LoginRequest;
import com.example.taskmanager.dto.auth.RegisterRequest;
import com.example.taskmanager.entity.AppUser;
import com.example.taskmanager.entity.RefreshToken;
import com.example.taskmanager.entity.UserRole;
import com.example.taskmanager.exception.DuplicateUsernameException;
import com.example.taskmanager.repository.AppUserRepository;
import com.example.taskmanager.repository.RefreshTokenRepository;
import com.example.taskmanager.service.auth.AuthService;
import com.example.taskmanager.service.auth.IssuedSession;
import com.example.taskmanager.service.auth.JwtService;
import com.example.taskmanager.service.auth.LoginAttemptService;
import com.example.taskmanager.service.auth.RequestMetadata;
import java.time.LocalDateTime;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {
    @Mock AppUserRepository userRepository;
    @Mock RefreshTokenRepository refreshTokenRepository;
    @Mock PasswordEncoder passwordEncoder;
    @Mock JwtService jwtService;
    @Mock LoginAttemptService loginAttemptService;

    private AuthService authService;
    private final RequestMetadata metadata = new RequestMetadata("JUnit", "127.0.0.1");

    @BeforeEach
    void setUp() {
        AuthProperties properties = new AuthProperties();
        properties.setRefreshTtlDays(14);
        authService = new AuthService(
                userRepository, refreshTokenRepository, passwordEncoder, jwtService, properties, loginAttemptService
        );
        org.mockito.Mockito.lenient().when(jwtService.createAccessToken(any())).thenReturn("access-token");
        org.mockito.Mockito.lenient().when(jwtService.accessTtlSeconds()).thenReturn(900L);
        org.mockito.Mockito.lenient().when(refreshTokenRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void registerNormalizesUsernameHashesPasswordAndReturnsSession() {
        when(userRepository.existsByUsername("user_name")).thenReturn(false);
        when(passwordEncoder.encode("Password123")).thenReturn("bcrypt-hash");
        when(userRepository.save(any())).thenAnswer(invocation -> {
            AppUser user = invocation.getArgument(0);
            user.setId(1L);
            return user;
        });

        IssuedSession session = authService.register(
                new RegisterRequest(" USER_Name ", "Password123"), metadata
        );

        assertThat(session.response().user().username()).isEqualTo("user_name");
        assertThat(session.response().accessToken()).isEqualTo("access-token");
        assertThat(session.refreshToken()).isNotBlank();
        verify(passwordEncoder).encode("Password123");
        verify(refreshTokenRepository).save(any(RefreshToken.class));
    }

    @Test
    void duplicateUsernameIsRejected() {
        when(userRepository.existsByUsername("rakhman")).thenReturn(true);

        assertThatThrownBy(() -> authService.register(
                new RegisterRequest("Rakhman", "Password123"), metadata
        )).isInstanceOf(DuplicateUsernameException.class);
    }

    @Test
    void loginUsesSameErrorForUnknownUsernameAndWrongPassword() {
        when(userRepository.findByUsername("missing-user")).thenReturn(Optional.empty());
        when(passwordEncoder.matches(any(), any())).thenReturn(false);

        assertThatThrownBy(() -> authService.login(
                new LoginRequest("missing-user", "Wrong123"), metadata
        )).isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid username or password");
        verify(loginAttemptService).recordFailure("missing-user", "127.0.0.1");
    }

    @Test
    void loginSuccessUpdatesLastLoginAndReturnsTokens() {
        AppUser user = user();
        when(userRepository.findByUsername(user.getUsername())).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("Password123", user.getPasswordHash())).thenReturn(true);
        when(userRepository.save(user)).thenReturn(user);

        IssuedSession session = authService.login(new LoginRequest(user.getUsername(), "Password123"), metadata);

        assertThat(session.response().user().id()).isEqualTo(5L);
        assertThat(user.getLastLoginAt()).isNotNull();
        verify(loginAttemptService).clear(user.getUsername(), "127.0.0.1");
    }

    @Test
    void refreshRotatesAndRevokesPreviousToken() {
        AppUser user = user();
        RefreshToken current = new RefreshToken();
        current.setId(10L);
        current.setUser(user);
        current.setExpiresAt(LocalDateTime.now().plusDays(1));
        when(refreshTokenRepository.findByTokenHash(any())).thenReturn(Optional.of(current));

        IssuedSession session = authService.refresh("old-refresh", metadata);

        assertThat(session.refreshToken()).isNotEqualTo("old-refresh");
        assertThat(current.getRevokedAt()).isNotNull();
        assertThat(current.getReplacedByToken()).isNotNull();
    }

    @Test
    void logoutRevokesRefreshToken() {
        RefreshToken token = new RefreshToken();
        when(refreshTokenRepository.findByTokenHash(any())).thenReturn(Optional.of(token));

        authService.logout("refresh");

        assertThat(token.getRevokedAt()).isNotNull();
        verify(refreshTokenRepository).save(token);
    }

    private AppUser user() {
        AppUser user = new AppUser();
        user.setId(5L);
        user.setUsername("user-name");
        user.setPasswordHash("bcrypt-hash");
        user.setRole(UserRole.USER);
        user.setEnabled(true);
        return user;
    }
}
