package com.example.taskmanager.controller;

import com.example.taskmanager.dto.context.HolidayContextResponse;
import com.example.taskmanager.dto.context.WeatherContextResponse;
import com.example.taskmanager.service.context.HolidayContextService;
import com.example.taskmanager.service.context.WeatherContextService;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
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

    @GetMapping("/weather")
    public WeatherContextResponse weather(
            @RequestParam @DecimalMin("-90.0") @DecimalMax("90.0") double lat,
            @RequestParam @DecimalMin("-180.0") @DecimalMax("180.0") double lon
    ) {
        return weatherContextService.getWeather(lat, lon);
    }

    @GetMapping("/holidays")
    public HolidayContextResponse holidays(
            @RequestParam @Pattern(regexp = "(?i)^[a-z]{2}$", message = "must be an ISO alpha-2 country code") String country,
            @RequestParam @Min(1970) @Max(2100) int year
    ) {
        return holidayContextService.getHolidays(country, year);
    }
}
