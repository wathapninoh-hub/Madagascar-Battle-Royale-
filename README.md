# 🇲🇬 Madagascar Battle Royale 3D

Battle royale FPS 3D hors-ligne dans un Madagascar procédural — Three.js + React/Vite, tout est généré par code (terrain, textures, modèles, sons), aucun asset à télécharger.

**Modes :** Solo Battle Royale (zone qui rétrécit, loot, IA, jour/nuit) · Training · Survival waves · Target practice 60 s.

**v1.0.1 — tsara graphique, tsy mram :** résolution adaptative (pixelRatio dynamique 1.0→2.0) + auto-qualité (ombres/herbe/vue/nuages par crans) pour tenir 30 FPS en gardant le rendu Ultra ; ombre mise en cache. Réglages : *Résolution adaptative* et *Qualité automatique*, activés par défaut.
**Contrôles mobile :** joystick gauche (pousser à fond = sprint), glisser à droite pour viser, FIRE / AIM / JUMP / RELOAD / CROUCH / SPRINT / HEAL / SWAP, MAP, INVENTORY, PAUSE.

## Builds APK (GitHub Actions)

Deux chemins de build coexistent dans ce repo :

1. **APK Release — Graphique nakarina (NAMAKO)** — `.github/workflows/build-apk.yml`
   Build le jeu depuis `src/` (graphismes relevés : Ultra par défaut, textures doublées, ombres 4096, polices embarquées hors-ligne), puis produit l'APK WebView natif via `apk/build-apk-ci.sh` (aapt2 + javac + d8 + apksigner, sans Gradle).
   → Télécharger l'APK : onglet **Actions** → dernier run vert → artifact **MadagascarBattleRoyale-APK-nakarina**.

2. **Workflows Capacitor (debug)** — `.github/workflows/android.yml` et `android-apk.yml`
   Build debug via Capacitor depuis le ZIP source.

### Signature

Par défaut, le workflow release signe avec un keystore éphémère : l'APK s'installe, mais il faut désinstaller une version signée autrement avant de l'installer.
Pour signer avec la vraie clé (mises à jour par-dessus), ajouter dans **Settings → Secrets and variables → Actions** :
- `KS_BASE64` : le keystore encodé en base64
- `KS_PASS` : son mot de passe

### Changer de version

Éditer `--version-code` et `--version-name` dans `apk/build-apk-ci.sh`, puis push : un nouvel artifact est produit.

## Développement local

```bash
npm install
npm run dev      # développement
npm run build    # produit dist/index.html (fichier unique autonome)
bash apk/build-apk-ci.sh   # produit apk/build/app-signed.apk (ANDROID_HOME requis)
```

## Crédits

- Jeu : projet réalisé avec **Claude Sonnet**
- Debug GitHub Actions (Capacitor) : **ChatGPT**
- Build release, graphismes relevés et vérification : **NAMAKO**

---
*Famintinana (MG) : lalao battle royale 3D malagasy, miasa tsy mila internet. Ny APK vita ao amin'ny Actions → artifact « MadagascarBattleRoyale-APK-nakarina ».*
