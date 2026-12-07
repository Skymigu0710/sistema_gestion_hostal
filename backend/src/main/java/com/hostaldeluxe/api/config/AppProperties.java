package com.hostaldeluxe.api.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app")
public record AppProperties(
        String timezone,
        String corsOrigins,
        String adminEmail,
        boolean devLogin,
        Jwt jwt,
        Google google,
        Dni dni) {

    public record Jwt(String secret, int expirationHours) {}

    public record Google(String clientId) {}

    public record Dni(String url, String token) {}
}
