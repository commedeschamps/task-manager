package com.example.taskmanager.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import com.example.taskmanager.client.context.GeocodingClient;
import com.example.taskmanager.client.context.OpenMeteoGeocodingResponse;
import com.example.taskmanager.dto.context.GeocodeContextResponse;
import com.example.taskmanager.service.context.GeocodingContextService;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class GeocodingContextServiceTest {

    @Mock
    private GeocodingClient geocodingClient;

    private GeocodingContextService service;

    @BeforeEach
    void setUp() {
        service = new GeocodingContextService(geocodingClient);
    }

    @Test
    void returnsEmptyAvailableResultWhenCityIsNotFound() {
        when(geocodingClient.search("Nowhere"))
                .thenReturn(new OpenMeteoGeocodingResponse(List.of()));

        GeocodeContextResponse response = service.search("Nowhere");

        assertThat(response.available()).isTrue();
        assertThat(response.results()).isEmpty();
    }

    @Test
    void returnsUnavailableWhenExternalApiFails() {
        when(geocodingClient.search("Almaty")).thenThrow(new RuntimeException("remote failure"));

        GeocodeContextResponse response = service.search("Almaty");

        assertThat(response.available()).isFalse();
        assertThat(response.results()).isEmpty();
    }

    @Test
    void mapsValidCitiesAndSkipsIncompleteRows() {
        when(geocodingClient.search("Almaty")).thenReturn(new OpenMeteoGeocodingResponse(List.of(
                new OpenMeteoGeocodingResponse.Result("Алматы", "Казахстан", 43.2389, 76.8897),
                new OpenMeteoGeocodingResponse.Result("Broken", null, null, null)
        )));

        GeocodeContextResponse response = service.search(" Almaty ");

        assertThat(response.available()).isTrue();
        assertThat(response.results()).containsExactly(
                new GeocodeContextResponse.City("Алматы", "Казахстан", 43.2389, 76.8897));
    }
}
