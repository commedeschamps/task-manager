import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

const LOCATION_STORAGE_KEY = 'task-manager:weather-location';

export type SavedLocationSource = 'browser' | 'city';

export interface SavedLocation {
  latitude: number;
  longitude: number;
  label: string;
  source: SavedLocationSource;
}

export type LocationErrorCode = 'permissionDenied' | 'positionUnavailable' | 'timeout' | 'unsupported';

export class LocationRequestError extends Error {
  constructor(readonly code: LocationErrorCode) {
    super(code);
  }
}

@Injectable({ providedIn: 'root' })
export class LocationService {
  getCurrentPosition(): Observable<GeolocationCoordinates> {
    return new Observable((subscriber) => {
      if (!navigator.geolocation) {
        subscriber.error(new LocationRequestError('unsupported'));
        return;
      }

      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          subscriber.next(coords);
          subscriber.complete();
        },
        (error) => subscriber.error(new LocationRequestError(this.errorCode(error.code))),
        {
          enableHighAccuracy: false,
          timeout: 7000,
          maximumAge: 10 * 60 * 1000
        }
      );
    });
  }

  getSavedLocation(): SavedLocation | null {
    const raw = sessionStorage.getItem(LOCATION_STORAGE_KEY);
    if (!raw) return null;
    try {
      const value = JSON.parse(raw) as SavedLocation;
      if (!this.isValid(value)) throw new Error('Invalid saved location');
      return value;
    } catch {
      this.clearLocation();
      return null;
    }
  }

  saveLocation(location: SavedLocation): void {
    sessionStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(location));
  }

  clearLocation(): void {
    sessionStorage.removeItem(LOCATION_STORAGE_KEY);
  }

  private errorCode(code: number): LocationErrorCode {
    if (code === 1) return 'permissionDenied';
    if (code === 2) return 'positionUnavailable';
    return 'timeout';
  }

  private isValid(location: SavedLocation): boolean {
    return Number.isFinite(location?.latitude)
      && location.latitude >= -90 && location.latitude <= 90
      && Number.isFinite(location.longitude)
      && location.longitude >= -180 && location.longitude <= 180
      && typeof location.label === 'string'
      && (location.source === 'browser' || location.source === 'city');
  }
}
