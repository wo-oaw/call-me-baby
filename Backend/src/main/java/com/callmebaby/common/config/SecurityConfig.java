package com.callmebaby.common.config;

import com.callmebaby.auth.service.AuthSessionService;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.common.response.ApiError;
import com.callmebaby.common.response.ApiResponse;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;

@Configuration
public class SecurityConfig {
    private final ObjectMapper objectMapper;
    private final AuthSessionService authSessionService;
    private final boolean h2ConsoleEnabled;
    private final String csrfCookieDomain;
    private final boolean csrfCookieSecure;
    private final String csrfCookieSameSite;

    public SecurityConfig(
            ObjectMapper objectMapper,
            AuthSessionService authSessionService,
            @Value("${app.h2-console.enabled:false}") boolean h2ConsoleEnabled,
            @Value("${app.security.csrf-cookie-domain:}") String csrfCookieDomain,
            @Value("${app.security.csrf-cookie-secure:false}") boolean csrfCookieSecure,
            @Value("${app.security.csrf-cookie-same-site:Lax}") String csrfCookieSameSite
    ) {
        this.objectMapper = objectMapper;
        this.authSessionService = authSessionService;
        this.h2ConsoleEnabled = h2ConsoleEnabled;
        this.csrfCookieDomain = csrfCookieDomain;
        this.csrfCookieSecure = csrfCookieSecure;
        this.csrfCookieSameSite = csrfCookieSameSite;
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        CookieCsrfTokenRepository csrfTokenRepository = CookieCsrfTokenRepository.withHttpOnlyFalse();
        csrfTokenRepository.setHeaderName("X-XSRF-TOKEN");
        csrfTokenRepository.setCookieCustomizer(cookie -> {
            if (csrfCookieDomain != null && !csrfCookieDomain.isBlank()) {
                cookie.domain(csrfCookieDomain);
            }
            cookie.path("/")
                    .secure(csrfCookieSecure)
                    .sameSite(csrfCookieSameSite);
        });

        http
                .cors(Customizer.withDefaults())
                .csrf(csrf -> {
                    csrf.csrfTokenRepository(csrfTokenRepository)
                            .csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler())
                            .ignoringRequestMatchers(
                                    "/api/auth/oauth/exchange",
                                    "/api/call-invites/**",
                                    "/api/call-rooms",
                                    "/api/call-rooms/**",
                                    "/api/webhooks/livekit",
                                    "/internal/call-rooms/*/stt-events"
                            );

                    if (h2ConsoleEnabled) {
                        csrf.ignoringRequestMatchers("/h2-console/**");
                    }
                })
                .headers(headers -> {
                    if (h2ConsoleEnabled) {
                        headers.frameOptions(frame -> frame.sameOrigin());
                    }
                })
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .oauth2ResourceServer(oauth2 -> oauth2
                        .jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter()))
                        .authenticationEntryPoint((request, response, authException) -> writeError(
                                response,
                                HttpStatus.UNAUTHORIZED,
                                ErrorCode.UNAUTHORIZED
                        )))
                .exceptionHandling(exception -> exception
                        .authenticationEntryPoint((request, response, authException) -> writeError(
                                response,
                                HttpStatus.UNAUTHORIZED,
                                ErrorCode.UNAUTHORIZED
                        ))
                        .accessDeniedHandler((request, response, accessDeniedException) -> writeError(
                                response,
                                HttpStatus.FORBIDDEN,
                                ErrorCode.FORBIDDEN
                        )))
                .authorizeHttpRequests(authorize -> {
                    authorize.requestMatchers(
                            "/actuator/health",
                            "/api/auth/**",
                            "/api/call-invites/**",
                            "/api/webhooks/livekit",
                            "/internal/call-rooms/*/stt-events",
                            "/favicon.ico"
                    ).permitAll();

                    if (h2ConsoleEnabled) {
                        authorize.requestMatchers("/h2-console/**").permitAll();
                    }

                    authorize.anyRequest().authenticated();
                });

        return http.build();
    }

    private Converter<Jwt, AbstractAuthenticationToken> jwtAuthenticationConverter() {
        JwtAuthenticationConverter delegate = new JwtAuthenticationConverter();
        delegate.setPrincipalClaimName("parentId");
        return jwt -> {
            String parentId = jwt.getClaimAsString("parentId");
            String sessionId = jwt.getClaimAsString("sid");
            if (sessionId != null) {
                try {
                    if (!authSessionService.isCurrent(Integer.valueOf(parentId), sessionId)) {
                        throw new BadCredentialsException("Access token session is no longer active");
                    }
                } catch (NumberFormatException exception) {
                    throw new BadCredentialsException("Access token parent id is invalid", exception);
                }
            }
            return delegate.convert(jwt);
        };
    }

    private void writeError(HttpServletResponse response, HttpStatus status, ErrorCode errorCode) throws IOException {
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        objectMapper.writeValue(response.getWriter(), ApiResponse.failure(
                ApiError.of(errorCode.code(), errorCode.message())
        ));
    }
}
