package com.example.taskmanager.config;

import java.net.http.HttpClient;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

@Configuration
public class ExternalApiConfig {

    @Bean
    @Qualifier("openMeteoRestClient")
    RestClient openMeteoRestClient(
            @Value("${external-api.open-meteo.base-url}") String baseUrl,
            @Value("${external-api.timeout:3s}") Duration timeout
    ) {
        return restClient(baseUrl, timeout);
    }

    @Bean
    @Qualifier("nagerDateRestClient")
    RestClient nagerDateRestClient(
            @Value("${external-api.nager-date.base-url}") String baseUrl,
            @Value("${external-api.timeout:3s}") Duration timeout
    ) {
        return restClient(baseUrl, timeout);
    }

    private RestClient restClient(String baseUrl, Duration timeout) {
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(timeout)
                .build();
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(timeout);
        return RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .build();
    }
}
