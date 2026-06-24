package com.example.taskmanager.config;

import java.io.IOException;
import java.net.http.HttpClient;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.client.RestClient;

@Configuration
public class ExternalApiConfig {

    private static final Logger log = LoggerFactory.getLogger(ExternalApiConfig.class);

    @Bean
    @Qualifier("openMeteoRestClient")
    RestClient openMeteoRestClient(
            @Value("${external-api.open-meteo.base-url}") String baseUrl,
            @Value("${external-api.timeout:3s}") Duration timeout
    ) {
        return restClient(baseUrl, timeout, "Open-Meteo");
    }

    @Bean
    @Qualifier("openMeteoGeocodingRestClient")
    RestClient openMeteoGeocodingRestClient(
            @Value("${external-api.open-meteo-geocoding.base-url}") String baseUrl,
            @Value("${external-api.timeout:3s}") Duration timeout
    ) {
        return restClient(baseUrl, timeout, "Open-Meteo Geocoding");
    }

    @Bean
    @Qualifier("nagerDateRestClient")
    RestClient nagerDateRestClient(
            @Value("${external-api.nager-date.base-url}") String baseUrl,
            @Value("${external-api.timeout:3s}") Duration timeout
    ) {
        return restClient(baseUrl, timeout, "Nager.Date");
    }

    private RestClient restClient(String baseUrl, Duration timeout, String provider) {
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(timeout)
                .build();
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(timeout);
        return RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .requestInterceptor((request, body, execution) -> {
                    log.debug("Calling {}", provider);
                    try {
                        var response = execution.execute(request, body);
                        log.debug("{} response status: {}", provider, response.getStatusCode().value());
                        return response;
                    } catch (IOException | RuntimeException exception) {
                        log.warn("{} request failed: {}", provider, exception.getClass().getSimpleName());
                        throw exception;
                    }
                })
                .build();
    }
}
