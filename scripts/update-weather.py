"""Refresh the static weather snapshot on hosts without Node.js."""

import json
import math
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import urlencode
from urllib.request import urlopen
from zoneinfo import ZoneInfo


def request(url, params):
    with urlopen(f"{url}?{urlencode(params)}", timeout=20) as response:
        return json.load(response)


def rounded(value, scale=1):
    if not isinstance(value, (float, int)) or not math.isfinite(value):
        raise ValueError("missing forecast value")
    result = math.floor(value * scale + 0.5)
    return result if scale == 1 else result / scale


def fetch_weather(cities):
    today = datetime.now(ZoneInfo("Asia/Shanghai")).date().isoformat()
    coordinates = {
        "latitude": ",".join(str(city[3]) for city in cities),
        "longitude": ",".join(str(city[4]) for city in cities),
        "timezone": "Asia/Shanghai",
    }
    forecasts = request(
        "https://api.open-meteo.com/v1/forecast",
        {
            **coordinates,
            "current": "temperature_2m,relative_humidity_2m,weather_code",
            "daily": "weather_code,temperature_2m_max,temperature_2m_min",
            "forecast_days": 7,
        },
    )
    if not isinstance(forecasts, list) or len(forecasts) != len(cities):
        raise ValueError("unexpected forecast response")

    air = []
    try:
        quality = request(
            "https://air-quality-api.open-meteo.com/v1/air-quality",
            {**coordinates, "current": "pm2_5"},
        )
        if isinstance(quality, list) and len(quality) == len(cities):
            air = quality
    except (OSError, ValueError) as error:
        print(f"air quality unavailable: {error}", file=sys.stderr)

    result = []
    for index, (city_id, province, name, *_coordinates) in enumerate(cities):
        current = forecasts[index]["current"]
        daily = forecasts[index]["daily"]
        dates = daily["time"]
        if len(dates) != 7 or dates[0] < today:
            raise ValueError(f"incomplete forecast for {name}")
        conditions = {
            "temp": rounded(current["temperature_2m"], 10),
            "humidity": rounded(current["relative_humidity_2m"]),
            "code": rounded(current["weather_code"]),
        }
        if air and isinstance(air[index], dict):
            air_now = air[index].get("current")
            if isinstance(air_now, dict):
                pm25 = air_now.get("pm2_5")
                if isinstance(pm25, (float, int)) and math.isfinite(pm25):
                    conditions["pm25"] = rounded(pm25)
        result.append({
            "id": city_id,
            "province": province,
            "name": name,
            "current": conditions,
            "daily": [
                {
                    "date": day,
                    "code": rounded(daily["weather_code"][day_index]),
                    "max": rounded(daily["temperature_2m_max"][day_index]),
                    "min": rounded(daily["temperature_2m_min"][day_index]),
                }
                for day_index, day in enumerate(dates)
            ],
        })
    return result


def publish(output):
    cities = json.loads(Path(__file__).with_name("weather-cities.json").read_text(encoding="utf-8"))
    updated_at = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    weather = fetch_weather(cities)
    # Write beside the live file so a failed refresh cannot replace the last valid snapshot.
    with NamedTemporaryFile("w", dir=output.parent, encoding="utf-8", delete=False) as temporary:
        stage = Path(temporary.name)
        try:
            json.dump(
                {"updatedAt": updated_at, "cities": weather},
                temporary,
                ensure_ascii=False,
                separators=(",", ":"),
            )
            temporary.write("\n")
            temporary.flush()
            os.fchmod(temporary.fileno(), 0o644)
            stage.replace(output)
        finally:
            stage.unlink(missing_ok=True)
    print(f"weather: {len(weather)} cities, updated at {updated_at}")


if __name__ == "__main__":
    publish(Path(sys.argv[1]))
