package com.example.taskmanager.service.context;

import com.example.taskmanager.client.context.HolidayClient;
import com.example.taskmanager.client.context.NagerHolidayResponse;
import com.example.taskmanager.dto.context.HolidayContextResponse;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
@Slf4j
public class HolidayContextService {

    private final HolidayClient holidayClient;
    private final ConcurrentMap<CacheKey, HolidayContextResponse> cache = new ConcurrentHashMap<>();

    public HolidayContextResponse getHolidays(String requestedCountry, int year) {
        String country = requestedCountry.toUpperCase(Locale.ROOT);
        CacheKey key = new CacheKey(country, year);

        try {
            return cache.computeIfAbsent(key, ignored -> load(country, year));
        } catch (RuntimeException exception) {
            log.warn("Nager.Date failed: {} {}", exception.getClass().getSimpleName(), exception.getMessage());
            return HolidayContextResponse.unavailable(country, year);
        }
    }

    private HolidayContextResponse load(String country, int year) {
        List<HolidayContextResponse.Holiday> holidays = holidayClient.fetch(country, year).stream()
                .filter(item -> item != null && item.date() != null)
                .map(this::toHoliday)
                .sorted((first, second) -> first.date().compareTo(second.date()))
                .toList();
        return new HolidayContextResponse(country, year, true, holidays);
    }

    private HolidayContextResponse.Holiday toHoliday(NagerHolidayResponse holiday) {
        String localName = holiday.localName() == null || holiday.localName().isBlank()
                ? holiday.name()
                : holiday.localName();
        String name = holiday.name() == null || holiday.name().isBlank() ? localName : holiday.name();
        return new HolidayContextResponse.Holiday(holiday.date(), localName, name);
    }

    private record CacheKey(String country, int year) {
    }
}
