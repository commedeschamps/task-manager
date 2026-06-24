package com.example.taskmanager.service.context;

import com.example.taskmanager.client.context.GeocodingClient;
import com.example.taskmanager.client.context.OpenMeteoGeocodingResponse;
import com.example.taskmanager.dto.context.GeocodeContextResponse;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
@Slf4j
public class GeocodingContextService {

    private final GeocodingClient geocodingClient;

    public GeocodeContextResponse search(String query) {
        try {
            OpenMeteoGeocodingResponse response = geocodingClient.search(query.trim());
            if (response == null || response.results() == null) {
                return new GeocodeContextResponse(true, List.of());
            }

            List<GeocodeContextResponse.City> cities = response.results().stream()
                    .filter(result -> result.name() != null && result.country() != null
                            && result.latitude() != null && result.longitude() != null)
                    .map(result -> new GeocodeContextResponse.City(
                            result.name(), result.country(), result.latitude(), result.longitude()))
                    .toList();
            return new GeocodeContextResponse(true, cities);
        } catch (RuntimeException exception) {
            log.warn("Open-Meteo geocoding request failed: {}", exception.getClass().getSimpleName());
            return GeocodeContextResponse.unavailable();
        }
    }
}
