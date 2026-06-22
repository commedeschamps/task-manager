package com.example.taskmanager.client.context;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

@JsonIgnoreProperties(ignoreUnknown = true)
public record OpenMeteoResponse(CurrentWeather current) {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record CurrentWeather(
            @JsonProperty("temperature_2m") Double temperature,
            @JsonProperty("weather_code") Integer weatherCode,
            @JsonProperty("precipitation_probability") Integer precipitationProbability,
            @JsonProperty("wind_speed_10m") Double windSpeed
    ) {
    }
}
