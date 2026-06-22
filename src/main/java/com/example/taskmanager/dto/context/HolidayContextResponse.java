package com.example.taskmanager.dto.context;

import java.time.LocalDate;
import java.util.List;

public record HolidayContextResponse(
        String country,
        int year,
        boolean available,
        List<Holiday> holidays
) {
    public record Holiday(LocalDate date, String localName, String name) {
    }

    public static HolidayContextResponse unavailable(String country, int year) {
        return new HolidayContextResponse(country, year, false, List.of());
    }
}
