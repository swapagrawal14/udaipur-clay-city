# Udaipur Clay City

A claymation-style 3D Udaipur you can ride through on a scooty, built from real OpenStreetMap roads. The idea: if you can learn every road in Vice City by playing it, you can learn your own city the same way.

**Starting area:** Debari and the Pacific University (PAHER) campus, about 2 km around it.

- Real roads, names, villages and places come from OpenStreetMap.
- Where OSM has no building footprints, houses along the roads are placed by an algorithm (not real positions).
- Built with three.js. There is no build step: serve this folder and open `index.html`.

```
python3 -m http.server 8080
```

Controls: W A S D or the arrow keys, Space to brake, C to switch the camera. On a phone, use the on-screen buttons.

Map data © OpenStreetMap contributors (ODbL).

Made by Swapnil Agrawal (BDS intern).
