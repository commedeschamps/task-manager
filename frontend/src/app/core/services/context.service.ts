import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, retry, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { GeocodeContext, HolidayContext, WeatherContext } from '../models/context.model';

@Injectable({ providedIn: 'root' })
export class ContextService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = environment.contextBaseUrl;

  getWeather(latitude: number, longitude: number): Observable<WeatherContext> {
    const params = new HttpParams()
      .set('lat', latitude)
      .set('lon', longitude);
    return this.http.get<WeatherContext>(`${this.apiBaseUrl}/weather`, { params }).pipe(
      timeout(5000),
      retry({ count: 1, delay: 500 })
    );
  }

  getHolidays(country: string, year: number): Observable<HolidayContext> {
    const params = new HttpParams()
      .set('country', country)
      .set('year', year);
    return this.http.get<HolidayContext>(`${this.apiBaseUrl}/holidays`, { params }).pipe(
      timeout(5000),
      retry({ count: 1, delay: 500 })
    );
  }

  geocode(query: string): Observable<GeocodeContext> {
    const params = new HttpParams().set('q', query);
    return this.http.get<GeocodeContext>(`${this.apiBaseUrl}/geocode`, { params }).pipe(
      timeout(5000)
    );
  }
}
