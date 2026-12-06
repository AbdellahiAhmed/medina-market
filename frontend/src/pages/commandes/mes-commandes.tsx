// Espace client, /compte/commandes : les commandes du client connecté, la plus récente d'abord.
// Données : GET /api/moi/commandes
// Backend : routes/commandes.py, requêtes dans requetes/commandes.py (commandes_du_client).

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { BadgeStatut, ErreurAlerte, Pagination, SuiviCommande, TitrePage, Vide } from "@/components/commun";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api, dateCourte, dt, PAIEMENTS, type Commande } from "@/lib/api";
import { useUtilisateur } from "@/lib/auth";

export function PageMesCommandes() {
    const { utilisateur } = useUtilisateur();
    const [page, setPage] = useState(1);
    const commandes = useQuery({
        queryKey: ["mes-commandes", page],
        queryFn: () => api<{ commandes: Commande[]; total: number; page: number; pages: number }>(`/moi/commandes?page=${page}&limite=10`),
        placeholderData: keepPreviousData,
    });
    const fidelite = utilisateur?.fidelite;

    return (
        <div>
            <TitrePage titre="Mes commandes"
                description={commandes.data ? `${commandes.data.total} commande${commandes.data.total > 1 ? "s" : ""}, de la plus récente à la plus ancienne.` : undefined}
                action={fidelite && (
                    <div className="rounded-lg border bg-card px-4 py-2.5 text-sm">
                        Fidélité <span className="font-semibold capitalize">{fidelite.niveau}</span>
                        <span className="text-muted-foreground">, {fidelite.points} points</span>
                    </div>
                )} />

            {commandes.isPending ? (
                <div className="space-y-4">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-48" />)}</div>
            ) : commandes.isError ? <ErreurAlerte erreur={commandes.error} /> : commandes.data.total === 0 ? (
                <Vide action={<Button asChild><Link to="/">Parcourir le catalogue</Link></Button>}>Vous n'avez pas encore passé de commande.</Vide>
            ) : (
                <div className="space-y-4">
                    {commandes.data.commandes.map((c) => (
                        <Card key={c._id} className="gap-5">
                            <CardHeader className="flex flex-wrap items-start justify-between gap-3">
                                <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-3">
                                        <h2 className="font-sans text-base font-semibold tabular-nums">{c.numero}</h2>
                                        <BadgeStatut statut={c.statut} />
                                    </div>
                                    <p className="text-sm text-muted-foreground">
                                        Passée le {dateCourte(c.date_commande)}, {(PAIEMENTS[c.paiement?.mode ?? ""] ?? c.paiement?.mode ?? "").toLowerCase()}
                                        {c.livraison?.adresse?.ville && `. Livraison à ${c.livraison.adresse.ville}`}
                                        {c.livraison?.transporteur && ` par ${c.livraison.transporteur}`}
                                    </p>
                                </div>
                                <p className="text-xl font-semibold tabular-nums">{dt(c.montant_total)}</p>
                            </CardHeader>
                            <CardContent className="space-y-5">
                                <ul className="space-y-1 text-sm">
                                    {c.lignes.map((l, i) => (
                                        <li key={i} className="flex justify-between gap-4">
                                            <Link to={`/produits/${l.produit_id}`} className="hover:text-primary hover:underline">
                                                {l.quantite} × {l.nom}{l.taille && <span className="text-muted-foreground">, taille {l.taille}</span>}
                                            </Link>
                                            <span className="shrink-0 text-muted-foreground tabular-nums">{dt(l.prix_unitaire * l.quantite)}</span>
                                        </li>
                                    ))}
                                </ul>
                                <SuiviCommande commande={c} />
                            </CardContent>
                        </Card>
                    ))}
                    <Pagination page={commandes.data.page} pages={commandes.data.pages} onPage={(p) => { setPage(p); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
                </div>
            )}
        </div>
    );
}
