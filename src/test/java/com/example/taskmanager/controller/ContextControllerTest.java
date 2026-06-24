package com.example.taskmanager.controller;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.taskmanager.dto.context.HolidayContextResponse;
import com.example.taskmanager.dto.context.GeocodeContextResponse;
import com.example.taskmanager.dto.context.WeatherContextResponse;
import com.example.taskmanager.exception.GlobalExceptionHandler;
import com.example.taskmanager.service.context.HolidayContextService;
import com.example.taskmanager.service.context.GeocodingContextService;
import com.example.taskmanager.service.context.WeatherContextService;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.validation.beanvalidation.LocalValidatorFactoryBean;

@ExtendWith(MockitoExtension.class)
class ContextControllerTest {

    @Mock
    private WeatherContextService weatherContextService;

    @Mock
    private HolidayContextService holidayContextService;

    @Mock
    private GeocodingContextService geocodingContextService;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        LocalValidatorFactoryBean validator = new LocalValidatorFactoryBean();
        validator.afterPropertiesSet();
        mockMvc = MockMvcBuilders.standaloneSetup(
                        new ContextController(weatherContextService, holidayContextService, geocodingContextService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setValidator(validator)
                .build();
    }

    @Test
    void exposesWeatherOnApiAndCompatibilityAliases() throws Exception {
        WeatherContextResponse response = new WeatherContextResponse(28.0, "CLEAR", 10, 4.2,
                "Ясно, осадки маловероятны", "open-meteo", true);
        when(weatherContextService.getWeather(43.2389, 76.8897)).thenReturn(response);

        mockMvc.perform(get("/api/context/weather").param("lat", "43.2389").param("lon", "76.8897"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(true))
                .andExpect(jsonPath("$.condition").value("CLEAR"));

        mockMvc.perform(get("/context/weather").param("lat", "43.2389").param("lon", "76.8897"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.source").value("open-meteo"));
    }

    @Test
    void exposesHolidayFallbackAsSuccessfulResponse() throws Exception {
        when(holidayContextService.getHolidays("KZ", 2026))
                .thenReturn(HolidayContextResponse.unavailable("KZ", 2026));

        mockMvc.perform(get("/api/context/holidays").param("country", "KZ").param("year", "2026"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.country").value("KZ"))
                .andExpect(jsonPath("$.available").value(false))
                .andExpect(jsonPath("$.holidays").isEmpty());
    }

    @Test
    void rejectsMissingAndInvalidWeatherCoordinates() throws Exception {
        mockMvc.perform(get("/api/context/weather").param("lon", "76.8897"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/context/weather").param("lat", "91").param("lon", "181"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void rejectsBlankGeocodeQuery() throws Exception {
        mockMvc.perform(get("/api/context/geocode").param("q", "   "))
                .andExpect(status().isBadRequest());
    }

    @Test
    void exposesEmptyGeocodeResults() throws Exception {
        when(geocodingContextService.search("Nowhere"))
                .thenReturn(new GeocodeContextResponse(true, List.of()));

        mockMvc.perform(get("/api/context/geocode").param("q", "Nowhere"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(true))
                .andExpect(jsonPath("$.results").isEmpty());
    }

}
