package com.moamen.erp.reporting.web;

import com.moamen.erp.reporting.config.ReportingProperties;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.annotation.Order;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * With reporting.api-key set, every report call must carry it in X-Report-Key.
 *
 * The health endpoint stays open: monitoring has to reach it without holding a secret.
 * The comparison is constant time so a wrong key cannot be discovered a byte at a time.
 */
@Component
@Order(1)
public class ApiKeyFilter extends OncePerRequestFilter {

    private final ReportingProperties properties;

    public ApiKeyFilter(ReportingProperties properties) {
        this.properties = properties;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String path = request.getRequestURI();
        boolean reportCall = path.startsWith("/api/reports") && !path.equals("/api/reports/health");
        if (!properties.secured() || !reportCall) {
            chain.doFilter(request, response);
            return;
        }
        String given = request.getHeader("X-Report-Key");
        if (given == null || !matches(given, properties.apiKey())) {
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setCharacterEncoding("UTF-8");
            response.getWriter().write("{\"error\":\"X-Report-Key required\"}");
            return;
        }
        chain.doFilter(request, response);
    }

    private static boolean matches(String given, String expected) {
        return MessageDigest.isEqual(
                given.getBytes(StandardCharsets.UTF_8),
                expected.getBytes(StandardCharsets.UTF_8));
    }
}
