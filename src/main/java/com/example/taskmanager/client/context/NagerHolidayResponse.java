package com.example.taskmanager.client.context;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.time.LocalDate;

@JsonIgnoreProperties(ignoreUnknown = true)
public record NagerHolidayResponse(LocalDate date, String localName, String name) {
}
