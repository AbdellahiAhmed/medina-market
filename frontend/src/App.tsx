// Les adresses de l'application et la page affichée pour chacune.
// Chaque dossier de pages/ porte le même nom que les fichiers du backend :
//   pages/catalogue/  ->  backend/routes/catalogue.py  et  backend/requetes/catalogue.py
//   pages/commandes/  ->  backend/routes/commandes.py  et  backend/requetes/commandes.py
//   pages/vendeur/    ->  backend/routes/vendeur.py    et  backend/requetes/vendeur.py
//   pages/comptes/    ->  backend/routes/comptes.py    et  backend/requetes/comptes.py

import { lazy, Suspense } from "react";
import { Link, Outlet, Route, Routes } from "react-router";
import { Vide } from "@/components/commun";
import { MiseEnPage, MiseEnPageVendeur } from "@/components/mise-en-page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteProtegee } from "@/lib/auth";
import { PageCatalogue } from "@/pages/catalogue/catalogue";
import { PageProduit } from "@/pages/catalogue/produit";
import { PageMesCommandes } from "@/pages/commandes/mes-commandes";
import { PageConnexion } from "@/pages/comptes/connexion";

// Les pages vendeur (et la bibliothèque de graphiques) ne sont téléchargées que par les vendeurs.
const PageTableauDeBord = lazy(() => import("@/pages/vendeur/tableau-de-bord").then((m) => ({ default: m.PageTableauDeBord })));
const PageMesProduits = lazy(() => import("@/pages/vendeur/mes-produits").then((m) => ({ default: m.PageMesProduits })));
const PageCommandesRecues = lazy(() => import("@/pages/vendeur/commandes-recues").then((m) => ({ default: m.PageCommandesRecues })));

export default function App() {
    return (
        <Routes>
            {/* Connexion : une page par espace */}
            <Route path="connexion" element={<PageConnexion espace="client" />} />
            <Route path="admin/connexion" element={<PageConnexion espace="vendeur" />} />

            {/* Site public et espace client */}
            <Route element={<MiseEnPage />}>
                <Route index element={<PageCatalogue />} />
                <Route path="produits/:id" element={<PageProduit />} />
                <Route path="compte/commandes" element={<RouteProtegee role="client"><PageMesCommandes /></RouteProtegee>} />
                <Route path="*" element={
                    <Vide action={<Button asChild><Link to="/">Retour au catalogue</Link></Button>}>Cette page n'existe pas.</Vide>
                } />
            </Route>

            {/* Espace vendeur : /admin */}
            <Route path="admin" element={<RouteProtegee role="vendeur"><MiseEnPageVendeur /></RouteProtegee>}>
                <Route element={<Suspense fallback={<Skeleton className="h-96" />}><Outlet /></Suspense>}>
                    <Route index element={<PageTableauDeBord />} />
                    <Route path="produits" element={<PageMesProduits />} />
                    <Route path="commandes" element={<PageCommandesRecues />} />
                </Route>
            </Route>
        </Routes>
    );
}
