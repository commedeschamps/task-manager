package com.example.taskmanager.client.context;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class OpenMeteoWeatherClient implements WeatherClient {

    private final RestClient restClient;

    public OpenMeteoWeatherClient(@Qualifier("openMeteoRestClient") RestClient restClient) {
        this.restClient = restClient;
    }

    @Override
    public OpenMeteoResponse fetch(double latitude, double longitude) {
        return restClient.get()
                .uri(uriBuilder -> uriBuilder
                        .path("/v1/forecast")
                        .queryParam("latitude", latitude)
                        .queryParam("longitude", longitude)
                        .queryParam("current", "temperature_2m,weather_code,precipitation_probability,wind_speed_10m")
                        .queryParam("wind_speed_unit", "ms")
                        .queryParam("timezone", "auto")
                        .build())
                .retrieve()
                .body(OpenMeteoResponse.class);
    }
}
