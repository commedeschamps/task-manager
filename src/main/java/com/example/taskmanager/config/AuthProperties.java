package com.example.taskmanager.config;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

@Getter
@Setter
@Validated
@ConfigurationProperties(prefix = "app.auth")
public class AuthProperties {
    @NotBlank
    private String jwtSecret;

    @Min(5)
    @Max(60)
    private long accessTtlMinutes = 15;

    @Min(1)
    @Max(90)
    private long refreshTtlDays = 14;

    private boolean cookieSecure = true;
    private String cookieSameSite = "None";
}
