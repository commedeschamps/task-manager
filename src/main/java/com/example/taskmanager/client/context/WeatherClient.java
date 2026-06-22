package com.example.taskmanager.client.context;

public interface WeatherClient {

    OpenMeteoResponse fetch(double latitude, double longitude);
}
