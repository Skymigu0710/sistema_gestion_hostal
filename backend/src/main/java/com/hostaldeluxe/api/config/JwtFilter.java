package com.hostaldeluxe.api.config;

import com.hostaldeluxe.api.domain.AppUser;
import com.hostaldeluxe.api.repo.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

@Component
public class JwtFilter extends OncePerRequestFilter {
    private final JwtService jwt;
    private final UserRepository users;
    private final com.hostaldeluxe.api.repo.ShiftSessionRepository sessions;

    public JwtFilter(JwtService jwt, UserRepository users, com.hostaldeluxe.api.repo.ShiftSessionRepository sessions) {
        this.jwt = jwt;
        this.users = users;
        this.sessions = sessions;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        String header = req.getHeader(HttpHeaders.AUTHORIZATION);
        if (header != null && header.startsWith("Bearer ")) {
            jwt.parse(header.substring(7)).ifPresent(info -> users.findById(info.userId())
                    .filter(AppUser::isActive)
                    // Trabajador: el token solo vale mientras su turno siga abierto (cerrado o vencido = debe volver a entrar)
                    .filter(u -> u.getRole() != com.hostaldeluxe.api.domain.Role.WORKER || (info.sessionId() != null
                            && sessions.findById(info.sessionId())
                                    .filter(s -> s.getUserId().equals(u.getId()) && s.isOpen(java.time.Instant.now()) && s.getShift().isActive())
                                    .isPresent()))
                    .ifPresent(u -> {
                        var auth = new UsernamePasswordAuthenticationToken(
                                u, null, List.of(new SimpleGrantedAuthority("ROLE_" + u.getRole().name())));
                        SecurityContextHolder.getContext().setAuthentication(auth);
                    }));
        }
        // Visualizador: puede ver todo, pero no modificar nada
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AppUser u && u.getRole() == com.hostaldeluxe.api.domain.Role.VIEWER
                && !List.of("GET", "HEAD", "OPTIONS").contains(req.getMethod()) && !req.getRequestURI().startsWith("/api/auth/")) {
            res.setStatus(HttpServletResponse.SC_FORBIDDEN);
            res.setContentType("application/json;charset=UTF-8");
            res.getWriter().write("{\"message\":\"Tu usuario es solo de visualización: no puede modificar datos.\"}");
            return;
        }
        chain.doFilter(req, res);
    }
}
