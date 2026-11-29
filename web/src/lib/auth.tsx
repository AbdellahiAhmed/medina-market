import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type Role, type Utilisateur } from "@/lib/api";

const CLE = ["auth", "moi"];

export function useUtilisateur() {
    const requete = useQuery({
        queryKey: CLE,
        queryFn: () => api<{ utilisateur: Utilisateur | null }>("/auth/moi").then((r) => r.utilisateur),
        staleTime: 5 * 60 * 1000,
    });
    return { utilisateur: requete.data ?? null, chargement: requete.isPending };
}

// Après connexion ou déconnexion, on vide le cache : les données
// d'un compte ne doivent jamais rester visibles pour le suivant.
function useApresChangementDeCompte() {
    const client = useQueryClient();
    return (utilisateur: Utilisateur | null) => {
        client.removeQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
        client.setQueryData(CLE, utilisateur);
    };
}

export function useConnexion() {
    const appliquer = useApresChangementDeCompte();
    return useMutation({
        mutationFn: ({ email, espace }: { email: string; espace: Role }) =>
            api<{ utilisateur: Utilisateur }>("/auth/connexion", { methode: "POST", corps: { email, espace } }),
        onSuccess: ({ utilisateur }) => appliquer(utilisateur),
    });
}

export function useDeconnexion() {
    const appliquer = useApresChangementDeCompte();
    return useMutation({
        mutationFn: () => api<void>("/auth/deconnexion", { methode: "POST" }),
        onSettled: () => appliquer(null),
    });
}

export const accueilDuRole = (role: Role) => (role === "vendeur" ? "/admin" : "/");
export const pageConnexion = (role: Role) => (role === "vendeur" ? "/admin/connexion" : "/connexion");

// Garde de route : sans session du bon rôle, on renvoie vers la connexion de cet espace.
export function RouteProtegee({ role, children }: { role: Role; children: ReactNode }) {
    const { utilisateur, chargement } = useUtilisateur();
    const location = useLocation();
    if (chargement) return <Skeleton className="h-64 w-full" />;
    if (utilisateur?.role !== role) return <Navigate to={`${pageConnexion(role)}?retour=${encodeURIComponent(location.pathname + location.search)}`} replace />;
    return children;
}
