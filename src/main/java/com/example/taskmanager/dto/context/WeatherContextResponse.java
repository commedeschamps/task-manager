package com.example.taskmanager.dto.context;

public record WeatherContextResponse(
        Double temperature,
        String condition,
        Integer precipitationProbability,
        Double windSpeed,
        String summary,
        String source,
        boolean available
) {
    public static WeatherContextResponse unavailable() {
        return new WeatherContextResponse(
                null,
                null,
                null,
                null,
                "Погода временно недоступна",
                "open-meteo",
                false
        );
    }
}
