package com.example.taskmanager.client.context;

import java.util.Arrays;
import java.util.List;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class NagerDateHolidayClient implements HolidayClient {

    private final RestClient restClient;

    public NagerDateHolidayClient(@Qualifier("nagerDateRestClient") RestClient restClient) {
        this.restClient = restClient;
    }

    @Override
    public List<NagerHolidayResponse> fetch(String country, int year) {
        NagerHolidayResponse[] response = restClient.get()
                .uri("/api/v3/PublicHolidays/{year}/{country}", year, country)
                .retrieve()
                .body(NagerHolidayResponse[].class);
        return response == null ? List.of() : Arrays.asList(response);
    }
}
