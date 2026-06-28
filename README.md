# Flux financiers publics

Prototype interactif pour représenter les entrées et sorties de la sphère publique française, au périmètre des administrations publiques au sens de la comptabilité nationale.

## Lancer

```bash
npm install
npm run dev
```

Puis ouvrir l'URL locale affichée par Vite.

## Ce que contient la version actuelle

- Vue `Synthèse APU 2025` : ressources, dépenses et besoin de financement des administrations publiques.
- Synthèse détaillée en forme de Sankey : sources de recettes, pot commun APU, grands usages, puis sous-postes de dépenses.
- Vue `Annexe COFOG 2024` : ventilation Insee par finalité et nature économique.
- Vue `Acteurs COFOG 2024` : ventilation Insee par sous-secteur dépensier.
- Panneau de détail cliquable.
- Mode `Après (scénario modifiable)` : modification locale des postes fins de la synthèse 2025 et export JSON.

## Point comptable important

La synthèse 2025 utilise les comptes nationaux consolidés des administrations publiques et sert de base au scénario. Les vues COFOG sont des annexes 2024 issues de l'Insee Première n°2093 : elles sont utiles pour lire les finalités des dépenses, mais elles ne doivent pas être additionnées directement aux flux 2025. Les soldes par sous-secteur ne doivent pas non plus être additionnés naïvement aux flux consolidés, car les transferts internes entre administrations publiques peuvent créer des doubles comptes.

## Sources principales

- Insee, dépenses et recettes des administrations publiques 2025, tableau 3.201 : https://www.insee.fr/fr/statistiques/fichier/8988845/t_3201_fr.xlsx
- Insee, dépenses et recettes par sous-secteur 2025, tableau 3.215 : https://www.insee.fr/fr/statistiques/fichier/8988845/t_3215_fr.xlsx
- Insee, principaux impôts par catégorie 2025, tableau 3.217 : https://www.insee.fr/fr/statistiques/fichier/8988845/t_3217_fr.xlsx
- Insee Première n°2093, dépenses publiques par fonction en 2024 : https://www.insee.fr/fr/statistiques/8735252
