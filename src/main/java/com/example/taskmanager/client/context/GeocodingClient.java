package com.example.taskmanager.client.context;

public interface GeocodingClient {
    OpenMeteoGeocodingResponse search(String query);
}
