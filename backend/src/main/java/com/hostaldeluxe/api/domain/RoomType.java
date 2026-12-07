package com.hostaldeluxe.api.domain;

import com.fasterxml.jackson.annotation.JsonManagedReference;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "room_types")
@Getter
@Setter
@NoArgsConstructor
public class RoomType {
    public enum BillingMode { HOURLY, NIGHT }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String name;

    private boolean active = true;

    @JsonManagedReference
    @OneToMany(mappedBy = "roomType", fetch = FetchType.EAGER)
    @OrderBy("mode ASC, price ASC")
    private List<RoomRate> rates = new ArrayList<>();
}
