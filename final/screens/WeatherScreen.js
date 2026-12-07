
import React, { useEffect, useState } from 'react';

import {
  SafeAreaView,
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  StatusBar,
  StyleSheet,
  Animated,
  Easing,
  useWindowDimensions,
} from 'react-native';

// ======================================
// OPENWEATHER CONFIGURATION
// ======================================

const API_KEY = '47e5c3e705a90d89e50d8bb085d64be8';
const API_BASE = 'https://api.openweathermap.org';
const DEFAULT_CITY = 'Pristina';

// ======================================
// API HELPER
// ======================================

const fetchJSON = async (url) => {
  let response;

  try {
    response = await fetch(url);
  } catch (error) {
    throw new Error(
      'Could not connect to OpenWeatherMap. Check your internet connection.'
    );
  }

  let data;

  try {
    data = await response.json();
  } catch (error) {
    throw new Error('OpenWeatherMap returned an unreadable response.');
  }

  if (!response.ok) {
    const message = data?.message || 'Unknown API error';

    if (response.status === 401) {
      throw new Error('Invalid API key or API key not activated yet.');
    }

    if (response.status === 404) {
      throw new Error('City not found. Check the spelling and try again.');
    }

    if (response.status === 429) {
      throw new Error('OpenWeatherMap request limit reached. Try again later.');
    }

    throw new Error(`OpenWeatherMap error ${response.status}: ${message}`);
  }

  return data;
};

const getIcon = (iconCode) =>
  `https://openweathermap.org/img/wn/${iconCode}@2x.png`;

// ======================================
// FULL-SCREEN ANIMATED WEATHER BACKGROUND
// ======================================

const PARTICLE_LEFTS = [
  3, 8, 14, 20, 26, 32, 38, 44, 50, 56,
  62, 68, 74, 80, 86, 92, 97, 17, 47, 77,
];

const getWeatherEffectType = (condition) => {
  const id = Number(condition?.id || 801);

  if (id >= 200 && id < 300) return 'thunder';
  if (id >= 300 && id < 600) return 'rain';
  if (id >= 600 && id < 700) return 'snow';
  if (id >= 700 && id < 800) return 'fog';
  if (id === 800) return 'clear';
  if (id > 800 && id < 900) return 'clouds';

  return 'clouds';
};

const WeatherBackground = ({ condition, windSpeed = 0 }) => {
  const { width, height } = useWindowDimensions();

  const effectType = getWeatherEffectType(condition);
  const conditionId = Number(condition?.id || 801);
  const isWindy = windSpeed >= 5.5 || conditionId === 771;

  const particleValues = React.useRef(
    PARTICLE_LEFTS.map(() => new Animated.Value(0))
  ).current;

  const windValues = React.useRef(
    [0, 1, 2, 3, 4].map(() => new Animated.Value(0))
  ).current;

  const sunPulse = React.useRef(new Animated.Value(0)).current;
  const cloudDrift = React.useRef(new Animated.Value(0)).current;
  const fogDrift = React.useRef(new Animated.Value(0)).current;
  const lightningFlash = React.useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    const animations = [];

    const runLoop = (animation) => {
      const loop = Animated.loop(animation);
      loop.start();
      animations.push(loop);
    };

    const hasParticles = ['rain', 'snow', 'thunder'].includes(effectType);

    // RAIN / SNOW / THUNDER PARTICLES
    if (hasParticles) {
      particleValues.forEach((value, index) => {
        value.setValue(0);

        const isSnow = effectType === 'snow';

        const duration = isSnow
          ? 4200 + (index % 5) * 420
          : effectType === 'thunder'
            ? 950 + (index % 5) * 130
            : 1350 + (index % 5) * 150;

        runLoop(
          Animated.sequence([
            Animated.delay(index * (isSnow ? 180 : 85)),

            Animated.timing(value, {
              toValue: 1,
              duration,
              easing: Easing.linear,
              useNativeDriver: false,
            }),

            Animated.timing(value, {
              toValue: 0,
              duration: 1,
              useNativeDriver: false,
            }),
          ])
        );
      });
    }

    // SUN ANIMATION
    if (effectType === 'clear') {
      sunPulse.setValue(0);

      runLoop(
        Animated.sequence([
          Animated.timing(sunPulse, {
            toValue: 1,
            duration: 2600,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),

          Animated.timing(sunPulse, {
            toValue: 0,
            duration: 2600,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),
        ])
      );
    }

    // CLOUD ANIMATION
    if (effectType === 'clouds') {
      cloudDrift.setValue(0);

      runLoop(
        Animated.sequence([
          Animated.timing(cloudDrift, {
            toValue: 1,
            duration: 7200,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),

          Animated.timing(cloudDrift, {
            toValue: 0,
            duration: 7200,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),
        ])
      );
    }

    // FOG ANIMATION
    if (effectType === 'fog') {
      fogDrift.setValue(0);

      runLoop(
        Animated.sequence([
          Animated.timing(fogDrift, {
            toValue: 1,
            duration: 8500,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),

          Animated.timing(fogDrift, {
            toValue: 0,
            duration: 8500,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),
        ])
      );
    }

    // WIND ANIMATION
    if (isWindy) {
      windValues.forEach((value, index) => {
        value.setValue(0);

        runLoop(
          Animated.sequence([
            Animated.delay(index * 420),

            Animated.timing(value, {
              toValue: 1,
              duration: 2100 + index * 180,
              easing: Easing.inOut(Easing.ease),
              useNativeDriver: false,
            }),

            Animated.timing(value, {
              toValue: 0,
              duration: 1,
              useNativeDriver: false,
            }),
          ])
        );
      });
    }

    // LIGHTNING FLASH
    if (effectType === 'thunder') {
      lightningFlash.setValue(0);

      runLoop(
        Animated.sequence([
          Animated.delay(2200),

          Animated.timing(lightningFlash, {
            toValue: 0.24,
            duration: 65,
            useNativeDriver: false,
          }),

          Animated.timing(lightningFlash, {
            toValue: 0,
            duration: 180,
            useNativeDriver: false,
          }),

          Animated.delay(280),

          Animated.timing(lightningFlash, {
            toValue: 0.15,
            duration: 55,
            useNativeDriver: false,
          }),

          Animated.timing(lightningFlash, {
            toValue: 0,
            duration: 260,
            useNativeDriver: false,
          }),
        ])
      );
    }

    return () => animations.forEach((animation) => animation.stop());

  }, [
    effectType,
    isWindy,
    width,
    height,
    particleValues,
    windValues,
    sunPulse,
    cloudDrift,
    fogDrift,
    lightningFlash,
  ]);

  // ======================================
  // RAIN AND SNOW PARTICLES
  // ======================================

  const renderParticles = () => {
    if (!['rain', 'snow', 'thunder'].includes(effectType)) {
      return null;
    }

    return PARTICLE_LEFTS.map((left, index) => {
      const progress = particleValues[index];

      const translateY = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [-35, height + 45],
      });

      const translateX = progress.interpolate({
        inputRange: [0, 1],
        outputRange: [
          0,
          effectType === 'snow'
            ? index % 2 ? 34 : -28
            : -12,
        ],
      });

      const opacity = progress.interpolate({
        inputRange: [0, 0.12, 0.85, 1],
        outputRange: [0, 0.9, 0.72, 0],
      });

      // SNOW
      if (effectType === 'snow') {
        return (
          <Animated.Text
            key={`snow-${index}`}
            style={[
              styles.backgroundSnowflake,
              {
                left: `${left}%`,
                opacity,
                transform: [
                  { translateY },
                  { translateX },
                  {
                    rotate: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [
                        '0deg',
                        index % 2 ? '240deg' : '-240deg',
                      ],
                    }),
                  },
                ],
              },
            ]}
          >
            ❄
          </Animated.Text>
        );
      }

      // RAIN
      return (
        <Animated.View
          key={`rain-${index}`}
          style={[
            styles.backgroundRaindrop,
            {
              left: `${left}%`,
              height: effectType === 'thunder' ? 19 : 14,
              opacity,
              transform: [
                { translateY },
                { translateX },
                { rotate: '13deg' },
              ],
            },
          ]}
        />
      );
    });
  };

  // ======================================
  // WIND STREAKS
  // ======================================

  const renderWind = () => {
    if (!isWindy) return null;

    return windValues.map((value, index) => (
      <Animated.View
        key={`wind-${index}`}
        style={[
          styles.backgroundWindLine,
          {
            top: height * (0.15 + index * 0.13),
            width: 65 + (index % 3) * 28,

            opacity: value.interpolate({
              inputRange: [0, 0.15, 0.8, 1],
              outputRange: [0, 0.65, 0.42, 0],
            }),

            transform: [
              {
                translateX: value.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-130, width + 130],
                }),
              },
            ],
          },
        ]}
      />
    ));
  };

  // ======================================
  // BACKGROUND RENDER
  // ======================================

  return (
    <View pointerEvents="none" style={styles.weatherBackground}>

      {/* SUN */}
      {effectType === 'clear' && (
        <>
          <Animated.View
            style={[
              styles.backgroundSunGlow,
              {
                opacity: sunPulse.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.20, 0.42],
                }),

                transform: [
                  {
                    scale: sunPulse.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.86, 1.18],
                    }),
                  },
                ],
              },
            ]}
          />

          <View style={styles.backgroundSunCore} />
        </>
      )}

      {/* CLOUDS */}
      {effectType === 'clouds' && (
        <>
          <Animated.View
            style={[
              styles.backgroundCloud,
              styles.backgroundCloudOne,
              {
                transform: [
                  {
                    translateX: cloudDrift.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-25, 28],
                    }),
                  },
                ],
              },
            ]}
          >
            <View style={[styles.cloudPuff, styles.cloudPuffLarge]} />
            <View style={[styles.cloudPuff, styles.cloudPuffSmall]} />
            <View style={styles.cloudBase} />
          </Animated.View>

          <Animated.View
            style={[
              styles.backgroundCloud,
              styles.backgroundCloudTwo,
              {
                opacity: 0.45,
                transform: [
                  {
                    translateX: cloudDrift.interpolate({
                      inputRange: [0, 1],
                      outputRange: [24, -20],
                    }),
                  },
                ],
              },
            ]}
          >
            <View style={[styles.cloudPuff, styles.cloudPuffMedium]} />
            <View style={styles.cloudBase} />
          </Animated.View>
        </>
      )}

      {/* FOG */}
      {effectType === 'fog' &&
        [0, 1, 2, 3].map((index) => (
          <Animated.View
            key={`fog-${index}`}
            style={[
              styles.backgroundFogBand,
              {
                top: height * (0.2 + index * 0.16),
                opacity: 0.13 + index * 0.025,

                transform: [
                  {
                    translateX: fogDrift.interpolate({
                      inputRange: [0, 1],
                      outputRange: [
                        index % 2 ? width * 0.45 : -width * 0.45,
                        index % 2 ? -width * 0.45 : width * 0.45,
                      ],
                    }),
                  },
                ],
              },
            ]}
          />
        ))}

      {renderParticles()}
      {renderWind()}

      {/* LIGHTNING */}
      {effectType === 'thunder' && (
        <Animated.View
          style={[
            styles.backgroundLightning,
            { opacity: lightningFlash },
          ]}
        />
      )}

    </View>
  );
};

// ======================================
// DATE AND TIME HELPERS
// ======================================

const getLocalDateParts = (timestamp, timezoneOffset) => {
  const date = new Date((timestamp + timezoneOffset) * 1000);

  return {
    year: date.getUTCFullYear(),
    month: String(date.getUTCMonth() + 1).padStart(2, '0'),
    day: String(date.getUTCDate()).padStart(2, '0'),
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
  };
};

const getDateKey = (timestamp, timezoneOffset) => {
  const parts = getLocalDateParts(timestamp, timezoneOffset);

  return `${parts.year}-${parts.month}-${parts.day}`;
};

const formatHour = (timestamp, timezoneOffset) => {
  const parts = getLocalDateParts(timestamp, timezoneOffset);

  const hour = parts.hour % 12 || 12;
  const period = parts.hour >= 12 ? 'PM' : 'AM';

  return `${hour}:${String(parts.minute).padStart(2, '0')} ${period}`;
};

const formatLocalDateTime = (timestamp, timezoneOffset) => {
  const parts = getLocalDateParts(timestamp, timezoneOffset);

  const hour = parts.hour % 12 || 12;
  const period = parts.hour >= 12 ? 'PM' : 'AM';

  return `${parts.day}/${parts.month}/${parts.year} · ${hour}:${String(
    parts.minute
  ).padStart(2, '0')} ${period}`;
};

const getDayName = (dateKey, todayKey) => {
  if (dateKey === todayKey) return 'Today';

  const date = new Date(`${dateKey}T12:00:00Z`);

  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    timeZone: 'UTC',
  });
};

// ======================================
// DAILY FORECAST
// ======================================

const buildDailyForecast = (forecastList, timezoneOffset) => {
  const grouped = {};

  forecastList.forEach((item) => {
    const dateKey = getDateKey(item.dt, timezoneOffset);

    if (!grouped[dateKey]) {
      grouped[dateKey] = [];
    }

    grouped[dateKey].push(item);
  });

  return Object.entries(grouped)
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .slice(0, 5)
    .map(([date, items]) => {
      const middayItem = [...items].sort((a, b) => {
        const hourA = getLocalDateParts(a.dt, timezoneOffset).hour;
        const hourB = getLocalDateParts(b.dt, timezoneOffset).hour;

        return Math.abs(hourA - 12) - Math.abs(hourB - 12);
      })[0];

      const temperatures = items.map((item) => item.main.temp);

      return {
        date,

        day: {
          maxtemp_c: Math.max(...temperatures),
          mintemp_c: Math.min(...temperatures),

          condition: {
            text: middayItem.weather?.[0]?.description || 'Unknown',
            icon: middayItem.weather?.[0]?.icon || '01d',
          },
        },
      };
    });
};

// ======================================
// MAIN WEATHER SCREEN
// ======================================

const WeatherScreen = () => {
  const [cityInput, setCityInput] = useState(DEFAULT_CITY);
  const [weather, setWeather] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // LOAD WEATHER
  const loadWeather = async (city) => {
    const requestedCity = city.trim();

    if (!requestedCity) {
      setError('Please enter a city name.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      // City geocoding
      const geocodingUrl =
        `${API_BASE}/geo/1.0/direct?q=${encodeURIComponent(requestedCity)}` +
        `&limit=1&appid=${API_KEY}`;

      const locations = await fetchJSON(geocodingUrl);

      if (!Array.isArray(locations) || locations.length === 0) {
        throw new Error('City not found. Check the spelling and try again.');
      }

      const selectedLocation = locations[0];
      const { lat, lon } = selectedLocation;

      const coordinates =
        `lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`;

      // Current weather
      const currentUrl =
        `${API_BASE}/data/2.5/weather?${coordinates}` +
        `&units=metric&appid=${API_KEY}`;

      // Five-day forecast
      const forecastUrl =
        `${API_BASE}/data/2.5/forecast?${coordinates}` +
        `&units=metric&appid=${API_KEY}`;

      const [currentData, forecastData] = await Promise.all([
        fetchJSON(currentUrl),
        fetchJSON(forecastUrl),
      ]);

      const timezoneOffset =
        forecastData.city?.timezone ??
        currentData.timezone ??
        0;

      const forecastList = forecastData.list || [];

      const forecastDays = buildDailyForecast(
        forecastList,
        timezoneOffset
      );

      if (forecastDays.length === 0) {
        throw new Error('The forecast is currently unavailable for this city.');
      }

      setWeather({
        current: currentData,

        location: {
          name: selectedLocation.name || currentData.name || requestedCity,
          country: selectedLocation.country || currentData.sys?.country || '',
          state: selectedLocation.state || '',
          timezone: timezoneOffset,
        },

        forecast: {
          list: forecastList,
          days: forecastDays,
        },
      });

      setCityInput(
        selectedLocation.name || currentData.name || requestedCity
      );

    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // INITIAL WEATHER
  useEffect(() => {
    loadWeather(DEFAULT_CITY);
  }, []);

  // WEATHER VARIABLES
  const current = weather?.current;
  const location = weather?.location;

  const forecastDays = weather?.forecast?.days || [];
  const forecastList = weather?.forecast?.list || [];

  const timezoneOffset = location?.timezone || 0;

  const todayKey = current
    ? getDateKey(current.dt, timezoneOffset)
    : '';

  const hourlyForecast = forecastList.slice(0, 8);

  const searchCity = () => loadWeather(cityInput);

  const windKph = current
    ? Math.round(current.wind.speed * 3.6)
    : 0;

  const visibilityKm = current
    ? (current.visibility / 1000).toFixed(1)
    : '0';

  // ======================================
  // SCREEN UI
  // ======================================

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar
        barStyle="light-content"
        backgroundColor="#0B1220"
      />

      {/* FULL-SCREEN WEATHER ANIMATION */}
      <WeatherBackground
        condition={current?.weather?.[0]}
        windSpeed={current?.wind?.speed || 0}
      />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >

        {/* HEADER */}
        <View style={styles.header}>
          <View>
            <Text style={styles.logo}>ATMOS</Text>
            <Text style={styles.subtitle}>WEATHER FORECAST</Text>
          </View>

          <TouchableOpacity
            style={styles.refreshButton}
            onPress={() => loadWeather(location?.name || cityInput)}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.refreshIcon}>↻</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* CITY SEARCH */}
        <View style={styles.searchContainer}>
          <Text style={styles.searchIcon}>⌕</Text>

          <TextInput
            style={styles.searchInput}
            placeholder="Search for a city..."
            placeholderTextColor="#8490A5"
            value={cityInput}
            onChangeText={setCityInput}
            onSubmitEditing={searchCity}
            returnKeyType="search"
          />

          <TouchableOpacity
            style={styles.searchButton}
            onPress={searchCity}
            disabled={loading}
          >
            <Text style={styles.searchButtonText}>Search</Text>
          </TouchableOpacity>
        </View>

        {/* ERROR MESSAGE */}
        {!!error && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {/* LOADING */}
        {loading && !weather && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator
              size="large"
              color="#8EA8FF"
            />

            <Text style={styles.loadingText}>
              Getting the latest forecast...
            </Text>
          </View>
        )}

        {/* WEATHER CONTENT */}
        {weather && current && forecastDays.length > 0 && (
          <>

            {/* LOCATION */}
            <View style={styles.locationContainer}>
              <Text style={styles.locationName}>
                {location.name}
                {location.country ? `, ${location.country}` : ''}
              </Text>

              <Text style={styles.locationTime}>
                Local time: {formatLocalDateTime(current.dt, timezoneOffset)}
              </Text>
            </View>

            {/* MAIN WEATHER CARD */}
            <View style={styles.heroCard}>
              <View style={styles.heroTop}>
                <View style={styles.heroTextContainer}>
                  <Text style={styles.heroLabel}>
                    CURRENT WEATHER
                  </Text>

                  <Text style={styles.temperature}>
                    {Math.round(current.main.temp)}°
                  </Text>

                  <Text style={styles.condition}>
                    {current.weather?.[0]?.description || 'Unknown conditions'}
                  </Text>
                </View>

                <Image
                  source={{
                    uri: getIcon(current.weather?.[0]?.icon || '01d'),
                  }}
                  style={styles.mainWeatherIcon}
                />
              </View>

              <View style={styles.heroDivider} />

              <View style={styles.highLowContainer}>
                <Text style={styles.highLowText}>
                  Feels like {Math.round(current.main.feels_like)}°
                </Text>

                <Text style={styles.highLowText}>
                  H: {Math.round(forecastDays[0].day.maxtemp_c)}°
                </Text>

                <Text style={styles.highLowText}>
                  L: {Math.round(forecastDays[0].day.mintemp_c)}°
                </Text>
              </View>
            </View>

            {/* HOURLY FORECAST */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                Hourly forecast
              </Text>

              <Text style={styles.sectionSubtitle}>
                Forecast updates every 3 hours
              </Text>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.hourlyList}
              >
                {hourlyForecast.map((hour) => (
                  <View key={hour.dt} style={styles.hourCard}>
                    <Text style={styles.hourTime}>
                      {formatHour(hour.dt, timezoneOffset)}
                    </Text>

                    <Image
                      source={{
                        uri: getIcon(hour.weather?.[0]?.icon || '01d'),
                      }}
                      style={styles.hourIcon}
                    />

                    <Text style={styles.hourTemp}>
                      {Math.round(hour.main.temp)}°
                    </Text>

                    <Text style={styles.hourRain}>
                      {Math.round((hour.pop || 0) * 100)}% rain
                    </Text>
                  </View>
                ))}
              </ScrollView>
            </View>

            {/* FIVE-DAY FORECAST */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                5-day forecast
              </Text>

              <Text style={styles.sectionSubtitle}>
                Daily high and low temperatures
              </Text>

              <View style={styles.forecastCard}>
                {forecastDays.map((day, index) => (
                  <View key={day.date}>
                    <View style={styles.forecastRow}>
                      <View style={styles.forecastDayContainer}>
                        <Text style={styles.forecastDay}>
                          {getDayName(day.date, todayKey)}
                        </Text>

                        <Text style={styles.forecastDate}>
                          {day.date}
                        </Text>
                      </View>

                      <Image
                        source={{
                          uri: getIcon(day.day.condition.icon),
                        }}
                        style={styles.forecastIcon}
                      />

                      <View style={styles.forecastTemperature}>
                        <Text style={styles.forecastHigh}>
                          {Math.round(day.day.maxtemp_c)}°
                        </Text>

                        <Text style={styles.forecastLow}>
                          {Math.round(day.day.mintemp_c)}°
                        </Text>
                      </View>
                    </View>

                    {index !== forecastDays.length - 1 && (
                      <View style={styles.forecastDivider} />
                    )}
                  </View>
                ))}
              </View>
            </View>

            {/* WEATHER DETAILS */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                Weather details
              </Text>

              <Text style={styles.sectionSubtitle}>
                More information about current conditions
              </Text>

              <View style={styles.detailsGrid}>

                <View style={styles.detailCard}>
                  <Text style={styles.detailIcon}>💧</Text>
                  <Text style={styles.detailLabel}>Humidity</Text>
                  <Text style={styles.detailValue}>
                    {current.main.humidity}%
                  </Text>
                </View>

                <View style={styles.detailCard}>
                  <Text style={styles.detailIcon}>💨</Text>
                  <Text style={styles.detailLabel}>Wind speed</Text>
                  <Text style={styles.detailValue}>
                    {windKph} km/h
                  </Text>
                </View>

                <View style={styles.detailCard}>
                  <Text style={styles.detailIcon}>🌡️</Text>
                  <Text style={styles.detailLabel}>Feels like</Text>
                  <Text style={styles.detailValue}>
                    {Math.round(current.main.feels_like)}°C
                  </Text>
                </View>

                <View style={styles.detailCard}>
                  <Text style={styles.detailIcon}>🌡</Text>
                  <Text style={styles.detailLabel}>Pressure</Text>
                  <Text style={styles.detailValue}>
                    {current.main.pressure} hPa
                  </Text>
                </View>

                <View style={styles.detailCard}>
                  <Text style={styles.detailIcon}>👁️</Text>
                  <Text style={styles.detailLabel}>Visibility</Text>
                  <Text style={styles.detailValue}>
                    {visibilityKm} km
                  </Text>
                </View>

                <View style={styles.detailCard}>
                  <Text style={styles.detailIcon}>☁️</Text>
                  <Text style={styles.detailLabel}>Cloud cover</Text>
                  <Text style={styles.detailValue}>
                    {current.clouds.all}%
                  </Text>
                </View>

              </View>
            </View>

            {/* SUNRISE AND SUNSET */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                Sunrise & sunset
              </Text>

              <View style={styles.sunCard}>
                <View style={styles.sunItem}>
                  <Text style={styles.sunIcon}>🌅</Text>

                  <View>
                    <Text style={styles.sunLabel}>Sunrise</Text>

                    <Text style={styles.sunTime}>
                      {formatHour(current.sys.sunrise, timezoneOffset)}
                    </Text>
                  </View>
                </View>

                <View style={styles.sunDivider} />

                <View style={styles.sunItem}>
                  <Text style={styles.sunIcon}>🌇</Text>

                  <View>
                    <Text style={styles.sunLabel}>Sunset</Text>

                    <Text style={styles.sunTime}>
                      {formatHour(current.sys.sunset, timezoneOffset)}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

          </>
        )}

        {/* FOOTER */}
        <View style={styles.footer}>
          <Text style={styles.footerTitle}>ATMOS</Text>

          <Text style={styles.footerText}>
            Weather information powered by OpenWeatherMap
          </Text>

          {current && (
            <Text style={styles.footerText}>
              Last updated: {formatLocalDateTime(current.dt, timezoneOffset)}
            </Text>
          )}
        </View>

      </ScrollView>
    </SafeAreaView>
  );
};

// ======================================
// STYLES
// ======================================

const styles = StyleSheet.create({

  safeArea: {
    flex: 1,
    backgroundColor: '#0B1220',
    position: 'relative',
    overflow: 'hidden',
  },

  scrollView: {
    flex: 1,
    backgroundColor: 'transparent',
    zIndex: 1,
  },

  // BACKGROUND
  weatherBackground: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 0,
    overflow: 'hidden',
  },

  // SUN
  backgroundSunGlow: {
    position: 'absolute',
    width: 330,
    height: 330,
    borderRadius: 165,
    top: -105,
    right: -100,
    backgroundColor: 'rgba(255, 190, 92, 0.34)',
  },

  backgroundSunCore: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    top: 36,
    right: 20,
    backgroundColor: 'rgba(255, 215, 130, 0.055)',
    borderWidth: 1,
    borderColor: 'rgba(255, 226, 170, 0.10)',
  },

  // CLOUDS
  backgroundCloud: {
    position: 'absolute',
    width: 190,
    height: 90,
  },

  backgroundCloudOne: {
    top: 75,
    right: -45,
  },

  backgroundCloudTwo: {
    top: 270,
    left: -65,
    transform: [{ scale: 0.82 }],
  },

  cloudPuff: {
    position: 'absolute',
    borderRadius: 60,
    backgroundColor: 'rgba(190, 214, 244, 0.13)',
  },

  cloudPuffLarge: {
    width: 93,
    height: 75,
    top: 0,
    left: 50,
  },

  cloudPuffSmall: {
    width: 72,
    height: 62,
    top: 18,
    left: 105,
  },

  cloudPuffMedium: {
    width: 84,
    height: 67,
    top: 3,
    left: 66,
  },

  cloudBase: {
    position: 'absolute',
    top: 45,
    left: 35,
    width: 150,
    height: 38,
    borderRadius: 30,
    backgroundColor: 'rgba(190, 214, 244, 0.12)',
  },

  // FOG
  backgroundFogBand: {
    position: 'absolute',
    left: -60,
    width: 260,
    height: 30,
    borderRadius: 24,
    backgroundColor: 'rgba(224, 237, 249, 0.25)',
  },

  // RAIN
  backgroundRaindrop: {
    position: 'absolute',
    top: -30,
    width: 2,
    borderRadius: 2,
    backgroundColor: 'rgba(177, 216, 255, 0.78)',
  },

  // SNOW
  backgroundSnowflake: {
    position: 'absolute',
    top: -30,
    color: 'rgba(238, 248, 255, 0.92)',
    fontSize: 18,
    textShadowColor: 'rgba(185, 224, 255, 0.45)',
    textShadowRadius: 7,
  },

  // WIND
  backgroundWindLine: {
    position: 'absolute',
    left: 0,
    height: 2,
    borderRadius: 2,
    backgroundColor: 'rgba(216, 238, 255, 0.63)',
  },

  // LIGHTNING
  backgroundLightning: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(227, 239, 255, 0.72)',
  },

  // MAIN LAYOUT
  container: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 40,
  },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 25,
  },

  logo: {
    color: '#FFFFFF',
    fontSize: 27,
    fontWeight: '900',
    letterSpacing: 3,
  },

  subtitle: {
    color: '#8490A5',
    fontSize: 10,
    letterSpacing: 2,
    marginTop: 3,
  },

  refreshButton: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: 'rgba(25, 38, 59, 0.76)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  refreshIcon: {
    color: '#FFFFFF',
    fontSize: 29,
  },

  // SEARCH
  searchContainer: {
    height: 55,
    backgroundColor: 'rgba(25, 38, 59, 0.76)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginBottom: 20,
  },

  searchIcon: {
    color: '#8490A5',
    fontSize: 27,
    marginRight: 10,
  },

  searchInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 15,
    outlineStyle: 'none',
  },

  searchButton: {
    backgroundColor: '#7895FF',
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 11,
  },

  searchButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },

  // ERROR
  errorBox: {
    backgroundColor: 'rgba(70, 36, 43, 0.82)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,190,200,0.10)',
    padding: 14,
    marginBottom: 18,
  },

  errorText: {
    color: '#FFB9C0',
    fontSize: 13,
  },

  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 80,
  },

  loadingText: {
    color: '#AAB5C8',
    marginTop: 15,
  },

  // LOCATION
  locationContainer: {
    marginBottom: 18,
  },

  locationName: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
  },

  locationTime: {
    color: '#8490A5',
    fontSize: 12,
    marginTop: 5,
  },

  // HERO CARD
  heroCard: {
    backgroundColor: 'rgba(38, 60, 105, 0.76)',
    borderRadius: 25,
    padding: 23,
    marginBottom: 30,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    overflow: 'hidden',
  },

  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  heroTextContainer: {
    flex: 1,
  },

  heroLabel: {
    color: '#C4D0EF',
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: '700',
  },

  temperature: {
    color: '#FFFFFF',
    fontSize: 76,
    fontWeight: '300',
    marginTop: 5,
  },

  condition: {
    color: '#D8E1F8',
    fontSize: 17,
    marginTop: -4,
    textTransform: 'capitalize',
  },

  mainWeatherIcon: {
    width: 115,
    height: 115,
  },

  heroDivider: {
    height: 1,
    backgroundColor: 'rgba(180, 200, 240, 0.3)',
    marginVertical: 20,
  },

  highLowContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },

  highLowText: {
    color: '#E1E8F9',
    fontSize: 13,
    fontWeight: '600',
  },

  // SECTIONS
  section: {
    marginBottom: 30,
  },

  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
  },

  sectionSubtitle: {
    color: '#8490A5',
    fontSize: 12,
    marginTop: 5,
    marginBottom: 16,
  },

  // HOURLY FORECAST
  hourlyList: {
    paddingRight: 5,
  },

  hourCard: {
    width: 90,
    backgroundColor: 'rgba(25, 38, 59, 0.76)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    paddingVertical: 16,
    alignItems: 'center',
    marginRight: 10,
  },

  hourTime: {
    color: '#AAB5C8',
    fontSize: 12,
  },

  hourIcon: {
    width: 48,
    height: 48,
    marginVertical: 8,
  },

  hourTemp: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '700',
  },

  hourRain: {
    color: '#8EA8FF',
    fontSize: 10,
    marginTop: 6,
  },

  // DAILY FORECAST
  forecastCard: {
    backgroundColor: 'rgba(25, 38, 59, 0.76)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    paddingHorizontal: 17,
    paddingVertical: 5,
  },

  forecastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
  },

  forecastDayContainer: {
    flex: 1,
  },

  forecastDay: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },

  forecastDate: {
    color: '#8490A5',
    fontSize: 11,
    marginTop: 4,
  },

  forecastIcon: {
    width: 48,
    height: 48,
  },

  forecastTemperature: {
    flexDirection: 'row',
    width: 90,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },

  forecastHigh: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    marginRight: 12,
  },

  forecastLow: {
    color: '#8490A5',
    fontSize: 15,
  },

  forecastDivider: {
    height: 1,
    backgroundColor: 'rgba(140, 160, 190, 0.2)',
  },

  // WEATHER DETAILS
  detailsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },

  detailCard: {
    width: '48%',
    backgroundColor: 'rgba(25, 38, 59, 0.76)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    padding: 16,
    marginBottom: 12,
  },

  detailIcon: {
    fontSize: 23,
    marginBottom: 12,
  },

  detailLabel: {
    color: '#8490A5',
    fontSize: 12,
  },

  detailValue: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '700',
    marginTop: 5,
  },

  // SUNRISE AND SUNSET
  sunCard: {
    backgroundColor: 'rgba(25, 38, 59, 0.76)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    padding: 20,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },

  sunItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  sunIcon: {
    fontSize: 29,
    marginRight: 12,
  },

  sunLabel: {
    color: '#8490A5',
    fontSize: 12,
  },

  sunTime: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginTop: 4,
  },

  sunDivider: {
    height: 40,
    width: 1,
    backgroundColor: 'rgba(140, 160, 190, 0.25)',
  },

  // FOOTER
  footer: {
    alignItems: 'center',
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: '#263449',
  },

  footerTitle: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: 3,
  },

  footerText: {
    color: '#66748B',
    fontSize: 10,
    marginTop: 7,
    textAlign: 'center',
  },

});

export default WeatherScreen;
