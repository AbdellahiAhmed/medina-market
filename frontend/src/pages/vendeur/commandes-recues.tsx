// Espace vendeur, /admin/commandes : les commandes qui contiennent ses produits.
// Données : GET /api/vendeur/commandes
// Backend : routes/vendeur.py, requêtes dans requetes/vendeur.py (commandes_recues).

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BadgeStatut, ErreurAlerte, Pagination, TitrePage, Vide } from "@/components/commun";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, dateCourte, dt, entier, type Commande } from "@/lib/api";
import { cn } from "@/lib/utils";

export function PageCommandesRecues() {
    const [page, setPage] = useState(1);
    const commandes = useQuery({
        queryKey: ["vendeur", "commandes", page],
        queryFn: () => api<{ commandes: Commande[]; total: number; page: number; pages: number }>(`/vendeur/commandes?page=${page}&limite=15`),
        placeholderData: keepPreviousData,
    });

    return (
        <div>
            <TitrePage titre="Commandes reçues"
                description={commandes.data ? `${entier(commandes.data.total)} commandes contiennent au moins un de vos produits. Seules vos lignes sont affichées.` : undefined} />
            {commandes.isPending ? <Skeleton className="h-96" /> : commandes.isError ? <ErreurAlerte erreur={commandes.error} /> : commandes.data.total === 0 ? (
                <Vide>Aucune commande pour l'instant.</Vide>
            ) : (
                <>
                    <Card className="py-0">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="pl-4">Commande</TableHead>
                                    <TableHead>Vos articles</TableHead>
                                    <TableHead className="hidden md:table-cell">Livraison</TableHead>
                                    <TableHead>Statut</TableHead>
                                    <TableHead className="pr-4 text-right">Pour vous</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody className={cn(commandes.isPlaceholderData && "opacity-60")}>
                                {commandes.data.commandes.map((c) => (
                                    <TableRow key={c._id}>
                                        <TableCell className="pl-4">
                                            <p className="text-sm font-medium tabular-nums">{c.numero}</p>
                                            <p className="text-xs text-muted-foreground">{dateCourte(c.date_commande)}</p>
                                        </TableCell>
                                        <TableCell className="max-w-80 whitespace-normal text-sm">
                                            {c.lignes.map((l, i) => <p key={i}>{l.quantite} × {l.nom}{l.taille && `, ${l.taille}`}</p>)}
                                        </TableCell>
                                        <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                                            {c.livraison?.adresse?.ville}{c.livraison?.transporteur && <><br />{c.livraison.transporteur}</>}
                                        </TableCell>
                                        <TableCell><BadgeStatut statut={c.statut} /></TableCell>
                                        <TableCell className="pr-4 text-right font-semibold tabular-nums">{dt(c.montantVendeur ?? 0)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </Card>
                    <Pagination page={commandes.data.page} pages={commandes.data.pages} onPage={(p) => { setPage(p); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
                </>
            )}
        </div>
    );
}
