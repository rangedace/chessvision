# ChessVision

ChessVision permet d’analyser une position d’échecs avec Stockfish 19 directement dans le navigateur. Jouez les coups sur l’échiquier, composez une position dans l’éditeur ou modifiez le champ FEN directement. Le bouton PGN de l’historique permet d’importer une partie. Choisissez un temps de réflexion de 1, 10 ou 30 secondes. Le moteur affiche jusqu’à trois variantes, chacune avec sa couleur sur l’échiquier et son évaluation du point de vue des Blancs.

## Démarrage local

Avec Node.js 24 LTS et npm installé, exécutez les commandes suivantes puis ouvrez l’adresse affichée par Vite.

```sh
npm ci
npm run dev
```

`npm run build` vérifie TypeScript et produit le site statique dans `dist/`. `npm run preview` sert ce build localement. Les fichiers JavaScript et WebAssembly de Stockfish sont copiés automatiquement avant le démarrage et le build.

## Image Docker

```sh
docker build -t chessvision .
docker run --rm -p 8080:80 chessvision
```

Le site est servi par Nginx à l’adresse `http://localhost:8080`.

Le workflow [Image Docker](.github/workflows/docker.yml) vérifie que le conteneur sert le site et le moteur WebAssembly. Il publie ensuite sur le GitHub Container Registry pour les pushes sur `main` et les tags Git `v*`. Les pull requests exécutent la vérification.

- Un push sur `main` publie `ghcr.io/rangedace/chessvision:latest` et un tag `sha-<commit>`.
- Un tag Git comme `v1.0.0` publie `ghcr.io/rangedace/chessvision:v1.0.0` et le tag du commit.

```sh
docker run --rm -p 8080:80 ghcr.io/rangedace/chessvision:latest
```

Le workflow utilise le `GITHUB_TOKEN` de GitHub Actions. Pour récupérer un paquet privé, Docker doit être authentifié auprès de GHCR avec un compte qui peut lire le paquet.

## Crédits

- [Stockfish.js 19.0.1 et son code source](https://github.com/nmrugg/stockfish.js/tree/v19.0.1), licence GPL-3.0. Le texte de la licence est servi avec le moteur à `engine/Copying.txt`.
- Les pièces utilisent le thème Neo de [Chess.com](https://www.chess.com/).
- [chess.js](https://github.com/jhlywa/chess.js), [Lucide](https://lucide.dev/), [Inter](https://rsms.me/inter/) et [Manrope](https://manropefont.com/). Leurs licences accompagnent le site dans `licenses/`.
