package com.example.taskmanager.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import com.example.taskmanager.client.context.OpenMeteoResponse;
import com.example.taskmanager.client.context.WeatherClient;
import com.example.taskmanager.dto.context.WeatherContextResponse;
import com.example.taskmanager.service.context.WeatherContextService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class WeatherContextServiceTest {

    @Mock
    private WeatherClient weatherClient;

    @InjectMocks
    private WeatherContextService weatherContextService;

    @Test
    void mapsOpenMeteoPayloadToStableResponse() {
        when(weatherClient.fetch(43.2389, 76.8897)).thenReturn(new OpenMeteoResponse(
                new OpenMeteoResponse.CurrentWeather(28.2, 0, 10, 4.2)
        ));

        WeatherContextResponse response = weatherContextService.getWeather(43.2389, 76.8897);

        assertThat(response.available()).isTrue();
        assertThat(response.temperature()).isEqualTo(28.2);
        assertThat(response.condition()).isEqualTo("CLEAR");
        assertThat(response.precipitationProbability()).isEqualTo(10);
        assertThat(response.windSpeed()).isEqualTo(4.2);
        assertThat(response.summary()).isEqualTo("Ясно, осадки маловероятны");
        assertThat(response.source()).isEqualTo("open-meteo");
    }

    @Test
    void describesBadWeatherWithoutExposingProviderDetails() {
        when(weatherClient.fetch(43.2389, 76.8897)).thenReturn(new OpenMeteoResponse(
                new OpenMeteoResponse.CurrentWeather(7.0, 63, 80, 3.1)
        ));

        WeatherContextResponse response = weatherContextService.getWeather(43.2389, 76.8897);

        assertThat(response.available()).isTrue();
        assertThat(response.condition()).isEqualTo("RAIN");
        assertThat(response.summary()).isEqualTo("Ожидается дождь, возможны осадки");
    }

    @Test
    void returnsAvailableFalseWhenProviderFails() {
        when(weatherClient.fetch(43.2389, 76.8897)).thenThrow(new RuntimeException("provider stack details"));

        WeatherContextResponse response = weatherContextService.getWeather(43.2389, 76.8897);

        assertThat(response.available()).isFalse();
        assertThat(response.summary()).isEqualTo("Погода временно недоступна");
        assertThat(response.temperature()).isNull();
    }

    @Test
    void returnsAvailableFalseForIncompletePayload() {
        when(weatherClient.fetch(43.2389, 76.8897)).thenReturn(new OpenMeteoResponse(null));

        assertThat(weatherContextService.getWeather(43.2389, 76.8897).available()).isFalse();
    }
}
