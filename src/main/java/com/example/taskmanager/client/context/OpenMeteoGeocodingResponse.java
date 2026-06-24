package com.example.taskmanager.client.context;

import java.util.List;

public record OpenMeteoGeocodingResponse(List<Result> results) {
    public record Result(String name, String country, Double latitude, Double longitude) {}
}
