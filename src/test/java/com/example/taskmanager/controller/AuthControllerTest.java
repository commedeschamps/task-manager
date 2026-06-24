package com.example.taskmanager.controller;

import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.taskmanager.config.AuthProperties;
import com.example.taskmanager.dto.auth.AuthResponse;
import com.example.taskmanager.dto.auth.UserResponse;
import com.example.taskmanager.exception.DuplicateUsernameException;
import com.example.taskmanager.exception.GlobalExceptionHandler;
import com.example.taskmanager.service.auth.AuthService;
import com.example.taskmanager.service.auth.CurrentUserService;
import com.example.taskmanager.service.auth.IssuedSession;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.validation.beanvalidation.LocalValidatorFactoryBean;

@ExtendWith(MockitoExtension.class)
class AuthControllerTest {
    @Mock AuthService authService;
    @Mock CurrentUserService currentUserService;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        AuthProperties properties = new AuthProperties();
        properties.setCookieSecure(true);
        properties.setCookieSameSite("None");
        properties.setRefreshTtlDays(14);
        LocalValidatorFactoryBean validator = new LocalValidatorFactoryBean();
        validator.afterPropertiesSet();
        mockMvc = MockMvcBuilders.standaloneSetup(new AuthController(authService, currentUserService, properties))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setValidator(validator)
                .build();
    }

    @Test
    void registerReturnsUsernameAccessTokenAndSecureHttpOnlyRefreshCookie() throws Exception {
        when(authService.register(any(), any())).thenReturn(session());

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username":"rakhman","password":"Password123"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").value("access-token"))
                .andExpect(jsonPath("$.user.username").value("rakhman"))
                .andExpect(jsonPath("$.user.email").doesNotExist())
                .andExpect(header().string("Set-Cookie", allOf(
                        containsString("HttpOnly"), containsString("Secure"), containsString("SameSite=None")
                )));
    }

    @Test
    void duplicateUsernameReturnsConflict() throws Exception {
        when(authService.register(any(), any())).thenThrow(new DuplicateUsernameException());

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username":"rakhman","password":"Password123"}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409));
    }

    @Test
    void invalidUsernameReturnsValidationError() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username":"bad user!","password":"Password123"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.username").exists());
    }

    @Test
    void weakPasswordReturnsValidationError() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username":"rakhman","password":"password"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.password").value("Пароль должен содержать буквы и цифры."));
    }

    @Test
    void wrongLoginUsesGenericUnauthorizedMessage() throws Exception {
        when(authService.login(any(), any())).thenThrow(new BadCredentialsException("hidden details"));

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username":"rakhman","password":"Wrong123"}
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Invalid username or password"));
    }

    @Test
    void meReturnsCurrentUsername() throws Exception {
        when(currentUserService.currentUserId()).thenReturn(1L);
        when(authService.me(1L)).thenReturn(new UserResponse(1L, "rakhman", "USER"));

        mockMvc.perform(get("/api/auth/me"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("rakhman"))
                .andExpect(jsonPath("$.email").doesNotExist());
    }

    private IssuedSession session() {
        UserResponse user = new UserResponse(1L, "rakhman", "USER");
        return new IssuedSession(new AuthResponse(user, "access-token", 900), "refresh-token");
    }
}
