# Idées : exploiter la base vectorielle (pgvector)

État au 10/12/2026 : les matières premières ont un embedding (OpenRouter). Il sert à deux choses :
- la recherche des matières par le sens ;
- le catalogue sémantique de l'IA (`AI_SEMANTIC_CATALOG`) : l'IA ne reçoit que les matières proches du brief.

Bilan du catalogue sémantique : le prompt est plus petit et le catalogue peut grandir sans saturer l'IA. La qualité est comparable, pas meilleure.

## À faire plus tard, par ordre de priorité

### 1. Exemples tirés des formules signées (le levier principal pour l'IA)
À chaque brief, retrouver par le sens les 3 à 5 formules **signées** les plus proches (nom, description, résultat visé, facettes, composition) et les donner à l'IA comme exemples. L'IA propose alors des formules dans le style du labo : dosages, matières fétiches.
- Calculer un embedding par formule signée, à la signature, avec le même mécanisme que pour les matières.
- N'utilise que des formules signées, donc validées.

### 2. « Formules similaires » à la création
Quand on saisit un brief ou crée une formule, afficher « Une formule proche existe déjà : X (référence), signée par Y ». Cela évite les doublons et indique à qui poser la question.

### 3. Remplacer une matière
Une matière en rupture, trop chère ou bloquée par l'IFRA → proposer les matières au profil olfactif le plus proche. Les embeddings existent déjà, c'est rapide à faire.

### 4. Rapprocher les demandes de formulation des formules
Quand une demande arrive (par l'API ou en interne), suggérer automatiquement les formules et accords réutilisables proches.

### 5. Recherche par le sens dans les formules
Recherche libre dans la liste des formules, par exemple « un truc frais et salé pour l'été ».

## Points d'attention
- Les points 1, 2 et 4 ne valent que s'il y a assez de formules signées (~10 aujourd'hui) : le gain grandit avec l'historique.
- **Droits d'accès** : toute recherche par similarité sur les formules doit respecter `visibleFormulaWhere`. Sinon, des formules privées seraient divulguées dans les suggestions et dans les exemples donnés à l'IA.
- Coût des embeddings : négligeable.

## À ne pas faire avec les vecteurs
- La recherche dans les notes et discussions : le volume est trop faible, les mots-clés suffisent.
- La conformité IFRA et les allergènes : ce sont des règles exactes, pas du « sens ».
- Le classement par famille olfactive : les 24 facettes font déjà mieux.
