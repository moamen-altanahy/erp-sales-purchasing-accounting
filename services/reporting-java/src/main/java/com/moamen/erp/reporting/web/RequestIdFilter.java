package com.moamen.erp.reporting.web;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;
import java.util.regex.Pattern;

/** One id per request, on the response and in the log line, so an answer can be traced back. */
@Component
@Order(2)
public class RequestIdFilter extends OncePerRequestFilter {

    private static final Pattern SAFE = Pattern.compile("[A-Za-z0-9._-]{6,64}");

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String given = request.getHeader("X-Request-ID");
        String id = (given != null && SAFE.matcher(given).matches())
                ? given
                : UUID.randomUUID().toString().replace("-", "");
        response.setHeader("X-Request-ID", id);
        request.setAttribute("requestId", id);
        long started = System.nanoTime();
        try {
            chain.doFilter(request, response);
        } finally {
            long ms = (System.nanoTime() - started) / 1_000_000;
            System.out.printf("{\"level\":\"info\",\"msg\":\"request\",\"requestId\":\"%s\",\"method\":\"%s\",\"path\":\"%s\",\"status\":%d,\"ms\":%d}%n",
                    id, request.getMethod(), request.getRequestURI(), response.getStatus(), ms);
        }
    }
}
