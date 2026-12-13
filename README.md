# Madagascar Battle Royale — Realistic Edition

Jeu Battle Royale 3D malgache (Three.js + React + TypeScript), 100 % offline,
build single-file, contrôles tactiles Android (landscape).

**Version actuelle : v2.0.1** (13 déc. 2026)
- Intro tantara « NY ADY HO AN'NY NOSY » (cutscene 3D, SKIP)
- Carte Madagascar : Tana, Baobabs, Tsingy, Ranomafana, Nosy Be, Toliara, Ikopa
- Personnages détaillés, bots humains (loot, combat, zone, conduite)
- Véhicules malgaches (taxi-brousse, 4L, Bajaj, 4x4, bateau), portes ouvrantes
- Zone cyclone, airdrops, armes + attachments, armures, soins
- **Optimisation v2.0.1** : résolution adaptative + auto-quality (30 FPS floor,
  restauration beauty-first), shadow caching — « tsara graphique nefa mandeha
  tsy mram amin'ny finday »

## Build local

```bash
npm ci
npm run build   # dist/index.html single-file, offline
```

## APK via GitHub Actions

Chaque push sur `main` lance le workflow **APK Release — Graphique nakarina
(NAMAKO)** : build du jeu + APK signé, artifact
`MadagascarBattleRoyale-APK-nakarina`.

Signature : sans secrets `KS_BASE64` / `KS_PASS`, le CI génère un keystore
éphémère — l'APK s'installe, mais il faut d'abord désinstaller toute version
signée différemment. Avec les secrets, l'APK CI se met à jour par-dessus les
versions signées par NAMAKO.

Crédits : jeu généré avec Claude Sonnet 5.5, APK + graphique + vérification
par NAMAKO, workflow GitHub par ChatGPT. Projet de MAMITINA (AKJARIONMADA).
