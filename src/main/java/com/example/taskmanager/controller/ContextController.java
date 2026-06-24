package com.example.taskmanager.controller;

import com.example.taskmanager.dto.context.HolidayContextResponse;
import com.example.taskmanager.dto.context.GeocodeContextResponse;
import com.example.taskmanager.dto.context.WeatherContextResponse;
import com.example.taskmanager.service.context.GeocodingContextService;
import com.example.taskmanager.service.context.HolidayContextService;
import com.example.taskmanager.service.context.WeatherContextService;
import com.example.taskmanager.exception.InvalidContextRequestException;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.validation.annotation.Validated;

@RestController
@RequestMapping({"/api/context", "/context"})
@RequiredArgsConstructor
@Validated
public class ContextController {

    private final WeatherContextService weatherContextService;
    private final HolidayContextService holidayContextService;
    private final GeocodingContextService geocodingContextService;

    @GetMapping("/weather")
    public WeatherContextResponse weather(
            @RequestParam @DecimalMin("-90.0") @DecimalMax("90.0") double lat,
            @RequestParam @DecimalMin("-180.0") @DecimalMax("180.0") double lon
    ) {
        if (!Double.isFinite(lat) || lat < -90 || lat > 90) {
            throw new InvalidContextRequestException("latitude must be between -90 and 90");
        }
        if (!Double.isFinite(lon) || lon < -180 || lon > 180) {
            throw new InvalidContextRequestException("longitude must be between -180 and 180");
        }
        return weatherContextService.getWeather(lat, lon);
    }

    @GetMapping("/geocode")
    public GeocodeContextResponse geocode(
            @RequestParam @NotBlank(message = "query must not be blank")
            @Size(max = 100, message = "query must contain at most 100 characters") String q
    ) {
        if (q == null || q.isBlank()) {
            throw new InvalidContextRequestException("query must not be blank");
        }
        return geocodingContextService.search(q);
    }

    @GetMapping("/holidays")
    public HolidayContextResponse holidays(
            @RequestParam @Pattern(regexp = "(?i)^[a-z]{2}$", message = "must be an ISO alpha-2 country code") String country,
            @RequestParam @Min(1970) @Max(2100) int year
    ) {
        return holidayContextService.getHolidays(country, year);
    }
}
