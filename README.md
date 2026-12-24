# Backyard planetarium

An interactive sky chart for any US ZIP code, world city or coordinates, in night-vision red. Compare the sky with and without light pollution, see forecast cloud cover, play the sky an hour back or forward, and follow guided tours through January 1, 2028.

It is a static site with no build step and no tracking. To run it, serve this folder or open `index.html`. Your location and settings stay in your browser. Coordinates rounded to two decimals are sent to Open-Meteo to fetch the cloud forecast.

## Credits

- Light pollution: David Lorenz, [Light Pollution Atlas](https://djlorenz.github.io/astronomy/lp/) (2025 data). This is modeled brightness at the zenith, not the Bortle scale.
- Cloud forecast: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0)
- Satellite orbits: [CelesTrak](https://celestrak.org/)
- Positions: [Astronomy Engine](https://github.com/cosinekitty/astronomy) (MIT) and [satellite.js](https://github.com/shashwatak/satellite-js) (MIT)
- Stars, constellations, Milky Way: [d3-celestial](https://github.com/ofrohn/d3-celestial) (BSD 3-Clause, see `LICENSE-d3-celestial.txt`)
- Cities outside the US: [GeoNames](https://www.geonames.org/) (CC BY 4.0)
- Time zones: [tz-lookup](https://github.com/photostructure/tz-lookup) (CC0). ZIP codes: [zipcodes](https://www.npmjs.com/package/zipcodes) (BSD). Borders: us-atlas and world-atlas (ISC)
