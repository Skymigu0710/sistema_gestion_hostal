package com.hostaldeluxe.api.config;

import com.hostaldeluxe.api.domain.AppUser;
import com.hostaldeluxe.api.domain.Role;
import com.hostaldeluxe.api.repo.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/** Crea el primer administrador a partir de ADMIN_EMAIL si no existe. */
@Component
public class DataInit implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(DataInit.class);
    private final AppProperties props;
    private final UserRepository users;

    public DataInit(AppProperties props, UserRepository users) {
        this.props = props;
        this.users = users;
    }

    @Override
    public void run(ApplicationArguments args) {
        String email = props.adminEmail();
        if (email == null || email.isBlank()) {
            return;
        }
        if (users.findByEmailIgnoreCase(email).isEmpty()) {
            AppUser admin = new AppUser();
            admin.setEmail(email.trim().toLowerCase());
            admin.setName("Administrador");
            admin.setRole(Role.ADMIN);
            users.save(admin);
            log.info("Administrador inicial creado: {}", admin.getEmail());
        }
    }
}
