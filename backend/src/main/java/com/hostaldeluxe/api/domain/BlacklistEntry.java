package com.hostaldeluxe.api.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "blacklist")
@Getter
@Setter
@NoArgsConstructor
public class BlacklistEntry {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 8)
    private String dni;

    private String fullName;

    @Column(nullable = false)
    private String reason;

    private boolean active = true;

    @Column(name = "created_by")
    private Long createdBy;

    private Instant createdAt = Instant.now();
}
