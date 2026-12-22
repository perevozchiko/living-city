# Living City

**Build a living isometric 3D city in your browser — then destroy it.**

▶ **Play: https://perevozchiko.github.io/living-city/**

![Living City](web/preview.png)

Start with an empty plot or a random city. Lay roads, dig rivers and lakes (roads over water turn into bridges), put up houses, apartment blocks, skyscrapers, factories with smoking chimneys, a power plant, a hospital, a town hall, a castle, a lighthouse, wind turbines and a ferris wheel. Plant trees and flowers, then fill the streets with people, pets, farm animals, cars, buses, boats and birds. Everyone moves on their own: people stroll around and walk in and out of buildings, cars follow the roads, boats sail the river.

When the city is ready, press **Done**. The game saves a picture of it and hands you 35 ways to wreck it:

meteor · meteor shower · asteroid · missile · rocket barrage · bomber · helicopter · tank · soldiers · bandits · zombies · alien fleet · UFO · giant robot · dinosaur · dragon · insect swarm · fire · gas explosion · lightning · thunderstorm · hurricane · tornado · blizzard · acid rain · flood · tsunami · earthquake · sinkhole · volcano · mega ball · zero gravity · space laser · black hole · nuclear blast

People and animals panic and run, cars race off, buildings shake, burn, collapse into rubble, and fire spreads from house to house. Soldiers shoot bandits and zombies, fire trucks drive to the fires and put them out, ambulances pick up the injured, police cars arrest bandits and zombies.

## Share

- **Picture** saves a card of your city, or a *before / after* card once the destruction starts.
- **Link** packs the whole city into the address, so anyone who opens it gets your city and can build on it or wreck it.
- **Restore city** brings the finished city back, so you can destroy it again a different way.

## Features

- 6 city styles: classic, pastel, seaside, winter, autumn, neon; day and night with glowing windows and headlights
- every building is generated from a seed, so no two houses look the same
- all sounds are synthesised on the fly with the Web Audio API — no audio files
- works on desktop and phones (tap and drag to build, two fingers to zoom and pan)
- English and Russian interface

## Controls

| | Desktop | Phone |
|---|---|---|
| Use the selected tool | left click or drag | tap or drag |
| Turn the camera | right drag (or pick ✋ and left drag) | pick ✋ and drag |
| Pan | shift + right drag | two fingers |
| Zoom | mouse wheel | pinch |

## How it's made

Plain JavaScript modules and [three.js](https://threejs.org/) (MIT), no build step. Buildings are merged into one mesh each with vertex colours; people, animals and vehicles are drawn with instancing, so a city of 300+ buildings and a few hundred citizens runs smoothly.

```
web/
  index.html, style.css
  js/main.js        scene, camera, input, user interface
  js/world.js       tiles, buildings, damage, fire, collapse
  js/models.js      low-poly model factories
  js/agents.js      people, animals, cars, boats, birds
  js/disasters.js   the 35 destruction tools
  js/fx.js          particles, debris, shockwaves
  js/audio.js       procedural sounds
  js/citygen.js     random city generator
  js/share.js       city links and pictures
```

Run it locally with any static server, for example `python3 -m http.server -d web`, then open http://localhost:8000.

## License

MIT
