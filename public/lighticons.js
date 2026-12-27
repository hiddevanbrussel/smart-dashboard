// Lampiconen: elf uit Lucide (ISC, zie licenses/LUCIDE-LICENSE.txt); Spots, Wandlamp boven en onder, Grondspot, Lichtstrip en Kerstverlichting zijn eigen aanvullingen. Vaste lijst, geen SVG van buitenaf.
const LIGHT_ICONS = {
 "Lamp": {
  "label": "Tafellamp",
  "svg": "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 12v6\"/><path d=\"M4.077 10.615A1 1 0 0 0 5 12h14a1 1 0 0 0 .923-1.385l-3.077-7.384A2 2 0 0 0 15 2H9a2 2 0 0 0-1.846 1.23Z\"/><path d=\"M8 20a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1z\"/></svg>"
 },
 "LampCeiling": {
  "label": "Hanglamp",
  "svg": "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 2v5\"/><path d=\"M14.829 15.998a3 3 0 1 1-5.658 0\"/><path d=\"M20.92 14.606A1 1 0 0 1 20 16H4a1 1 0 0 1-.92-1.394l3-7A1 1 0 0 1 7 7h10a1 1 0 0 1 .92.606z\"/></svg>"
 },
 "LampDesk": {
  "label": "Bureaulamp",
  "svg": "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M10.293 2.293a1 1 0 0 1 1.414 0l2.5 2.5 5.994 1.227a1 1 0 0 1 .506 1.687l-7 7a1 1 0 0 1-1.687-.506l-1.227-5.994-2.5-2.5a1 1 0 0 1 0-1.414z\"/><path d=\"m14.207 4.793-3.414 3.414\"/><path d=\"M3 20a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z\"/><path d=\"m9.086 6.5-4.793 4.793a1 1 0 0 0-.18 1.17L7 18\"/></svg>"
 },
 "LampFloor": {
  "label": "Stalamp",
  "svg": "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 10v12\"/><path d=\"M17.929 7.629A1 1 0 0 1 17 9H7a1 1 0 0 1-.928-1.371l2-5A1 1 0 0 1 9 2h6a1 1 0 0 1 .928.629z\"/><path d=\"M9 22h6\"/></svg>"
 },
 "LampWallDown": {
  "label": "Wand omlaag",
  "svg": "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M19.929 18.629A1 1 0 0 1 19 20H9a1 1 0 0 1-.928-1.371l2-5A1 1 0 0 1 11 13h6a1 1 0 0 1 .928.629z\"/><path d=\"M6 3a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z\"/><path d=\"M8 6h4a2 2 0 0 1 2 2v5\"/></svg>"
 },
 "LampWallUp": {
  "label": "Wand omhoog",
  "svg": "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M19.929 9.629A1 1 0 0 1 19 11H9a1 1 0 0 1-.928-1.371l2-5A1 1 0 0 1 11 4h6a1 1 0 0 1 .928.629z\"/><path d=\"M6 15a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z\"/><path d=\"M8 18h4a2 2 0 0 0 2-2v-5\"/></svg>"
 },
 "Lightbulb": {
  "label": "Gloeilamp",
  "svg": "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5\"/><path d=\"M9 18h6\"/><path d=\"M10 22h4\"/></svg>"
 },
 "LightbulbOff": {
  "label": "Lamp uit",
  "svg": "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M16.8 11.2c.8-.9 1.2-2 1.2-3.2a6 6 0 0 0-9.3-5\"/><path d=\"m2 2 20 20\"/><path d=\"M6.3 6.3a4.67 4.67 0 0 0 1.2 5.2c.7.7 1.3 1.5 1.5 2.5\"/><path d=\"M9 18h6\"/><path d=\"M10 22h4\"/></svg>"
 },
 "Spotlight": {
  "label": "Spot",
  "svg": "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M15.295 19.562 16 22\"/><path d=\"m17 16 3.758 2.098\"/><path d=\"m19 12.5 3.026-.598\"/><path d=\"M7.61 6.3a3 3 0 0 0-3.92 1.3l-1.38 2.79a3 3 0 0 0 1.3 3.91l6.89 3.597a1 1 0 0 0 1.342-.447l3.106-6.211a1 1 0 0 0-.447-1.341z\"/><path d=\"M8 9V2\"/></svg>"
 },
 "Sun": {
  "label": "Zon",
  "svg": "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2\"/><path d=\"M12 20v2\"/><path d=\"m4.93 4.93 1.41 1.41\"/><path d=\"m17.66 17.66 1.41 1.41\"/><path d=\"M2 12h2\"/><path d=\"M20 12h2\"/><path d=\"m6.34 17.66-1.41 1.41\"/><path d=\"m19.07 4.93-1.41 1.41\"/></svg>"
 },
 "SunDim": {
  "label": "Dimlicht",
  "svg": "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 4h.01\"/><path d=\"M20 12h.01\"/><path d=\"M12 20h.01\"/><path d=\"M4 12h.01\"/><path d=\"M17.657 6.343h.01\"/><path d=\"M17.657 17.657h.01\"/><path d=\"M6.343 17.657h.01\"/><path d=\"M6.343 6.343h.01\"/></svg>"
 },
 "Spots": {
  "label": "Drie spots",
  "svg": "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><g transform=\"translate(-6 -4)\"><ellipse cx=\"12\" cy=\"12\" rx=\"4.7\" ry=\"3\"/><path d=\"M9.8 12q2.2 1.8 4.4 0\"/></g><g transform=\"translate(6 -4)\"><ellipse cx=\"12\" cy=\"12\" rx=\"4.7\" ry=\"3\"/><path d=\"M9.8 12q2.2 1.8 4.4 0\"/></g><g transform=\"translate(0 4)\"><ellipse cx=\"12\" cy=\"12\" rx=\"4.7\" ry=\"3\"/><path d=\"M9.8 12q2.2 1.8 4.4 0\"/></g></svg>"
 },
 "LampWallUpDown": {
  "label": "Wandlamp boven en onder",
  "svg": "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"6\" y=\"8.5\" width=\"12\" height=\"7\" rx=\"1.7\"/><path d=\"M12 5V2M8 5.3 5.5 2.8M16 5.3l2.5-2.5M12 19v3M8 18.7l-2.5 2.5M16 18.7l2.5 2.5\"/></svg>"
 },
 "GroundSpot": {
  "label": "Grondspot",
  "svg": "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 8V2M7.5 9.5 4 4M16.5 9.5 20 4M2 17h3m14 0h3\"/><ellipse cx=\"12\" cy=\"14.8\" rx=\"7.5\" ry=\"2.6\"/><path d=\"m4.5 15 1.4 4.3c.8 2.6 11.4 2.6 12.2 0l1.4-4.3\"/></svg>"
 },
 "LightStrip": {
  "label": "Lichtstrip",
  "svg": "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"2\" y=\"8.5\" width=\"20\" height=\"7\" rx=\"1.8\"/><path d=\"M6 12h.2M12 12h.2M18 12h.2\" stroke-width=\"2.8\"/><path d=\"M5.5 5 4 3M12 5V2.5M18.5 5 20 3M5.5 19 4 21M12 19v2.5M18.5 19 20 21\"/></svg>"
 },
 "ChristmasLights": {
  "label": "Kerstverlichting",
  "svg": "<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M2 4Q12 11 22 4M5 5.8v2.7M12 7.5v4M19 5.8v2.7\"/><path transform=\"translate(5 8.5)\" d=\"M-1.6 0h3.2c1.7 2.4.8 5.4-1.6 7.4C-2.4 5.4-3.3 2.4-1.6 0Z\"/><path transform=\"translate(12 11.5)\" d=\"M-1.6 0h3.2c1.7 2.4.8 5.4-1.6 7.4C-2.4 5.4-3.3 2.4-1.6 0Z\"/><path transform=\"translate(19 8.5)\" d=\"M-1.6 0h3.2c1.7 2.4.8 5.4-1.6 7.4C-2.4 5.4-3.3 2.4-1.6 0Z\"/></svg>"
 }
}
