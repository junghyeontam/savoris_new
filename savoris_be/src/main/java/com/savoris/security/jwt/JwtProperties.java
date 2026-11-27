package com.savoris.security.jwt;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * jwt.* in application.yml. Key locations are runtime-supplied Spring resource paths such as
 * "file:/run/secrets/savoris-jwt-private.pem". Signing keys must never be packaged in the jar.
 */
@Component
@ConfigurationProperties(prefix = "jwt")
@Getter
@Setter
public class JwtProperties {
    private String privateKeyPath;
    private String publicKeyPath;
    private Long accessTokenExpiration; // seconds
    private Long refreshTokenExpiration; // seconds
}
