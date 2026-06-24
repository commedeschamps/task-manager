package com.example.taskmanager.client.context;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class OpenMeteoGeocodingClient implements GeocodingClient {

    private final RestClient restClient;

    public OpenMeteoGeocodingClient(
            @Qualifier("openMeteoGeocodingRestClient") RestClient restClient
    ) {
        this.restClient = restClient;
    }

    @Override
    public OpenMeteoGeocodingResponse search(String query) {
        return restClient.get()
                .uri(uriBuilder -> uriBuilder
                        .path("/v1/search")
                        .queryParam("name", query)
                        .queryParam("count", 5)
                        .queryParam("language", "ru")
                        .queryParam("format", "json")
                        .build())
                .retrieve()
                .body(OpenMeteoGeocodingResponse.class);
    }
}
