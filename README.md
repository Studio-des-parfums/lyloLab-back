<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Base de données et recherche sémantique

### PostgreSQL + pgvector

- Base **PostgreSQL** avec l'extension **pgvector** (migration depuis MySQL le 2026-12-09, PR #10).
- Accès via **Prisma** (`@prisma/adapter-pg`). Le type `vector` n'est pas géré par Prisma : la table `embeddings` est lue et écrite en SQL brut (`src/embeddings`).
- **Local (toujours via Docker)** : `docker compose up -d` lance `bdd-lylolab-pg` (image `pgvector/pgvector:pg17`, port 5433) et le backend.
- **Prod (Railway, projet `lylo-lab`)** : service `Postgres` (template pgvector) ; `lyloLab-back` a `DATABASE_URL=${{Postgres.DATABASE_URL}}`. L'ancien service `MySQL` est conservé temporairement pour un retour arrière.
- **Migrations** : fichiers `migrations/NNN_*.sql` joués au démarrage (table `schema_migrations`). Ne jamais utiliser `prisma db push`. Pour changer le schéma : modifier `prisma/schema.prisma` **et** ajouter un fichier SQL (le générer avec `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`).
- `scripts/migrate-mysql-to-postgres.ts` : script de la bascule MySQL → Postgres (schéma, copie, vérification des nombres de lignes). Gardé pour mémoire.
- Postgres est **sensible à la casse** : pour une recherche textuelle Prisma, utiliser `mode: 'insensitive'`.

### Recherche sémantique (embeddings)

Permet de chercher par le sens (« un boisé crémeux, alternative au santal ») plutôt que par mots exacts.

- **Ce n'est pas un chatbot** : aucun texte n'est généré, les résultats sont toujours des données réelles de la base.
- **Modèle** : `openai/text-embedding-3-small` (1536 dimensions), appelé via **OpenRouter** comme l'assistant : variable `OPENROUTER_EMBEDDING_MODEL`, clé `OPENROUTER_API_KEY` (la même que l'assistant), URL `OPENROUTER_BASE_URL` (par défaut `https://openrouter.ai/api/v1`).
- **Coût** : négligeable (≈ 1 centime pour indexer tout le catalogue, ≈ 0,00001 € par recherche).
- **Données envoyées à OpenRouter (puis au fournisseur du modèle, OpenAI)** : le texte des fiches indexées et les requêtes de recherche. Aujourd'hui seulement les matières premières. Avant d'indexer des données confidentielles des labos (formules, briefs), réévaluer un modèle auto-hébergé (ex. `multilingual-e5-small` via `@huggingface/transformers`) : pas d'envoi externe, mais 2 à 10 €/mois de RAM sur Railway et une qualité un peu moindre.

Fonctionnement :

- Table `embeddings` : `team_id` (NULL = corpus commun à tous les labos), `source_type` / `source_id` / `chunk_index` (d'où vient le vecteur), `content` (texte indexé), `content_hash`, `model`, `embedding vector(1536)`, index **HNSW** (distance cosinus).
- `EmbeddingsService` (`src/embeddings/embeddings.service.ts`, module global) :
  - ne recalcule que les textes modifiés (hash du texte + modèle) et supprime les vecteurs des sources supprimées ;
  - synchronise au démarrage, 5 s après une écriture (`requestSync(teamId)`) et toutes les 15 min (filet de sécurité) ;
  - `search()` est **toujours cloisonnée** : `team_id = labo courant OR team_id IS NULL`. Ne jamais exposer de recherche sans ce filtre.
- Texte indexé d'une matière : `src/embeddings/material-text.ts` (nom, CAS, famille, nature, odeur, facettes, note adjacente, aspect, arôme, allergènes, origine, notes).
- Assistant de formulation : l'outil `consulter_catalogue` accepte une `description` d'odeur, cherchée par le sens et combinée aux facettes et mots-clés (`src/ai/catalog-tool.ts`). Le catalogue entier n'est jamais renvoyé au modèle (indispensable pour les grands catalogues). Désactivable avec `AI_SEMANTIC_CATALOG=false`. Comparaison avec/sans : `npx tsx scripts/eval-semantic-catalog.ts <teamId> [essais] [--sans-descripteurs]`.
- Route : `GET /api/materials/semantic-search?q=…&limit=30` → `[{ id, score }]` (score de 0 à 1), utilisée par le mode « Par le sens » de la bibliothèque de matières.
- **Changer de modèle** : modifier `OPENROUTER_EMBEDDING_MODEL` (format `fournisseur/modèle`) (et la dimension `vector(N)` par une migration si elle change) ; le hash inclut le modèle, donc tout l'index est recalculé automatiquement.

Prochains usages prévus : brief client → formules proches, assistant avec mémoire (notes, demandes, stabilité), documents réglementaires (IFRA, FDS).

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

To add it to this project:

```bash
$ npm install @nestjs/observe
```

Then follow the [setup guide](https://docs.nestjs.com/observability/overview) - it takes a single import and an app key.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
