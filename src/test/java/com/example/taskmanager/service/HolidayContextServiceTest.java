package com.example.taskmanager.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.taskmanager.client.context.HolidayClient;
import com.example.taskmanager.client.context.NagerHolidayResponse;
import com.example.taskmanager.dto.context.HolidayContextResponse;
import com.example.taskmanager.service.context.HolidayContextService;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class HolidayContextServiceTest {

    @Mock
    private HolidayClient holidayClient;

    private HolidayContextService holidayContextService;

    @BeforeEach
    void setUp() {
        holidayContextService = new HolidayContextService(holidayClient);
    }

    @Test
    void mapsSortsAndCachesSuccessfulResponse() {
        when(holidayClient.fetch("KZ", 2026)).thenReturn(List.of(
                new NagerHolidayResponse(LocalDate.of(2026, 12, 16), "Тәуелсіздік күні", "Independence Day"),
                new NagerHolidayResponse(LocalDate.of(2026, 1, 1), "Жаңа жыл", "New Year's Day")
        ));

        HolidayContextResponse first = holidayContextService.getHolidays("kz", 2026);
        HolidayContextResponse second = holidayContextService.getHolidays("KZ", 2026);

        assertThat(first.available()).isTrue();
        assertThat(first.country()).isEqualTo("KZ");
        assertThat(first.holidays()).extracting(HolidayContextResponse.Holiday::date)
                .containsExactly(LocalDate.of(2026, 1, 1), LocalDate.of(2026, 12, 16));
        assertThat(second).isSameAs(first);
        verify(holidayClient, times(1)).fetch("KZ", 2026);
    }

    @Test
    void returnsAvailableFalseAndDoesNotCacheFailure() {
        when(holidayClient.fetch("KZ", 2026)).thenThrow(new RuntimeException("remote failure"));

        HolidayContextResponse first = holidayContextService.getHolidays("KZ", 2026);
        HolidayContextResponse second = holidayContextService.getHolidays("KZ", 2026);

        assertThat(first.available()).isFalse();
        assertThat(first.holidays()).isEmpty();
        assertThat(second.available()).isFalse();
        verify(holidayClient, times(2)).fetch("KZ", 2026);
    }

    @Test
    void returnsAvailableTrueWhenProviderHasNoHolidays() {
        when(holidayClient.fetch("KZ", 2026)).thenReturn(List.of());

        HolidayContextResponse response = holidayContextService.getHolidays("KZ", 2026);

        assertThat(response.available()).isTrue();
        assertThat(response.holidays()).isEmpty();
    }
}
