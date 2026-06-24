export type WeatherCondition = 'CLEAR' | 'CLOUDY' | 'FOG' | 'RAIN' | 'SNOW' | 'THUNDERSTORM';

export interface WeatherContext {
  temperature: number | null;
  condition: WeatherCondition | null;
  precipitationProbability: number | null;
  windSpeed: number | null;
  summary: string;
  source: 'open-meteo';
  available: boolean;
}

export interface GeocodeResult {
  name: string;
  country: string;
  latitude: number;
  longitude: number;
}

export interface GeocodeContext {
  available: boolean;
  results: GeocodeResult[];
}

export interface Holiday {
  date: string;
  localName: string;
  name: string;
}

export interface HolidayContext {
  country: string;
  year: number;
  available: boolean;
  holidays: Holiday[];
}
