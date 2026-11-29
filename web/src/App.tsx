import { lazy, Suspense } from "react";
import { Link, Outlet, Route, Routes } from "react-router";
import { Vide } from "@/components/commun";
import { MiseEnPage, MiseEnPageVendeur } from "@/components/mise-en-page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteProtegee } from "@/lib/auth";
import { PageConnexion } from "@/pages/auth";
import { PageCatalogue } from "@/pages/catalogue";
import { PageMesCommandes } from "@/pages/mes-commandes";
import { PageProduit } from "@/pages/produit";

// L'espace vendeur (et Recharts) n'est téléchargé que par les vendeurs.
const vendeur = () => import("@/pages/vendeur");
const PageTableauDeBord = lazy(() => vendeur().then((m) => ({ default: m.PageTableauDeBord })));
const PageMesProduits = lazy(() => vendeur().then((m) => ({ default: m.PageMesProduits })));
const PageCommandesRecues = lazy(() => vendeur().then((m) => ({ default: m.PageCommandesRecues })));

export default function App() {
    return (
        <Routes>
            <Route path="connexion" element={<PageConnexion espace="client" />} />
            <Route path="admin/connexion" element={<PageConnexion espace="vendeur" />} />
            <Route element={<MiseEnPage />}>
                <Route index element={<PageCatalogue />} />
                <Route path="produits/:id" element={<PageProduit />} />
                <Route path="compte/commandes" element={<RouteProtegee role="client"><PageMesCommandes /></RouteProtegee>} />
                <Route path="*" element={
                    <Vide action={<Button asChild><Link to="/">Retour au catalogue</Link></Button>}>Cette page n'existe pas.</Vide>
                } />
            </Route>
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
