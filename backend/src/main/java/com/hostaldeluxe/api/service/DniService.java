package com.hostaldeluxe.api.service;

import com.hostaldeluxe.api.config.AppProperties;
import com.hostaldeluxe.api.domain.BlacklistEntry;
import com.hostaldeluxe.api.domain.Customer;
import com.hostaldeluxe.api.repo.BlacklistRepository;
import com.hostaldeluxe.api.repo.CustomerRepository;
import com.hostaldeluxe.api.web.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;
import java.util.Optional;

@Service
public class DniService {
    private static final Logger log = LoggerFactory.getLogger(DniService.class);

    /** lookupConfigured=false indica que falta el token del servicio de consulta de DNI. */
    public record Lookup(String dni, String fullName, boolean found, String source,
                         boolean blacklisted, String blacklistReason, boolean lookupConfigured) {}

    private final CustomerRepository customers;
    private final BlacklistRepository blacklist;
    private final AppProperties props;
    private final RestClient http = RestClient.create();

    public DniService(CustomerRepository customers, BlacklistRepository blacklist, AppProperties props) {
        this.customers = customers;
        this.blacklist = blacklist;
        this.props = props;
    }

    public static void validate(String dni) {
        if (dni == null || !dni.matches("\\d{8}")) {
            throw ApiException.badRequest("El DNI debe tener 8 dígitos");
        }
    }

    public Lookup lookup(String dni) {
        validate(dni);
        List<BlacklistEntry> bl = blacklist.findByDniAndActiveTrue(dni);
        boolean blacklisted = !bl.isEmpty();
        String reason = blacklisted ? bl.get(0).getReason() : null;

        Optional<Customer> local = customers.findByDni(dni);
        if (local.isPresent()) {
            return new Lookup(dni, local.get().getFullName(), true, "local", blacklisted, reason, configured());
        }
        Optional<String> remote = fetchRemote(dni);
        if (remote.isPresent()) {
            Customer c = new Customer();
            c.setDni(dni);
            c.setFullName(remote.get());
            customers.save(c);
            return new Lookup(dni, remote.get(), true, "api", blacklisted, reason, configured());
        }
        String name = blacklisted ? bl.get(0).getFullName() : null;
        return new Lookup(dni, name, false, "none", blacklisted, reason, configured());
    }

    private boolean configured() {
        return props.dni().token() != null && !props.dni().token().isBlank();
    }

    /** Consulta el servicio externo de DNI (apiperu.dev por defecto). Requiere DNI_API_TOKEN. */
    @SuppressWarnings("unchecked")
    private Optional<String> fetchRemote(String dni) {
        String token = props.dni().token();
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }
        try {
            Map<String, Object> res = http.post()
                    .uri(props.dni().url())
                    .header("Authorization", "Bearer " + token)
                    .header("Accept", "application/json")
                    .body(Map.of("dni", dni))
                    .retrieve()
                    .body(Map.class);
            if (res != null && Boolean.TRUE.equals(res.get("success")) && res.get("data") instanceof Map<?, ?> data) {
                Object name = data.get("nombre_completo");
                if (name != null && !name.toString().isBlank()) {
                    return Optional.of(name.toString().trim());
                }
            }
        } catch (Exception e) {
            log.warn("Falló la consulta de DNI: {}", e.getMessage());
        }
        return Optional.empty();
    }
}
