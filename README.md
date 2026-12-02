<p align="center"><img src="docs/banner.png" alt="Udaipur Clay City" width="100%"></p>

<p align="center">
  <img src="https://img.shields.io/badge/three.js-r160-000?logo=threedotjs&logoColor=white">
  <img src="https://img.shields.io/badge/map-OpenStreetMap-7EBC6F?logo=openstreetmap&logoColor=white">
  <img src="https://img.shields.io/badge/build-none%20%C2%B7%20pure%20ESM-E2573A">
  <img src="https://img.shields.io/badge/mobile-touch%20controls-5A2D1A">
</p>

> I'm the girl who can never remember the roads in her own city, but knows every road in Vice City, because I played it that much.
> So: what if my city had its own version?

**Udaipur Clay City** is a claymation-style, playable 3D Udaipur. You ride a scooty through **real roads** pulled from OpenStreetMap and learn the city the way you learn a game map.

<p align="center"><img src="docs/ride.jpg" alt="Riding on Udaipur Bypass" width="85%"></p>

## What's inside (v0.1: Debari + Pacific University)

- 🛣️ **Real road network**: about 700 OSM roads around Debari, Dhonimata, Gowla and Kamlod, including Udaipur Bypass (NH-48), with real widths by road class and dashed centre lines on the highway
- 🏘️ **Clay town**: warm Udaipur-palette houses with windows, doors, water tanks and little chhatris, plus trees and Aravalli clay hills on the horizon
- 🛵 **Scooty + rider** with lean, wheel spin and a fluttering dupatta. Off-road (*kachchi zameen*) slows you down, and houses block you
- 🧭 **Heading-up minimap** with a north marker, a live **road + area name** HUD, and floating place labels
- 📍 **Jagah menu**: jump to Pacific University (PAHER), Pacific Ground, hospitals, the petrol pump and every village
- 🎥 Three cameras (chase, high chase, aerial) and a cinematic fly-in intro
- 📱 Works on phones (touch buttons) and laptops (WASD / arrows)

## Run it

No build step. Just serve the folder:

```bash
python3 -m http.server 8080
# open http://localhost:8080
```

Or turn on **GitHub Pages** (Settings → Pages → Deploy from branch → `main` / root) and it goes live at `https://swapagrawal14.github.io/udaipur-clay-city/`.

| Key | Action |
| --- | --- |
| W / ↑ | Race |
| S / ↓ | Brake / reverse |
| A D / ← → | Steer |
| Space | Handbrake |
| C | Switch camera |

## How it's built

```
OSM Overpass API ──► prep.py (lat/lon → local metres) ──► data.json
                                                         │
three.js ◄── roads as ribbons, areas as shapes, houses as InstancedMesh, clay bump texture
```

- **Projection**: an equirectangular local frame centred on 24.600° N, 73.778° E, in metres
- **Roads**: ribbon meshes with round joints, a kerb underlay and per-class widths
- **Houses**: OSM footprints where they exist. Where OSM has none, houses are **placed procedurally** along the roads. Their shapes are not the real buildings
- **Clay look**: rough standard materials, a noise bump map, ACES tone mapping, soft PCF shadows that follow the rider, and a warm sky-dome gradient with fog

## Roadmap

- [ ] Old City: Pichola, City Palace, Jagdish Mandir, Gangaur Ghat
- [ ] Fateh Sagar + Moti Magri, Sukhadia Circle, Chetak Circle
- [ ] Real elevation (Aravalli terrain)
- [ ] Hand-modelled clay landmarks
- [ ] "Raasta seekho" mode: pick a destination and follow the route, Vice City style
- [ ] Day / golden hour / night with street lights

## Credits

Made by **Swapnil Agrawal (BDS intern)**.
Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL.
