package com.example.taskmanager.service.context;

import com.example.taskmanager.client.context.OpenMeteoResponse;
import com.example.taskmanager.client.context.WeatherClient;
import com.example.taskmanager.dto.context.WeatherContextResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
@Slf4j
public class WeatherContextService {

    private final WeatherClient weatherClient;

    public WeatherContextResponse getWeather(double latitude, double longitude) {
        try {
            OpenMeteoResponse payload = weatherClient.fetch(latitude, longitude);
            if (payload == null || payload.current() == null
                    || payload.current().temperature() == null
                    || payload.current().weatherCode() == null) {
                return WeatherContextResponse.unavailable();
            }

            OpenMeteoResponse.CurrentWeather current = payload.current();
            String condition = condition(current.weatherCode());
            int precipitationProbability = current.precipitationProbability() == null
                    ? 0
                    : current.precipitationProbability();
            double windSpeed = current.windSpeed() == null ? 0.0 : current.windSpeed();

            return new WeatherContextResponse(
                    current.temperature(),
                    condition,
                    precipitationProbability,
                    windSpeed,
                    summary(condition, precipitationProbability, windSpeed),
                    "open-meteo",
                    true
            );
        } catch (RuntimeException exception) {
            log.warn("Open-Meteo failed: {} {}", exception.getClass().getSimpleName(), exception.getMessage());
            return WeatherContextResponse.unavailable();
        }
    }

    private String condition(int weatherCode) {
        if (weatherCode == 0) return "CLEAR";
        if (weatherCode <= 3) return "CLOUDY";
        if (weatherCode == 45 || weatherCode == 48) return "FOG";
        if (weatherCode >= 51 && weatherCode <= 67 || weatherCode >= 80 && weatherCode <= 82) return "RAIN";
        if (weatherCode >= 71 && weatherCode <= 77 || weatherCode == 85 || weatherCode == 86) return "SNOW";
        if (weatherCode >= 95) return "THUNDERSTORM";
        return "CLOUDY";
    }

    private String summary(String condition, int precipitationProbability, double windSpeed) {
        String weather = switch (condition) {
            case "CLEAR" -> "Ясно";
            case "CLOUDY" -> "Облачно";
            case "FOG" -> "Туман";
            case "RAIN" -> "Ожидается дождь";
            case "SNOW" -> "Ожидается снег";
            case "THUNDERSTORM" -> "Возможна гроза";
            default -> "Погода переменчива";
        };

        if (windSpeed >= 10) return weather + ", сильный ветер";
        if (precipitationProbability >= 50) return weather + ", возможны осадки";
        return weather + ", осадки маловероятны";
    }
}
