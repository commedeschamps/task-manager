package com.example.taskmanager.client.context;

import java.util.List;

public interface HolidayClient {

    List<NagerHolidayResponse> fetch(String country, int year);
}
