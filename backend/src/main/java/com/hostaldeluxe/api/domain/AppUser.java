package com.hostaldeluxe.api.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "app_users")
@Getter
@Setter
@NoArgsConstructor
public class AppUser {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(unique = true, nullable = false)
    private String email;

    @Column(nullable = false)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Role role;

    @ManyToOne
    @JoinColumn(name = "shift_id")
    private Shift shift;

    private boolean active = true;

    /** Eliminado: ya no puede ingresar ni aparece en el personal, pero sus registros se conservan. */
    private Instant deletedAt;

    /** Correo que tenía antes de eliminarlo (el correo se libera para poder crearlo de nuevo). */
    private String deletedEmail;

    private Instant createdAt = Instant.now();
}
