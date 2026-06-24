package com.example.taskmanager.dto.context;

import java.util.List;

public record GeocodeContextResponse(boolean available, List<City> results) {
    public record City(String name, String country, double latitude, double longitude) {}

    public static GeocodeContextResponse unavailable() {
        return new GeocodeContextResponse(false, List.of());
    }
}
